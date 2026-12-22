/**
 * The learning trail (spec 24): modules, their exercises and tracks as plain data, and the progress
 * read from the stored lessons. Pure. Texts are pt-BR keys, translated by the screen.
 */

import {
  brakeVerdict,
  isCounted,
  type LessonAttempt,
  type LessonExercise,
  type LessonRecord,
  lessonTolerance,
} from './lesson.ts';

export interface AcademyExercise {
  id: LessonExercise;
  /** Venue names of the track catalogue. */
  train: string;
  proof: string;
  /** Which corner to pick; none on the straight. */
  pick?: string;
}

export interface AcademyModule {
  n: number;
  title: string;
  idea: string;
  why: string[];
  /** Search that opens the matching article of the driving guide. */
  guide: string;
  exercises: AcademyExercise[];
}

export const ACADEMY: readonly AcademyModule[] = [
  {
    n: 1,
    title: 'Olhar e marcar',
    idea: 'Referência fixa: repetir o mesmo ponto.',
    why: [
      'Escolha uma referência que não se mexe: uma placa, o começo de uma zebra, uma sombra.',
      'Olhe para a referência, freie nela e leve o olhar para a curva.',
      'A primeira passagem vira a sua marca; as próximas tentam repetir.',
    ],
    guide: 'Ponto de frenagem',
    exercises: [
      {
        id: 'brakeSpot',
        train: 'Fuji International Speedway',
        proof: 'Red Bull Ring',
        pick: 'Escolha uma freada forte, com uma placa ou zebra por perto.',
      },
    ],
  },
  {
    n: 2,
    title: 'Frear',
    idea: 'Conhecer o pedal: pico rápido, com o carro reto.',
    why: [
      'O pneu freia mais no começo, com o carro rápido e reto.',
      'Quem sabe quanto está pisando consegue repetir a freada volta após volta.',
      'Primeiro decore o pedal na reta, depois acerte a pressão numa curva de verdade.',
    ],
    guide: 'Pressão e modulação do freio',
    exercises: [
      { id: 'brakeStep', train: 'Special Stage Route X', proof: 'Autodromo Nazionale Monza' },
      {
        id: 'brakePeak',
        train: 'Fuji International Speedway',
        proof: 'Autodromo Nazionale Monza',
        pick: 'Escolha a freada mais forte da volta.',
      },
      {
        id: 'brakeQuick',
        train: 'Fuji International Speedway',
        proof: 'Autodromo Nazionale Monza',
        pick: 'Escolha a freada mais forte da volta.',
      },
      {
        id: 'brakeStraight',
        train: 'Fuji International Speedway',
        proof: 'Autodromo Nazionale Monza',
        pick: 'Escolha uma freada em reta antes de uma curva fechada.',
      },
    ],
  },
  {
    n: 3,
    title: 'Soltar o freio',
    idea: 'Mais volante, menos freio.',
    why: [
      'O pneu divide a aderência entre frear e virar.',
      'Conforme o volante entra, o pedal sai aos poucos, até perto do meio da curva.',
      'Soltar de uma vez tira o peso da dianteira e o carro para de virar.',
    ],
    guide: 'Trail braking',
    exercises: [
      {
        id: 'brakeRelease',
        train: 'Autodrome Lago Maggiore',
        proof: 'Deep Forest Raceway',
        pick: 'Escolha uma curva em que você entra virando e ainda freando.',
      },
    ],
  },
  {
    n: 4,
    title: 'Virar',
    idea: 'Um só movimento de volante.',
    why: [
      'Um movimento só: o volante entra, para no ápice e volta.',
      'Corrigir no meio da curva gasta o pneu e atrasa o acelerador.',
      'Na saída, abra o gás sem pôr mais volante.',
    ],
    guide: 'Rotação',
    exercises: [
      {
        id: 'turnOnce',
        train: 'Autodrome Lago Maggiore',
        proof: 'Nürburgring',
        pick: 'Escolha uma curva média, de um ápice só.',
      },
      {
        id: 'gasSteer',
        train: 'Autodrome Lago Maggiore',
        proof: 'Nürburgring',
        pick: 'Escolha uma curva com reta depois.',
      },
    ],
  },
  {
    n: 5,
    title: 'Sair',
    idea: 'Rolar o mínimo e abrir o gás em rampa.',
    why: [
      'Entre soltar o freio e acelerar, deixe o carro rolar pouco: nem zero, nem muito.',
      'Abra o acelerador em rampa, sem socar e sem tirar o pé.',
    ],
    guide: 'Saída',
    exercises: [
      {
        id: 'shortCoast',
        train: 'Autódromo de Interlagos',
        proof: 'Red Bull Ring',
        pick: 'Escolha a curva lenta com a maior reta depois.',
      },
      {
        id: 'gasRamp',
        train: 'Autódromo de Interlagos',
        proof: 'Red Bull Ring',
        pick: 'Escolha a curva lenta com a maior reta depois.',
      },
    ],
  },
  {
    n: 6,
    title: 'A curva inteira',
    idea: 'Frear, soltar, virar e sair juntos, com o tempo à vista.',
    why: [
      'Agora tudo junto na mesma curva: frear reto, soltar, virar uma vez e sair.',
      'O Bono aponta uma correção por passagem, a primeira que faltou.',
    ],
    guide: 'Linha',
    exercises: [
      {
        id: 'fullCorner',
        train: 'Fuji International Speedway',
        proof: 'Circuit de Spa-Francorchamps',
        pick: 'Escolha uma curva em que você freia forte e sai para uma reta.',
      },
    ],
  },
  {
    n: 7,
    title: 'Sequências',
    idea: 'A última curva manda.',
    why: [
      'Em curvas encadeadas, o que vale é o tempo do conjunto e a saída da última.',
      'Perder um pouco na primeira costuma render nas seguintes.',
    ],
    guide: 'Linha',
    exercises: [
      {
        id: 'cornerBlock',
        train: 'Suzuka Circuit',
        proof: 'Autódromo de Interlagos',
        pick: 'Escolha a primeira curva de um conjunto encadeado.',
      },
    ],
  },
  {
    n: 8,
    title: 'Aprender uma pista',
    idea: 'Um método de referências numa pista nova.',
    why: [
      'Na primeira volta, escolha uma referência para cada freada: o Bono marca o ponto.',
      'Na volta seguinte, repita cada uma. Freie cedo no começo e adiante aos poucos.',
    ],
    guide: 'Ponto de frenagem',
    exercises: [{ id: 'trackMarks', train: 'Nürburgring', proof: 'Circuit de Spa-Francorchamps' }],
  },
  {
    n: 9,
    title: 'Consistência',
    idea: 'Variação pequena antes de tempo rápido.',
    why: [
      'Antes de ser rápido, ser igual: cinco voltas quase no mesmo tempo.',
      'Escolha um ritmo confortável. A primeira volta vale como marca.',
    ],
    guide: 'Consistência',
    exercises: [
      { id: 'steadyStint', train: 'Red Bull Ring', proof: 'WeatherTech Raceway Laguna Seca' },
    ],
  },
  {
    n: 10,
    title: 'Ganhar tempo',
    idea: 'Uma variável por bloco.',
    why: [
      'Três passagens dizem quanto você costuma levar no trecho.',
      'Depois mude uma coisa só: onde freia, como solta ou quando acelera.',
    ],
    guide: 'Como treinar',
    exercises: [
      {
        id: 'oneChange',
        train: 'WeatherTech Raceway Laguna Seca',
        proof: 'Daytona International Speedway',
        pick: 'Escolha a curva em que você mais perde tempo.',
      },
    ],
  },
];

