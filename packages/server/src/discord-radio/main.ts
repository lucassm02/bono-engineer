import type { Readable } from 'node:stream';
import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  type VoiceConnection,
  VoiceConnectionStatus,
} from '@discordjs/voice';
import {
  type ClientMessage,
  createPlaybackTracker,
  decisionLogEntry,
  effectiveRadioMode,
  gateLogEntry,
  type HelloMessage,
  RADIO_STALE_MS,
  RadioEngine,
  type RadioLogEntry,
  radioEngineConfig,
  type ServerMessage,
  WS_PROTOCOL_VERSION,
} from '@gt7/shared';
import { RADIO_HELLO } from '@gt7/shared/radio-phrases';
import {
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  type VoiceChannel,
} from 'discord.js';
import { calibrationTone, radioAudio } from './audio.ts';
import {
  type ChannelOccupant,
  DISCORD_DEVICE_ID,
  type discordConfig,
  shouldJoinChannel,
} from './config.ts';
import { loginErrorMessage } from './inspect.ts';
import { fetchTaskPack } from './task-pack.ts';

/** How often the radio asks the Bono for the task voice until it has it. */
const TASK_PACK_RETRY_MS = 15_000;
/** How often the playback log goes to the Bono, and how many entries wait while it is away. */
const LOG_FLUSH_MS = 3000;
const LOG_BUFFER = 600;

