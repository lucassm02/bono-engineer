import {
  DISCORD_RADIO_DEVICE_ID,
  type EngineerStatusView,
  effectiveRadioMode,
  engineerDisplay,
  engineerStatusView,
  type LiveFrame,
  localizedRadioUtterance,
  type RadioStepEnv,
} from '@gt7/shared';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../analysis/api.ts';
import { radioOutputLatencyMs } from '../lib/engineerClips.ts';
import { getLanguage, t as uiText } from '../lib/i18n.ts';
import { RADIO_MODE_LABELS } from '../lib/radioLabels.ts';
import { type RadioUtterance, utteranceKeys } from '../lib/radioPhrases.ts';
import { routes } from '../lib/route.ts';
import { live } from '../live/liveStore.ts';
import { useLiveRender } from '../live/raf.ts';
import { openEngineerMenu, toggleMenu } from '../state/actions.ts';
import {
  engineerAudioReady,
  playbackFailureReason,
  playEngineerVoice,
  stopEngineerPreview,
  stopEngineerVoice,
  toggleEngineerHud,
  useEffectiveRadioMode,
  useEngineer,
} from '../state/engineer.ts';
import { recordEngineerCall } from '../state/engineerJournal.ts';
import { TRAINING_LAPS, useEngineerTraining } from '../state/engineerTraining.ts';
import { radioEngine } from '../state/radio.ts';
import { logRadioGate, setRadioLogActive, trackRadioPlayback } from '../state/radioLog.ts';
import { useUi } from '../state/uiStore.ts';
import { Icon } from './ui/Icon.tsx';

const STALE_MS = 450;
/**
 * What the card says about the engineer (spec 05 item 2): one table for every mode, so "pronto" is
 * only shown when the engineer really is (frame status `ready`). See `engineerStatusView`.
 */
const NO_SIGNAL_VIEW = engineerStatusView({
  enabled: true,
  noSignal: true,
  status: undefined,
  context: undefined,
});
const WAITING_VIEW = engineerStatusView({
  enabled: true,
  noSignal: false,
  status: 'suspended',
  context: undefined,
});
const NO_SIGNAL_REASONS = new Set(['amostra velha', 'sem sinal', 'página oculta']);

type Display = ReturnType<typeof engineerDisplay>;

export function LiveEngineer() {
  const enabled = useEngineer((s) => s.enabled);
  return enabled ? <EngineerHud /> : null;
}

export function EngineerHudButton() {
  const enabled = useEngineer((s) => s.enabled);
  const visible = useEngineer((s) => s.hudVisible);
  if (!enabled) return null;
  return (
    <button
      type="button"
      className="ui-icon-btn engineer-hud-btn"
      data-no-gesture
      aria-label={uiText('Cartão do engenheiro')}
      aria-pressed={visible}
      title={
        visible ? uiText('Ocultar cartão do engenheiro') : uiText('Mostrar cartão do engenheiro')
      }
      onClick={toggleEngineerHud}
    >
      <Icon name="radio" />
    </button>
  );
}

