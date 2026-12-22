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
  /** Empty while the module is not ready. */
  exercises: AcademyExercise[];
}

const soon = (n: number, title: string, idea: string): AcademyModule => ({
  n,
  title,
  idea,
  why: [],
  guide: '',
  exercises: [],
});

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
  soon(4, 'Virar', 'Ápice e um só movimento de volante.'),
  soon(5, 'Sair', 'Rolar o mínimo e abrir o gás em rampa.'),
  soon(6, 'A curva inteira', 'Frear, soltar, virar e sair juntos, com o tempo à vista.'),
  soon(7, 'Sequências', 'A última curva manda.'),
  soon(8, 'Aprender uma pista', 'Um método de referências numa pista nova.'),
  soon(9, 'Consistência', 'Variação pequena antes de tempo rápido.'),
  soon(10, 'Ganhar tempo', 'Uma variável por bloco.'),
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
  return counted.filter((a) => strictHit(a, lesson)).length >= PASS_HITS;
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
): AcademyModule | undefined {
  return ACADEMY.find(
    (m) => m.exercises.length > 0 && moduleState(m, lessons, carCode) !== 'mastered',
  );
}