export function startDiscordRadio(
  config: ReturnType<typeof discordConfig> & { requireSharedSettings?: boolean },
  test: boolean,
  report: (message: string, error?: boolean) => void,
  radioDir?: string,
): () => void {
  const audio = test ? null : radioAudio(config.voice, config.volume, radioDir);

  // Playback log (what the radio decided, whether it played and why not): sent to the Bono.
  let logSession: string | null = null;
  let logBuffer: RadioLogEntry[] = [];
  let logGate: { open: boolean; reason: string } | null = null;
  const logOrigin = () => ({ at: Date.now(), source: 'discord' as const, session: logSession });
  const logEntry = (entry: RadioLogEntry) => {
    if (test) return;
    logBuffer.push(entry);
    if (logBuffer.length > LOG_BUFFER) logBuffer = logBuffer.slice(-LOG_BUFFER);
  };
  const flushLog = async () => {
    if (!logBuffer.length) return;
    const entries = logBuffer.slice(0, 200);
    logBuffer = logBuffer.slice(entries.length);
    try {
      const res = await fetch(`${config.bonoHttpUrl}/api/radio/log`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(config.bonoToken ? { 'x-gt7-token': config.bonoToken } : {}),
        },
        body: JSON.stringify({ entries }),
      });
      if (!res.ok && res.status >= 500) throw new Error('server');
    } catch {
      logBuffer = [...entries, ...logBuffer].slice(-LOG_BUFFER);
    }
  };
  const setLogGate = (open: boolean, reason: string) => {
    if (logGate?.open === open && logGate.reason === reason) return;
    logGate = { open, reason };
    logEntry(gateLogEntry(open, reason, logOrigin()));
  };
  type Playback = ReturnType<typeof createPlaybackTracker>;
  let playing: Playback | null = null;
  /** Why the player is being stopped, for the entry of the call it cuts. */
  let stopReason = 'interrompida';
  const endPlayback = (stopped: boolean) => {
    const current = playing;
    playing = null;
    if (!current) return;
    if (stopped) current.stopped(stopReason);
    else current.ended();
    stopReason = 'interrompida';
  };

  const engine = new RadioEngine({
    config: config.engine,
    utteranceMs: (phrase) => audio?.durationMs(phrase) ?? null,
    onDecision: (decision) => logEntry(decisionLogEntry(decision, logOrigin())),
  });
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Stop } });
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });
  let channel: VoiceChannel | undefined;
  let voice: VoiceConnection | undefined;
  let socket: WebSocket | undefined;
  let retry: NodeJS.Timeout | undefined;
  let closing = false;
  let selected = false;
  let audible = !config.requireSharedSettings && config.volume > 0;
  let lastFrameAt = 0;
  let warnedBono = false;
  let beeps = 0;
  let nextBeepAt = 0;
  let radioAnnounced = false;

  const stopRadio = (reason: string) => {
    engine.suspend(reason);
    stopReason = reason;
    player.stop(true);
  };
  const ready = () =>
    voice?.state.status === VoiceConnectionStatus.Ready &&
    !channel?.guild.members.me?.voice.serverMute;
  const publishVoiceStatus = () => {
    if (!test && socket?.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: 'discordRadioReady',
          ready: ready(),
        } satisfies ClientMessage),
      );
    }
  };
  const play = (stream: Readable) => {
    player.play(createAudioResource(stream, { inputType: StreamType.Raw }));
  };
  const playbackError = () => {
    engine.playbackFailed();
    report('Falha na reprodução.', true);
  };

  const botFlags = new Map<string, boolean>();
  /** Quem está no canal agora (sem o próprio bot). Descobre se é bot buscando o membro uma vez. */
  async function occupants(target: VoiceChannel): Promise<ChannelOccupant[]> {
    const states = target.guild.voiceStates.cache.filter(
      (state) => state.channelId === target.id && state.id !== client.user?.id,
    );
    return Promise.all(
      [...states.values()].map(async (state) => {
        const known = state.member?.user.bot ?? botFlags.get(state.id);
        if (known !== undefined) {
          botFlags.set(state.id, known);
          return { id: state.id, bot: known };
        }
        const member = await target.guild.members.fetch(state.id).catch(() => null);
        const bot = member?.user.bot ?? false;
        if (member) botFlags.set(state.id, bot);
        return { id: state.id, bot };
      }),
    );
  }

  let syncing = false;
  let syncAgain = false;
  /** Entra quando há alguém no canal e sai quando esvazia; chamadas simultâneas viram uma só. */
  async function syncVoice(): Promise<void> {
    if (syncing) {
      syncAgain = true;
      return;
    }
    syncing = true;
    try {
      do {
        syncAgain = false;
        if (channel && !closing) {
          const people = await occupants(channel);
          if (!closing) joinOrLeave(channel, people);
        }
      } while (syncAgain && !closing);
    } finally {
      syncing = false;
    }
  }

  function joinOrLeave(target: VoiceChannel, people: ChannelOccupant[]): void {
    if (!shouldJoinChannel(people, config.followUserId)) {
      if (voice) {
        radioAnnounced = false;
        stopRadio('canal vazio');
        if (voice.state.status !== VoiceConnectionStatus.Destroyed) voice.destroy();
        voice = undefined;
        report(
          config.followUserId
            ? 'Aguardando o piloto escolhido entrar no canal.'
            : 'Aguardando alguém no canal. Entre no canal pelo PS5.',
        );
      }
      return;
    }
    if (voice?.state.status === VoiceConnectionStatus.Disconnected) {
      voice.rejoin();
      return;
    }
    if (voice && voice.state.status !== VoiceConnectionStatus.Destroyed) return;
    voice = joinVoiceChannel({
      channelId: target.id,
      guildId: target.guild.id,
      adapterCreator: target.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: false,
    });
    voice.on('error', () => stopRadio('erro na conexão de voz'));
    voice.on('stateChange', (before, after) => {
      publishVoiceStatus();
      if (after.status === VoiceConnectionStatus.Ready) {
        if (test) nextBeepAt = Date.now() + 1500;
        report('Rádio conectado ao Discord.');
      } else if (before.status === VoiceConnectionStatus.Ready) {
        stopRadio('conexão de voz interrompida');
      }
    });
    voice.subscribe(player);
  }

  /** Tells the Bono a task was said (its "spoken N times" counter). */
  function reportTaskSpoken(id: unknown): void {
    if (typeof id !== 'string') return;
    void fetch(`${config.bonoHttpUrl}/api/tasks/${encodeURIComponent(id)}/spoken`, {
      method: 'POST',
      headers: config.bonoToken ? { 'x-gt7-token': config.bonoToken } : {},
    }).catch(() => {});
  }

  /** Gets the engineer-task voice from the Bono; asks again until it is allowed and downloaded. */
  let taskPackTimer: NodeJS.Timeout | undefined;
  async function loadTaskPack(): Promise<void> {
    if (closing || !audio) return;
    const result = await fetchTaskPack({
      voice: config.voice,
      baseUrl: config.bonoHttpUrl,
      token: config.bonoToken,
    });
    if (closing) return;
    if (result.state === 'ready') {
      try {
        audio.setTaskPack(result.wav, result.clips, result.sampleRate);
        report('Voz das tarefas do engenheiro carregada.');
        return;
      } catch {
        report('A voz das tarefas está inválida e não será usada.', true);
        return;
      }
    }
    if (result.state === 'waiting')
      taskPackTimer = setTimeout(() => void loadTaskPack(), TASK_PACK_RETRY_MS);
  }

  function connectBono(): void {
    if (closing) return;
    const connection = new WebSocket(config.bonoUrl);
    socket = connection;
    connection.addEventListener('open', () => {
      warnedBono = false;
      const hello: HelloMessage = {
        type: 'hello',
        protocolVersion: WS_PROTOCOL_VERSION,
        deviceId: DISCORD_DEVICE_ID,
        deviceName: 'Discord · PS5',
      };
      connection.send(JSON.stringify(hello));
      publishVoiceStatus();
    });
    connection.addEventListener('message', ({ data }) => {
      if (closing || typeof data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(data) as ServerMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'status') {
        const next = msg.status.engineerAudioDeviceId === DISCORD_DEVICE_ID;
        if (selected && !next) {
          radioAnnounced = false;
          stopRadio('outra saída selecionada');
        }
        selected = next;
        const preferences = msg.status.engineerRadio;
        if (preferences) {
          const nextAudible = preferences.enabled && !preferences.muted && preferences.volume > 0;
          if (audible && !nextAudible) {
            radioAnnounced = false;
            stopRadio('rádio desligado ou mudo');
          }
          audible = nextAudible;
          engine.configure(
            radioEngineConfig(preferences, {
              muted: preferences.muted,
              anticipationMs: preferences.anticipationMs,
            }),
          );
          audio?.configurePlayback(preferences.volume, 1);
        }
      }
      if (msg.type !== 'frame') return;
      logSession = msg.frame.sessionId ?? null;
      if (!selected) return;
      const blocked = !audible
        ? 'rádio desligado, mudo ou com volume zero'
        : ready()
          ? null
          : voice?.state.status !== VoiceConnectionStatus.Ready
            ? 'o bot não está conectado ao canal de voz'
            : 'o bot está silenciado no servidor do Discord';
      setLogGate(!blocked, blocked ?? 'liberado');
      if (blocked) return;
      lastFrameAt = Date.now();
      const drill = msg.frame.drill;
      const result = engine.step(msg.frame, {
        audio: 'ready',
        sampleAgeMs: Math.max(0, lastFrameAt - msg.frame.t),
        outputLatencyMs: config.delayMs,
        ...(msg.frame.lesson ? { lesson: true } : {}),
        ...(drill && effectiveRadioMode(engine.config, !!msg.frame.race) === 'training'
          ? { drill: true, focusCornerIds: [drill.cornerId], assistCornerIds: [drill.cornerId] }
          : {}),
      });
      if (result.stop) {
        stopReason = 'o motor pediu para parar (contexto mudou ou a chamada expirou)';
        player.stop(true);
      }
      const speech = result.speak;
      if (!speech) {
        const { frame } = msg;
        const canAnnounce =
          !radioAnnounced &&
          !frame.flags?.loadingOrProcessing &&
          !frame.flags?.paused &&
          (frame.state === 'menu' ||
            (frame.state === 'onTrack' && !frame.race && frame.car.speedKmh < 3)) &&
          player.state.status === AudioPlayerStatus.Idle;
        if (canAnnounce) {
          radioAnnounced = true;
          const confirmation = audio?.stream(RADIO_HELLO);
          if (confirmation) {
            try {
              play(confirmation);
            } catch {
              playbackError();
            }
          }
        }
        return;
      }
      const playback = createPlaybackTracker(
        speech,
        {
          frameAgeMs: Math.max(0, lastFrameAt - msg.frame.t),
          outputLatencyMs: config.delayMs,
          speedKmh: msg.frame.car.speedKmh,
        },
        logEntry,
        logOrigin,
        Date.now,
      );
      const stream = audio?.stream(speech.utterance);
      const busy = !speech.interrupt && player.state.status !== AudioPlayerStatus.Idle;
      if (!stream || busy) {
        playback.failed(
          !audio
            ? 'sem pacote de voz carregado'
            : !stream
              ? 'a voz não tem clipe para a frase'
              : 'outra chamada ainda estava tocando',
        );
        engine.playbackFailed();
        return;
      }
      try {
        if (playing) {
          stopReason = 'substituída por outra chamada';
          endPlayback(true);
        }
        play(stream);
        playing = playback;
        playback.started();
        if (speech.decision.ruleId === 'tasks') reportTaskSpoken(speech.decision.evidence?.taskId);
        const { sessionId, tyreWear } = msg.frame;
        if (speech.decision.ruleId === 'tyresWear' && sessionId && tyreWear?.setNumber) {
          void fetch(`${config.bonoHttpUrl}/api/session/tyre-wear-warning`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(config.bonoToken ? { 'x-gt7-token': config.bonoToken } : {}),
            },
            body: JSON.stringify({
              sessionId,
              setNumber: tyreWear.setNumber,
              stage: speech.decision.evidence?.stage,
            }),
          }).catch(() => {});
        }
      } catch (error) {
        playing = null;
        playback.failed(
          `erro ao iniciar: ${error instanceof Error ? error.message : 'desconhecido'}`,
        );
        playbackError();
      }
    });
    connection.addEventListener('error', () => {
      if (!warnedBono && !closing) {
        warnedBono = true;
        report('Aguardando conexão com o Bono. Confira a porta e o acesso local.', true);
      }
    });
    connection.addEventListener('close', () => {
      selected = false;
      stopRadio('conexão com o Bono interrompida');
      if (!closing) retry = setTimeout(connectBono, 2000);
    });
  }

  const watchdog = setInterval(() => {
    const now = Date.now();
    if (!test && lastFrameAt && now - lastFrameAt > RADIO_STALE_MS) {
      stopRadio('telemetria desatualizada');
      lastFrameAt = 0;
    }
    if (test && ready() && beeps < 10 && now >= nextBeepAt) {
      const tone = calibrationTone();
      report(`BIP ${++beeps}/10 · ${new Date().toISOString()}`);
      try {
        play(tone);
      } catch {
        playbackError();
      }
      nextBeepAt = now + 2500;
    }
  }, 50);
  const reconnect = setInterval(() => void syncVoice(), 5000);
  const logTimer = setInterval(() => void flushLog(), LOG_FLUSH_MS);
  const close = () => {
    if (closing) return;
    closing = true;
    clearInterval(watchdog);
    clearInterval(reconnect);
    clearInterval(logTimer);
    void flushLog();
    clearTimeout(retry);
    clearTimeout(taskPackTimer);
    socket?.close();
    player.stop(true);
    if (voice && voice.state.status !== VoiceConnectionStatus.Destroyed) voice.destroy();
    client.destroy();
  };
  player.on('error', playbackError);
  player.on('stateChange', (before, after) => {
    if (after.status === AudioPlayerStatus.Idle && before.status !== AudioPlayerStatus.Idle)
      endPlayback(stopReason !== 'interrompida');
  });
  client.on('error', () => report('Erro na conexão do bot.', true));
  client.on(Events.VoiceStateUpdate, (before, after) => {
    if (after.id === client.user?.id && before.serverMute !== after.serverMute) {
      publishVoiceStatus();
      if (after.serverMute) stopRadio('bot silenciado no Discord');
    }
    // Qualquer pessoa entrando ou saindo do canal configurado reavalia se o bot deve estar nele.
    if (channel && (before.channelId === channel.id || after.channelId === channel.id))
      void syncVoice();
  });
  client.on(Events.ChannelDelete, (deleted) => {
    if (deleted.id !== channel?.id || closing) return;
    report('O canal de voz foi apagado. Reconfigure o Discord e escolha outro canal.', true);
    close();
  });
  client.once(Events.ClientReady, async (connectedClient) => {
    const fail = (message: string): void => {
      if (!closing) report(message, true);
      close();
    };
    const candidate = await client.channels.fetch(config.channelId).catch(() => null);
    if (closing) return;
    if (candidate?.type !== ChannelType.GuildVoice) {
      fail(
        'O canal de voz não existe mais ou o bot saiu do servidor. Reconfigure o Discord e escolha o canal.',
      );
      return;
    }
    const granted = candidate.permissionsFor(connectedClient.user);
    if (
      !granted?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
      ])
    ) {
      fail('O bot está sem permissão no canal. Dê a ele Ver canal, Conectar e Falar.');
      return;
    }
    channel = candidate;
    report(
      test
        ? 'Teste pronto. Entre no canal pelo PS5.'
        : config.delayCalibrated
          ? `Aguardando alguém no canal. Margem de áudio: ${config.delayMs} ms.`
          : `Aguardando alguém no canal. Atraso padrão de ${config.delayMs} ms: o som pode chegar um pouco depois; calibre para sincronizar.`,
    );
    void syncVoice();
    if (!test) {
      connectBono();
      void loadTaskPack();
    }
  });
  void client.login(config.token).catch((error: unknown) => {
    if (!closing) report(loginErrorMessage(error), true);
    close();
  });
  return close;
}
