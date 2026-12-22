/**
 * Training lessons (spec 22): pick a braking exercise, start it and follow the attempts. The page
 * polls /api/lesson, so it also works on a second device next to the wheel.
 */

import {
  isHit,
  type LessonAttempt,
  type LessonEquipment,
  type LessonExercise,
  type LessonRecord,
  type LessonStart,
  type LessonVoice,
  type LiveLesson,
  lessonLevel,
  lessonScore,
  lessonTolerance,
  type MapCorner,
} from '@gt7/shared';
import { useCallback, useEffect, useState } from 'react';
import { LiveEngineer } from '../../components/LiveEngineer.tsx';
import { getLanguage, t as uiText } from '../../lib/i18n.ts';
import { loadString, saveString } from '../../lib/storage.ts';
import { live } from '../../live/liveStore.ts';
import { setEngineerEnabled, useEngineer } from '../../state/engineer.ts';
import { cornerLabel } from '../../views/MapView.tsx';
import { ApiError, api } from '../api.ts';
import { PageHead } from '../components/ui.tsx';

const POLL_MS = 500;
const EQUIPMENT_KEY = 'bono.lesson.equipment';
const VOICE_KEY = 'bono.lesson.voice';

const storedVoice = (): LessonVoice => {
  const value = loadString(VOICE_KEY);
  return value === 'less' || value === 'end' ? value : 'all';
};

const EXERCISES: { id: LessonExercise; corner: boolean; title: string; text: string }[] = [
  {
    id: 'brakeStep',
    corner: false,
    get title() {
      return uiText('Degraus na reta');
    },
    get text() {
      return uiText('Freie 20, 50, 80 e 100% na reta para decorar o pedal. Use uma pista vazia.');
    },
  },
  {
    id: 'brakePeak',
    corner: true,
    get title() {
      return uiText('Pressão de pico');
    },
    get text() {
      return uiText('Acerte o pico de freio numa curva. Precisa de uma volta de referência sua.');
    },
  },
  {
    id: 'brakeRelease',
    corner: true,
    get title() {
      return uiText('Soltura do freio');
    },
    get text() {
      return uiText('Trail braking: solte aos poucos enquanto vira.');
    },
  },
];

function verdictText(a: LessonAttempt): string {
  if (a.voidReason === 'short') return uiText('Soltou rápido demais');
  if (a.voidReason === 'noBraking') return uiText('Sem frenagem');
  if (a.voidReason) return uiText('Não valeu');
  switch (a.verdict) {
    case 'hit':
      return uiText('Na mosca');
    case 'near-low':
      return uiText('Quase: um pouco mais de pedal');
    case 'near-high':
      return uiText('Quase: um pouco menos de pedal');
    case 'low':
      return uiText('Faltou pedal');
    case 'high':
      return uiText('Passou do ponto');
    case 'good':
      return uiText('Boa soltura');
    case 'early':
      return uiText('Soltou antes de virar');
    case 'long':
      return uiText('Ficou no freio até tarde');
    case 'abrupt':
      return uiText('Soltou de uma vez');
    default:
      return '';
  }
}

const tone = (a: LessonAttempt) => (a.voidReason ? undefined : isHit(a) ? 'gain' : 'loss');

function phaseText(l: LiveLesson): string {
  if (l.phase === 'done') return uiText('Fim da aula');
  if (l.cornerId) {
    return l.phase === 'measuring'
      ? uiText('Na curva')
      : l.phase === 'armed'
        ? uiText('Chegando à curva')
        : uiText('Dê a volta e volte à curva');
  }
  if (l.phase === 'measuring') return uiText('Medindo');
  return l.phase === 'armed' ? uiText('Freie agora') : uiText('Aguarde uma reta');
}

/** The pedal over one braking, with the accepted band of its target. */
function PedalChart({ a, hit }: { a: LessonAttempt; hit: number }) {
  const curve = a.curve ?? [];
  if (curve.length < 2) return null;
  const points = curve.map((p, i) => `${(i * 100) / (curve.length - 1)},${100 - p}`).join(' ');
  const low = a.target === null ? 0 : Math.max(0, a.target - hit);
  const high = a.target === null ? 0 : Math.min(100, a.target + hit);
  return (
    <figure className="les-chart">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={uiText('Pedal de freio da tentativa {0}', a.n)}
      >
        {a.target !== null && (
          <rect className="les-band" x="0" y={100 - high} width="100" height={high - low} />
        )}
        <polyline points={points} />
      </svg>
      <figcaption className="ui-help">
        <span className="num">#{a.n}</span> {verdictText(a)}
        <span className="num">{uiText('{0} s', (a.durationS ?? 0).toFixed(1))}</span>
      </figcaption>
    </figure>
  );
}