function EngineerHud() {
  const [view, setView] = useState<EngineerStatusView>(WAITING_VIEW);
  const [display, setDisplay] = useState<Display>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [localAudioReady, setLocalAudioReady] = useState(engineerAudioReady);
  const visible = useEngineer((s) => s.hudVisible);
  const muted = useEngineer((s) => s.muted);
  const controls = useEngineer((s) => s.controls);
  const deviceId = useUi((s) => s.profile.deviceId);
  const audioDevice = useUi((s) => s.serverStatus?.engineerAudioDeviceId);
  const audioHere = !audioDevice || audioDevice === deviceId;
  const audioDiscord = audioDevice === DISCORD_RADIO_DEVICE_ID;
  const discordReady = useUi((s) => s.serverStatus?.discordRadioReady === true);
  const training = useEngineerTraining((s) => s.run);
  const voiceError = useEngineer((s) => s.voiceError);
  const voiceLoading = useEngineer((s) => s.voiceLoading);
  const radioMode = useEffectiveRadioMode();
  const trainingEnabled = radioMode === 'training';
  const racing = radioMode === 'race';
  const silent = muted || controls.volume === 0;
  const canRequestSummary =
    trainingEnabled && controls.trainingProfile !== 'free' && controls.summary === 'onDemand';

  const suspend = useCallback((reason: string, next = NO_SIGNAL_VIEW) => {
    if (radioEngine.suspend(reason)) stopEngineerVoice();
    setView(next);
    setDisplay(null);
    setPending(false);
    setNote(null);
  }, []);

  useLiveRender((f, now) => {
    if (document.hidden) {
      suspend('página oculta');
      return;
    }
    const ui = useUi.getState();
    const trainingEnabled = effectiveRadioMode(controls, !!f.race) === 'training';
    const cornerCalls = trainingEnabled && controls.trainingProfile === 'learnTrack';
    const run = useEngineerTraining.getState().run;
    const inTraining =
      trainingEnabled &&
      run &&
      run.laps.length < TRAINING_LAPS &&
      (!run.sessionId || run.sessionId === f.sessionId);
    const engineer = f.engineer;
    // a corner drill (spec 18) makes the engineer talk only about that corner
    const drilling = trainingEnabled && f.drill !== undefined;
    const focusCornerIds = drilling
      ? [f.drill!.cornerId]
      : inTraining
        ? run.trackId === f.track?.id &&
          run.carCode === f.car.carCode &&
          engineer?.status === 'ready' &&
          run.referenceId === engineer.referenceLapId
          ? run.corners.map((corner) => corner.id)
          : []
        : null;
    const ready = engineerAudioReady();
    setLocalAudioReady(ready);
    const blocked = silent
      ? 'rádio mudo ou com volume zero'
      : voiceError
        ? 'voz indisponível'
        : typeof AudioContext === 'undefined'
          ? 'sem Web Audio neste navegador'
          : null;
    const waiting = !ready
      ? 'áudio ainda não liberado (falta um toque na tela)'
      : voiceLoading
        ? 'carregando a voz'
        : ui.menuOpen
          ? 'menu aberto'
          : ui.onboarding === 'active'
            ? 'tour em andamento'
            : null;
    setRadioLogActive(audioHere);
    logRadioGate(!blocked && !waiting, blocked ?? waiting ?? 'liberado');
    const env: RadioStepEnv = {
      audio: blocked || !audioHere ? 'off' : waiting ? 'wait' : 'ready',
      sampleAgeMs: now - live.receivedAt,
      focusCornerIds,
      assistCornerIds: cornerCalls || drilling ? focusCornerIds : null,
      ...(drilling ? { drill: true } : {}),
    };
    const out = radioEngine.step(f, env);
    if (out.stop) stopEngineerVoice();
    const language = getLanguage();
    const panel = out.panel;
    const taskText =
      panel?.ruleId === 'tasks'
        ? f.tasks?.find((task) => task.text === panel.label)?.texts?.[language]
        : undefined;
    setNote(
      taskText ??
        (panel?.utterance?.length && language !== 'pt-BR'
          ? localizedRadioUtterance(panel.utterance, language)
          : (panel?.label ?? null)),
    );

    const statusView = engineerStatusView({
      enabled: true,
      noSignal: false,
      status: engineer?.status,
      context: f.trackContext,
    });
    if (out.suspended) {
      setView(NO_SIGNAL_REASONS.has(out.suspended) ? NO_SIGNAL_VIEW : WAITING_VIEW);
      setDisplay(null);
      setPending(false);
    } else if (cornerCalls) {
      setView(statusView);
      setPending(engineer?.status === 'ready' && engineer.pendingReference);
      const cues =
        engineer?.status === 'ready'
          ? engineer.cues.filter(
              (cue) => !focusCornerIds || (cue.cornerId && focusCornerIds.includes(cue.cornerId)),
            )
          : [];
      const next = engineerDisplay(cues, f.car, controls.learningBrakePercent);
      setDisplay((last) =>
        last?.label === next?.label && last?.meters === next?.meters ? last : next,
      );
    } else {
      setView(statusView);
      setDisplay(null);
      setPending(false);
    }

    const speech = out.speak;
    if (!speech) return;
    const playback = trackRadioPlayback(speech, {
      frameAgeMs: env.sampleAgeMs ?? 0,
      outputLatencyMs: radioOutputLatencyMs(),
      speedKmh: f.car.speedKmh,
    });
    const started = playEngineerVoice(
      speech.utterance,
      false,
      playback.ended,
      () => {
        playback.started();
        if (speech.cueId) journal(f, speech.cueId, speech.utterance, deviceId);
        const stage = speech.decision.evidence?.stage;
        if (
          speech.decision.ruleId === 'tyresWear' &&
          f.sessionId &&
          f.tyreWear?.setNumber &&
          (stage === 'prepare' || stage === 'pit')
        )
          void api.tyreWearWarning(f.sessionId, f.tyreWear.setNumber, stage).catch(() => {});
      },
      playback.stopped,
    );
    if (!started) {
      playback.failed(playbackFailureReason(speech.utterance));
      radioEngine.playbackFailed();
    } else if (speech.decision.ruleId === 'tasks') {
      const id = speech.decision.evidence?.taskId;
      if (typeof id === 'string') void api.taskSpoken(id).catch(() => {});
    }
  });

  useEffect(() => {
    if (!audioHere || muted || controls.volume === 0) stopEngineerVoice();
  }, [audioHere, muted, controls.volume]);

  useEffect(() => {
    const visibility = () => {
      if (document.hidden) {
        suspend('página oculta');
        stopEngineerPreview();
      }
    };
    const timer = setInterval(() => {
      setLocalAudioReady(engineerAudioReady());
      if (!live.frame || performance.now() - live.receivedAt > STALE_MS) suspend('sem sinal');
    }, 125);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      radioEngine.suspend('rádio desligado');
      stopEngineerVoice();
    };
  }, [suspend]);

  // Hide only the overlay. This component still receives frames and plays the radio.
  if (!visible) return null;

  const mode = RADIO_MODE_LABELS[radioMode];
  const audioStatus = silent
    ? 'Rádio mudo'
    : audioDiscord
      ? discordReady
        ? 'Rádio ativo · Discord'
        : 'Aguardando canal do Discord'
      : !audioHere
        ? 'Áudio em outro aparelho'
        : voiceError || typeof AudioContext === 'undefined'
          ? 'Rádio indisponível'
          : voiceLoading
            ? 'Preparando áudio do rádio'
            : localAudioReady
              ? 'Rádio ativo'
              : 'Toque para ativar o áudio';
  const brakePercent = display?.label.match(/^Freio · (\d+)%$/)?.[1];
  const noSignal = view.key === 'noSignal';
  const callLabel = brakePercent
    ? uiText('Freio · {0}%', brakePercent)
    : uiText(
        noSignal
          ? 'Sem telemetria'
          : (display?.label ?? note ?? (racing ? audioStatus : view.text)),
      );
  return (
    <aside
      className="engineer-hud"
      data-action={display?.kind}
      aria-label={uiText('Engenheiro ao vivo')}
    >
      <div className="engineer-hud-content">
        <span className="engineer-hud-mode">{uiText('Engenheiro · {0}', mode)}</span>
        <div className="engineer-hud-call">
          <strong>{callLabel}</strong>
          {display?.meters != null && <b className="engineer-hud-distance">{display.meters} m</b>}
        </div>
        {(!racing || noSignal || note) && <small>{uiText(audioStatus)}</small>}
        {display && note && <small>{uiText(note)}</small>}
        {!racing && !display && view.detail && <small>{uiText(view.detail)}</small>}
        {pending && !display && <small>{uiText('Nova referência na próxima volta')}</small>}
        {training && trainingEnabled && controls.trainingProfile !== 'free' && (
          <small>
            {`${uiText('Treino ·')} `}
            {training.laps.length}/{TRAINING_LAPS}
            {` ${uiText('voltas válidas')}`}
          </small>
        )}
      </div>
      <button
        type="button"
        data-no-gesture
        className="ui-btn engineer-hud-settings"
        data-variant="ghost"
        data-size="sm"
        onClick={openEngineerMenu}
      >
        <Icon name="config" size={18} />
        {uiText('Ajustar engenheiro')}
      </button>
      {!racing && !display && view.action === 'recordReplay' && (
        <a
          className="ui-btn engineer-hud-action"
          data-variant="secondary"
          data-size="sm"
          data-no-gesture
          href={routes.capture()}
        >
          {uiText('Gravar volta de replay')}
        </a>
      )}
      {!racing && !display && view.action === 'pickReference' && (
        <button
          type="button"
          data-no-gesture
          className="ui-btn engineer-hud-action"
          data-variant="secondary"
          data-size="sm"
          onClick={toggleMenu}
        >
          {uiText('Escolher outra referência')}
        </button>
      )}
      {canRequestSummary && (
        <button
          type="button"
          data-no-gesture
          className="ui-btn engineer-hud-action"
          data-variant="secondary"
          data-size="sm"
          disabled={view.key === 'noSignal' || view.key === 'waitingLap'}
          onClick={() => radioEngine.requestSummary()}
        >
          {uiText('Pedir resumo')}
        </button>
      )}
    </aside>
  );
}

/** Journal the corner call once it actually starts, if the lap and cue are still current. */
function journal(f: LiveFrame, cueId: string, utterance: RadioUtterance, deviceId: string): void {
  const latest = live.frame;
  const latestEngineer = latest?.engineer;
  if (
    !latest ||
    latest.sessionId !== f.sessionId ||
    latest.lap.startedAt !== f.lap.startedAt ||
    latestEngineer?.status !== 'ready'
  )
    return;
  const cue = latestEngineer.cues.find((c) => c.id === cueId);
  if (cue) recordEngineerCall(latest, cue, utteranceKeys(utterance).join(' '), deviceId);
}
