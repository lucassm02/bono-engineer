/**
 * Training lessons (specs 22 and 24): the learning trail, one module at a time, and the lesson in
 * progress with its attempts. The page
 * polls /api/lesson, so it also works on a second device next to the wheel.
 */

import {
  ACADEMY,
  type AcademyExercise,
  type AcademyModule,
  type AcademyState,
  DRILL_LIMITS,
  exerciseState,
  findTrackLayout,
  isCounted,
  isHit,
  type LessonAttempt,
  type LessonEquipment,
  type LessonExercise,
  type LessonLevel,
  type LessonRecord,
  type LessonStart,
  type LessonVoice,
  type LiveLesson,
  lessonLevel,
  lessonPassed,
  lessonScore,
  lessonTolerance,
  type MapCorner,
  moduleState,
  nextModule,
  PASS_ATTEMPTS,
  PASS_HITS,
} from '@gt7/shared';
import { useCallback, useEffect, useState } from 'react';
import { LiveEngineer } from '../../components/LiveEngineer.tsx';
import { getLanguage, t as uiText } from '../../lib/i18n.ts';
import { type Route, routes } from '../../lib/route.ts';
import { loadString, saveString } from '../../lib/storage.ts';
import { live } from '../../live/liveStore.ts';
import { setEngineerEnabled, useEngineer } from '../../state/engineer.ts';
import { cornerLabel } from '../../views/MapView.tsx';
import { ApiError, api } from '../api.ts';
import { PageHead } from '../components/ui.tsx';

const POLL_MS = 500;
const EQUIPMENT_KEY = 'bono.lesson.equipment';
const VOICE_KEY = 'bono.lesson.voice';

const needsCorner = (id: LessonExercise) => EXERCISES.some((e) => e.id === id && e.corner);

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
  {
    id: 'brakeSpot',
    corner: true,
    get title() {
      return uiText('Mesmo ponto');
    },
    get text() {
      return uiText('A primeira passagem marca o ponto; repita nas cinco seguintes.');
    },
  },
  {
    id: 'brakeQuick',
    corner: true,
    get title() {
      return uiText('Pico rápido');
    },
    get text() {
      return uiText('Chegue ao pico de freio logo que encostar no pedal.');
    },
  },
  {
    id: 'brakeStraight',
    corner: true,
    get title() {
      return uiText('Frear reto');
    },
    get text() {
      return uiText('Faça o pico de freio antes de virar o volante.');
    },
  },
  {
    id: 'turnOnce',
    corner: true,
    get title() {
      return uiText('Um movimento');
    },
    get text() {
      return uiText('Do começo da curva ao ápice, sem corrigir o volante.');
    },
  },
  {
    id: 'gasSteer',
    corner: true,
    get title() {
      return uiText('Gás sem volante a mais');
    },
    get text() {
      return uiText('Com o acelerador aberto, não aumente o volante.');
    },
  },
  {
    id: 'shortCoast',
    corner: true,
    get title() {
      return uiText('Rolagem curta');
    },
    get text() {
      return uiText('Pouco tempo sem freio nem gás.');
    },
  },
  {
    id: 'gasRamp',
    corner: true,
    get title() {
      return uiText('Gás em rampa');
    },
    get text() {
      return uiText('Abra o acelerador aos poucos, sem tirar o pé.');
    },
  },
  {
    id: 'fullCorner',
    corner: true,
    get title() {
      return uiText('Curva completa');
    },
    get text() {
      return uiText('Freio, soltura, volante e gás na mesma passagem.');
    },
  },
  {
    id: 'cornerBlock',
    corner: true,
    get title() {
      return uiText('Conjunto de curvas');
    },
    get text() {
      return uiText('Tempo do conjunto contra a sua volta de referência.');
    },
  },
  {
    id: 'trackMarks',
    corner: false,
    get title() {
      return uiText('Marcar e repetir');
    },
    get text() {
      return uiText('Uma volta marca cada freada; a seguinte repete.');
    },
  },
  {
    id: 'steadyStint',
    corner: false,
    get title() {
      return uiText('Stint estável');
    },
    get text() {
      return uiText('Cinco voltas perto do tempo da primeira.');
    },
  },
  {
    id: 'oneChange',
    corner: true,
    get title() {
      return uiText('Uma variável');
    },
    get text() {
      return uiText('Três passagens como base, depois mude uma coisa só.');
    },
  },
];