function Charts({
  attempts,
  equipment,
}: {
  attempts: LessonAttempt[];
  equipment: LessonEquipment;
}) {
  return (
    <div className="les-charts">
      {attempts.map((a, i) => (
        <PedalChart
          key={a.n}
          a={a}
          // judged at the level the driver was on at the time
          hit={lessonTolerance(equipment, lessonLevel(attempts.slice(0, i))).hit}
        />
      ))}
    </div>
  );
}

type Stored = LessonRecord & { trackName: string | null };

function History({ lessons }: { lessons: Stored[] }) {
  if (lessons.length === 0) return null;
  return (
    <section className="ui-card les-history">
      <h2 className="ui-card-title">{uiText('Histórico')}</h2>
      {lessons.map((l) => {
        const score = lessonScore(l.attempts);
        const where = [l.trackName, l.cornerId && cornerLabel(l.cornerId, null)]
          .filter(Boolean)
          .join(' · ');
        return (
          <details key={l.id} className="les-past">
            <summary>
              <strong>{EXERCISES.find((e) => e.id === l.exercise)?.title}</strong>
              <span className="num">
                {uiText('{0} de {1} certas', score.hits, score.counted)}
                {score.meanError !== null &&
                  ` · ${uiText('erro médio {0}', Math.round(score.meanError))}`}
              </span>
              <span className="ui-help">
                {new Date(l.startedAt).toLocaleString(getLanguage(), {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
                {where && ` · ${where}`}
              </span>
            </summary>
            <Charts attempts={l.attempts} equipment={l.equipment} />
          </details>
        );
      })}
    </section>
  );
}

function Lesson({
  lesson,
  equipment,
  onStop,
}: {
  lesson: LiveLesson;
  equipment: LessonEquipment;
  onStop: () => void;
}) {
  const last = lesson.attempts.at(-1);
  const counted = lesson.attempts.filter((a) => !a.voidReason).length;
  const { score } = lesson;
  // once the next target is given, the numbers are about it; the last result moves to a caption
  const asking = lesson.phase === 'armed' || lesson.phase === 'measuring';
  const shown = asking ? undefined : last;
  const target = lesson.target ?? shown?.target ?? null;
  return (
    <section className="ui-card les-live" aria-live="polite">
      <div className="les-head">
        <h2 className="ui-card-title">
          {EXERCISES.find((e) => e.id === lesson.exercise)?.title}
          {lesson.cornerId ? ` · ${cornerLabel(lesson.cornerId, null)}` : ''}
        </h2>
        <span className="ui-badge">{phaseText(lesson)}</span>
      </div>

      {lesson.exercise !== 'brakeRelease' && (
        <div className="les-big">
          <div>
            <span className="ui-stat-label">{uiText('Alvo')}</span>
            <strong className="num">{target === null ? '–' : `${target}%`}</strong>
          </div>
          <div data-tone={shown ? tone(shown) : undefined}>
            <span className="ui-stat-label">{uiText('Você')}</span>
            <strong className="num">{shown?.measured == null ? '–' : `${shown.measured}%`}</strong>
          </div>
        </div>
      )}
      <p className="les-verdict" data-tone={shown ? tone(shown) : undefined}>
        {shown
          ? verdictText(shown)
          : last
            ? uiText('Anterior: {0}', verdictText(last))
            : uiText('Nenhuma tentativa ainda')}
      </p>

      <p className="ui-help">
        {uiText('Tentativa {0} de {1}', Math.min(counted + 1, lesson.planned), lesson.planned)}
        {lesson.exercise !== 'brakeRelease' && ` · ${uiText('margem ±{0}', lesson.tolerance.hit)}`}
        {score.meanError !== null && ` · ${uiText('erro médio {0}', Math.round(score.meanError))}`}
      </p>

      {lesson.attempts.length > 0 && (
        <ol className="les-attempts">
          {[...lesson.attempts].reverse().map((a) => (
            <li key={a.n} data-tone={tone(a)}>
              <span className="num">#{a.n}</span>
              <span className="num">
                {a.target === null ? '' : `${a.target}% → `}
                {a.measured === null ? '–' : `${a.measured}%`}
                {a.target === null && a.measured !== null ? ` ${uiText('de pico')}` : ''}
              </span>
              <span>{verdictText(a)}</span>
            </li>
          ))}
        </ol>
      )}

      {lesson.phase === 'done' && <Charts attempts={lesson.attempts} equipment={equipment} />}

      <button type="button" className="ui-btn" data-variant="secondary" onClick={onStop}>
        {lesson.phase === 'done' ? uiText('Fechar') : uiText('Encerrar aula')}
      </button>
    </section>
  );
}

export function LessonsPage() {
  const [lesson, setLesson] = useState<LiveLesson | null>(null);
  const [equipment, setEquipment] = useState<LessonEquipment>(() =>
    loadString(EQUIPMENT_KEY) === 'pad' ? 'pad' : 'wheel',
  );
  const [voice, setVoice] = useState<LessonVoice>(storedVoice);
  const radioOn = useEngineer((s) => s.enabled);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [corners, setCorners] = useState<MapCorner[]>([]);
  const [cornerId, setCornerId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Stored[]>([]);
  const idle = lesson === null;

  const poll = useCallback(async () => {
    setTrackId(live.frame?.track?.id ?? null);
    try {
      setLesson((await api.lesson()).lesson);
    } catch {
      // the connection indicator of the shell already says the server is gone
    }
  }, []);

  useEffect(() => {
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(timer);
  }, [poll]);

  useEffect(() => {
    setCorners([]);
    setCornerId('');
    if (!trackId) return;
    let stale = false;
    api
      .trackAnalysis(trackId)
      .then((track) => {
        if (stale) return;
        setCorners(track.corners);
        setCornerId(track.corners[0]?.id ?? '');
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [trackId]);

  // the list changes when a lesson ends, so it is read again each time the page is free
  useEffect(() => {
    if (!idle) return;
    api
      .lessons()
      .then(setHistory)
      .catch(() => {});
  }, [idle]);

  const run = async (action: () => Promise<LiveLesson | null>) => {
    setBusy(true);
    setError(null);
    try {
      setLesson(await action());
    } catch (e) {
      setError(
        e instanceof ApiError ? uiText(e.message) : uiText('Não foi possível iniciar a aula.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const start = (exercise: LessonExercise, corner: boolean) => {
    const body: LessonStart = {
      exercise,
      equipment,
      voice,
      ...(corner ? { cornerId } : {}),
    };
    void run(async () => (await api.startLesson(body)).lesson);
  };
  // stopping returns the finished lesson; the screen goes back to the list
  const stop = () =>
    void run(async () => {
      await api.stopLesson();
      return null;
    });

  return (
    <>
      <PageHead
        title={uiText('Aulas')}
        sub={uiText('Treinos curtos de freio: o alvo, a sua medida e o que ajustar.')}
      />
      <LiveEngineer headless />
      {!radioOn && (
        <div className="les-radio">
          <p className="ui-help">{uiText('Ligue o engenheiro para o Bono narrar a aula.')}</p>
          <button
            type="button"
            className="ui-btn"
            data-variant="secondary"
            onClick={() => setEngineerEnabled(true)}
          >
            {uiText('Ligar o engenheiro')}
          </button>
        </div>
      )}
      {error && (
        <p className="ui-error" role="alert">
          {error}
        </p>
      )}
      {lesson ? (
        <Lesson lesson={lesson} equipment={equipment} onStop={stop} />
      ) : (
        <div className="les-list">
          <section className="ui-card les-setup">
            <label className="ui-field">
              <span className="ui-label">{uiText('Equipamento')}</span>
              <select
                className="ui-select"
                value={equipment}
                onChange={(e) => {
                  const next = e.target.value as LessonEquipment;
                  setEquipment(next);
                  saveString(EQUIPMENT_KEY, next);
                }}
              >
                <option value="wheel">{uiText('Volante com pedais')}</option>
                <option value="pad">{uiText('Controle')}</option>
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">{uiText('Quanto o Bono fala')}</span>
              <select
                className="ui-select"
                value={voice}
                onChange={(e) => {
                  const next = e.target.value as LessonVoice;
                  setVoice(next);
                  saveString(VOICE_KEY, next);
                }}
              >
                <option value="all">{uiText('Tudo')}</option>
                <option value="less">{uiText('Menos: só o que muda ou errar')}</option>
                <option value="end">{uiText('Só no fim')}</option>
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">{uiText('Curva')}</span>
              <select
                className="ui-select"
                value={cornerId}
                disabled={corners.length === 0}
                onChange={(e) => setCornerId(e.target.value)}
              >
                {corners.length === 0 && (
                  <option value="">{uiText('Dirija numa pista reconhecida')}</option>
                )}
                {corners.map((c) => (
                  <option key={c.id} value={c.id}>
                    {cornerLabel(c.id, c.name)}
                  </option>
                ))}
              </select>
            </label>
          </section>
          {EXERCISES.map((e) => (
            <section key={e.id} className="ui-card les-card">
              <h2 className="ui-card-title">{e.title}</h2>
              <p className="ui-help">{e.text}</p>
              <button
                type="button"
                className="ui-btn"
                data-variant="primary"
                disabled={busy || (e.corner && !cornerId)}
                onClick={() => start(e.id, e.corner)}
              >
                {uiText('Começar')}
              </button>
            </section>
          ))}
          <History lessons={history} />
        </div>
      )}
    </>
  );
}