/** Counted attempts and hits, at the narrowest tolerance, of a lesson that passes. */
export const PASS_ATTEMPTS = 5;
export const PASS_HITS = 4;

/** A hit at the narrowest tolerance, whatever level the lesson was at. */
function strictHit(a: LessonAttempt, lesson: Pick<LessonRecord, 'equipment'>): boolean {
  if (a.strict !== undefined) return a.strict;
  // lessons stored before the mark: pedal targets can be judged again, releases cannot
  if (a.target === null || a.measured === null) return false;
  return brakeVerdict(a.target, a.measured, lessonTolerance(lesson.equipment, 3)) === 'hit';
}

export function lessonPassed(lesson: Pick<LessonRecord, 'equipment' | 'attempts'>): boolean {
  const counted = lesson.attempts.filter(isCounted);
  if (counted.length < PASS_ATTEMPTS) return false;
  // as a share, for lessons that cover every braking of a lap
  const hits = counted.filter((a) => strictHit(a, lesson)).length;
  return hits * PASS_ATTEMPTS >= counted.length * PASS_HITS;
}

export type AcademyState = 'new' | 'training' | 'mastered';

export type AcademyLesson = Pick<
  LessonRecord,
  'exercise' | 'equipment' | 'attempts' | 'carCode' | 'startedAt'
> & {
  /** Venue of the track the lesson was on, when recognised. */
  venue: string | null;
};

/**
 * Mastered: passed on the proof track and on another one, on different days, with one same car.
 * `carCode` restricts it to that car.
 */
export function exerciseState(
  exercise: AcademyExercise,
  lessons: readonly AcademyLesson[],
  carCode: number | null = null,
): AcademyState {
  const own = lessons.filter(
    (l) => l.exercise === exercise.id && (carCode === null || l.carCode === carCode),
  );
  if (own.length === 0) return 'new';
  const passed = own.filter((l) => l.venue !== null && lessonPassed(l));
  const day = (at: number) => new Date(at).toDateString();
  const mastered = passed.some(
    (proof) =>
      proof.venue === exercise.proof &&
      passed.some(
        (other) =>
          other.carCode === proof.carCode &&
          other.venue !== proof.venue &&
          day(other.startedAt) !== day(proof.startedAt),
      ),
  );
  return mastered ? 'mastered' : 'training';
}

export function moduleState(
  module: AcademyModule,
  lessons: readonly AcademyLesson[],
  carCode: number | null = null,
): AcademyState {
  const states = module.exercises.map((e) => exerciseState(e, lessons, carCode));
  if (states.length === 0 || states.every((s) => s === 'new')) return 'new';
  return states.every((s) => s === 'mastered') ? 'mastered' : 'training';
}

/** "Continue here": the first ready module not yet mastered. */
export function nextModule(
  lessons: readonly AcademyLesson[],
  carCode: number | null = null,
  modules: readonly AcademyModule[] = ACADEMY,
): AcademyModule | undefined {
  return modules.find(
    (m) => m.exercises.length > 0 && moduleState(m, lessons, carCode) !== 'mastered',
  );
}