function verdictText(a: LessonAttempt): string {
  if (a.voidReason === 'short') return uiText('Soltou rápido demais');
  if (a.voidReason === 'noBraking') return uiText('Sem frenagem');
  if (a.voidReason === 'invalidLap') return uiText('Volta inválida');
  if (a.voidReason === 'noTurn') return uiText('Sem virar o volante');
  if (a.voidReason === 'noThrottle') return uiText('Não voltou ao acelerador');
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
    case 'mark':
      return uiText('Essa é a sua marca');
    case 'earlier':
      return uiText('Freou antes da marca');
    case 'later':
      return uiText('Freou depois da marca');
    case 'slow':
      return uiText('Demorou a chegar no pico');
    case 'turning':
      return uiText('Freou com o volante virado');
    case 'sawing':
      return uiText('Corrigiu o volante na entrada');
    case 'wheelOnGas':
      return uiText('Pôs volante com o gás aberto');
    case 'coastNone':
      return uiText('Emendou o freio no acelerador');
    case 'coastLong':
      return uiText('Rolou tempo demais');
    case 'stab':
      return uiText('Socou o acelerador');
    case 'lift':
      return uiText('Tirou o pé na saída');
    case 'slowBlock':
      return uiText('Perdeu tempo no conjunto');
    case 'slowExit':
      return uiText('Saiu devagar do conjunto');
    case 'slowerLap':
      return uiText('Mais lenta que o ritmo');
    case 'fasterLap':
      return uiText('Mais rápida que o ritmo');
    case 'slowerPass':
      return uiText('Sem ganho no trecho');
    default:
      return '';
  }
}

const tone = (a: LessonAttempt) => (!isCounted(a) ? undefined : isHit(a) ? 'gain' : 'loss');

/** Drills that ask for a pedal pressure or a release; the others measure something else. */
const PEDAL_DRILLS: readonly LessonExercise[] = ['brakeStep', 'brakePeak', 'brakeRelease'];

/** A value of a drill that does not measure the pedal, with its unit. */
function drillValue(exercise: LessonExercise, value: number | undefined): string {
  if (value === undefined) return '–';
  const sign = value > 0 ? '+' : '';
  if (exercise === 'brakeSpot' || exercise === 'trackMarks') return `${sign}${Math.round(value)} m`;
  if (['cornerBlock', 'steadyStint', 'oneChange'].includes(exercise)) {
    return uiText('{0} s', `${sign}${value.toFixed(2)}`);
  }
  if (exercise === 'brakeStraight' || exercise === 'gasRamp') return `${Math.round(value * 100)}%`;
  if (exercise === 'turnOnce') return String(value);
  return uiText('{0} s', value.toFixed(2));
}

/** What the drill accepts on a level; the whole corner has no single number. */
function drillLimit(exercise: LessonExercise, level: LessonLevel): string {
  if (exercise === 'fullCorner') return '–';
  const limit = DRILL_LIMITS[exercise as keyof typeof DRILL_LIMITS][level];
  if (exercise === 'brakeSpot' || exercise === 'trackMarks') return `±${limit} m`;
  if (exercise === 'steadyStint') return `±${drillValue('brakeQuick', limit)}`;
  return drillValue(exercise, limit);
}

function phaseText(l: LiveLesson): string {
  if (l.phase === 'done') return uiText('Fim da aula');
  if (l.exercise === 'trackMarks' || l.exercise === 'steadyStint') return uiText('Dê voltas');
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

type Stored = LessonRecord & { trackName: string | null; venue: string | null };

const STATE_TEXT: Record<AcademyState, () => string> = {
  new: () => uiText('Novo'),
  training: () => uiText('Treinando'),
  mastered: () => uiText('Dominado'),
};

function Trail({ lessons, carCode }: { lessons: Stored[]; carCode: number | null }) {
  const next = nextModule(lessons, carCode);
  return (
    <ol className="les-trail">
      {ACADEMY.map((m) => {
        const ready = m.exercises.length > 0;
        const state = moduleState(m, lessons, carCode);
        return (
          <li key={m.n} className="ui-card les-card">
            <div className="les-head">
              <h2 className="ui-card-title">
                <span className="num">{m.n}.</span> {uiText(m.title)}
              </h2>
              <span className="ui-badge">{ready ? STATE_TEXT[state]() : uiText('Em breve')}</span>
            </div>
            <p className="ui-help">{uiText(m.idea)}</p>
            {ready && (
              <a
                className="ui-btn"
                data-variant={m === next ? 'primary' : 'secondary'}
                href={routes.lessons({ m: String(m.n) })}
              >
                {m === next ? uiText('Continue daqui') : uiText('Abrir')}
              </a>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** One exercise of a module: its tracks, and the start button once the right one is open. */
function ExerciseCard({
  exercise,
  state,
  venue,
  disabled,
  onStart,
}: {
  exercise: AcademyExercise;
  state: AcademyState;
  venue: string | null;
  disabled: boolean;
  onStart: () => void;
}) {
  const info = EXERCISES.find((e) => e.id === exercise.id)!;
  const rightTrack = venue === exercise.train || venue === exercise.proof;
  return (
    <section className="ui-card les-card">
      <div className="les-head">
        <h2 className="ui-card-title">{info.title}</h2>
        <span className="ui-badge">{STATE_TEXT[state]()}</span>
      </div>
      <p className="ui-help">{info.text}</p>
      {exercise.pick && <p className="ui-help">{uiText(exercise.pick)}</p>}
      <dl className="les-tracks">
        <dt className="ui-stat-label">{uiText('Treino')}</dt>
        <dd>{exercise.train}</dd>
        <dt className="ui-stat-label">{uiText('Prova')}</dt>
        <dd>{exercise.proof}</dd>
      </dl>
      {!rightTrack && <p>{uiText('Abra {0} em contrarrelógio.', exercise.train)}</p>}
      <button
        type="button"
        className="ui-btn"
        data-variant={rightTrack ? 'primary' : 'secondary'}
        disabled={disabled}
        onClick={onStart}
      >
        {rightTrack ? uiText('Começar') : uiText('Treinar na pista aberta')}
      </button>
    </section>
  );
}

function ModuleHead({ module }: { module: AcademyModule }) {
  return (
    <section className="ui-card les-why">
      <a href={routes.lessons()}>{uiText('Voltar à trilha')}</a>
      <h2 className="ui-card-title">
        <span className="num">{module.n}.</span> {uiText(module.title)}
      </h2>
      {module.why.map((line) => (
        <p key={line}>{uiText(line)}</p>
      ))}
      <p className="ui-help">
        {uiText(
          'Para dominar: {0} de {1} na margem mais estreita, na pista de prova e em outra, em dias diferentes, com o mesmo carro.',
          PASS_HITS,
          PASS_ATTEMPTS,
        )}
      </p>
      <a href={routes.guide({ q: module.guide })}>{uiText('Ler no Guia de pilotagem')}</a>
    </section>
  );
}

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
  const counted = lesson.attempts.filter(isCounted).length;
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

      {!PEDAL_DRILLS.includes(lesson.exercise) && (
        <div className="les-big">
          <div>
            <span className="ui-stat-label">
              {lesson.exercise === 'fullCorner' ? uiText('Meta') : uiText('Limite')}
            </span>
            <strong className="num">{drillLimit(lesson.exercise, lesson.level)}</strong>
          </div>
          <div data-tone={shown ? tone(shown) : undefined}>
            <span className="ui-stat-label">{uiText('Você')}</span>
            <strong className="num">{drillValue(lesson.exercise, shown?.value)}</strong>
          </div>
        </div>
      )}
      {(lesson.exercise === 'brakeStep' || lesson.exercise === 'brakePeak') && (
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
        {lesson.exercise === 'trackMarks'
          ? uiText(
              '{0} freadas marcadas',
              lesson.attempts.filter((a) => a.verdict === 'mark').length,
            )
          : uiText('Tentativa {0} de {1}', Math.min(counted + 1, lesson.planned), lesson.planned)}
        {(lesson.exercise === 'brakeStep' || lesson.exercise === 'brakePeak') &&
          ` · ${uiText('margem ±{0}', lesson.tolerance.hit)}`}
        {score.meanError !== null && ` · ${uiText('erro médio {0}', Math.round(score.meanError))}`}
      </p>

      {lesson.attempts.length > 0 && (
        <ol className="les-attempts">
          {[...lesson.attempts].reverse().map((a) => (
            <li key={a.n} data-tone={tone(a)}>
              <span className="num">#{a.n}</span>
              <span className="num">
                {a.cornerId ? `${cornerLabel(a.cornerId, null)} ` : ''}
                {!PEDAL_DRILLS.includes(lesson.exercise) ? (
                  drillValue(lesson.exercise, a.value)
                ) : (
                  <>
                    {a.target === null ? '' : `${a.target}% → `}
                    {a.measured === null ? '–' : `${a.measured}%`}
                    {a.target === null && a.measured !== null ? ` ${uiText('de pico')}` : ''}
                  </>
                )}
              </span>
              <span>{verdictText(a)}</span>
            </li>
          ))}
        </ol>
      )}

      {lesson.phase === 'done' && (
        <>
          <p>
            {lessonPassed({ equipment, attempts: lesson.attempts })
              ? uiText('Passou no critério. Repita em outra pista, em outro dia.')
              : uiText(
                  'Ainda não passou: o critério é {0} de {1} na margem mais estreita.',
                  PASS_HITS,
                  PASS_ATTEMPTS,
                )}
          </p>
          <Charts attempts={lesson.attempts} equipment={equipment} />
        </>
      )}

      <button type="button" className="ui-btn" data-variant="secondary" onClick={onStop}>
        {lesson.phase === 'done' ? uiText('Fechar') : uiText('Encerrar aula')}
      </button>
    </section>
  );
}

export function LessonsPage({ route }: { route: Route }) {
  const module = ACADEMY.find((m) => String(m.n) === route.query.m && m.exercises.length > 0);
  const [venue, setVenue] = useState<string | null>(null);
  const [carCode, setCarCode] = useState<number | null>(null);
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
    const track = live.frame?.track;
    setTrackId(track?.id ?? null);
    const layout = track?.name
      ? findTrackLayout(track.name, null, track.lengthM ?? undefined)
      : undefined;
    setVenue(layout?.venue ?? null);
    setCarCode(live.frame?.car.carCode || null);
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
        sub={uiText('Uma trilha prática: cada módulo se treina na pista e a telemetria confere.')}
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
          {module ? (
            <>
              <ModuleHead module={module} />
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
                {module.exercises.some((e) => needsCorner(e.id)) && (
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
                )}
              </section>
              {module.exercises.map((e) => (
                <ExerciseCard
                  key={e.id}
                  exercise={e}
                  state={exerciseState(e, history, carCode)}
                  venue={venue}
                  disabled={busy || (needsCorner(e.id) && !cornerId)}
                  onStart={() => start(e.id, needsCorner(e.id))}
                />
              ))}
            </>
          ) : (
            <>
              <Trail lessons={history} carCode={carCode} />
              <History lessons={history.slice(0, 30)} />
            </>
          )}
        </div>
      )}
    </>
  );
}
