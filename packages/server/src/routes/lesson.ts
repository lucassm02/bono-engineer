/**
 * /api/lesson — the training lesson (spec 22): GET the one in progress, POST to start one, DELETE to
 * end it. GET /api/lessons lists the stored ones, newest first.
 */

import {
  findTrackLayout,
  type LessonEffect,
  type LessonExercise,
  type LessonRecord,
  type LessonRefusal,
  type LessonStart,
  type LiveLesson,
} from '@gt7/shared';
import type { FastifyInstance } from 'fastify';
import {
  badRequest,
  bodyObject,
  conflict,
  notFound,
  type Obj,
  optNumber,
  queryString,
  reqString,
} from '../http.ts';
import type { RouteContext } from './context.ts';

const EXERCISES: readonly LessonExercise[] = [
  'brakeStep',
  'brakePeak',
  'brakeRelease',
  'brakeSpot',
  'brakeQuick',
  'brakeStraight',
  'turnOnce',
  'gasSteer',
  'shortCoast',
  'gasRamp',
  'fullCorner',
  'cornerBlock',
  'trackMarks',
  'steadyStint',
  'oneChange',
];

const REFUSALS: Record<LessonRefusal, string> = {
  notDriving: 'Para começar a aula, esteja dirigindo na pista.',
  race: 'A aula não começa durante uma corrida.',
  noCorner: 'Para este exercício a pista precisa estar identificada e ter curvas detectadas.',
  noReference: 'Para este exercício é preciso uma volta de referência sua nesta pista.',
  noSequence: 'Essa curva não abre um conjunto. Escolha uma seguida de perto por outra.',
  noBraking: 'Essa curva não tem uma freada que dê para treinar.',
  noSteering: 'Este exercício precisa do ângulo do volante, que o jogo não está enviando.',
};

type StoredLesson = LessonRecord & { trackName: string | null; venue: string | null };

export function lessonRoutes(app: FastifyInstance, ctx: RouteContext): void {
  const { runtime } = ctx;
  const store = runtime.store;

  app.get('/lessons', async (req): Promise<StoredLesson[]> => {
    const q = req.query as Obj;
    const exercise = queryString(q, 'exercise') as LessonExercise | undefined;
    if (exercise && !EXERCISES.includes(exercise)) throw badRequest('Exercício desconhecido.');
    const trackId = queryString(q, 'track');
    const cornerId = queryString(q, 'corner');
    const car = Number(queryString(q, 'car'));
    const limit = Math.min(500, Math.max(1, Number(queryString(q, 'limit')) || 50));
    return store
      .listLessons({
        ...(exercise ? { exercise } : {}),
        ...(trackId ? { trackId } : {}),
        ...(cornerId ? { cornerId } : {}),
        ...(Number.isInteger(car) && car > 0 ? { carCode: car } : {}),
        limit,
      })
      .map((lesson) => {
        const track = lesson.trackId ? store.getTrack(lesson.trackId) : null;
        const layout = track && findTrackLayout(track.name, track.layout, track.lengthM);
        return { ...lesson, trackName: track?.name ?? null, venue: layout?.venue ?? null };
      });
  });

  app.get('/lessons/:id/effect', async (req): Promise<{ effect: LessonEffect | null }> => {
    const id = reqString(req.params as Obj, 'id', 'aula', 160);
    const lesson = store.listLessons({ limit: 500 }).find((l) => l.id === id);
    if (!lesson) throw notFound('Aula não encontrada.');
    return { effect: await runtime.analysis.getLessonEffect(lesson) };
  });

  app.get(
    '/lesson',
    async (): Promise<{ lesson: LiveLesson | null }> => ({
      lesson: runtime.lesson,
    }),
  );

  app.post('/lesson', async (req): Promise<{ lesson: LiveLesson }> => {
    const b = bodyObject(req.body) as Obj;
    const exercise = reqString(b, 'exercise', 'exercise', 20) as LessonExercise;
    if (!EXERCISES.includes(exercise)) throw badRequest('Exercício desconhecido.');
    const equipment = b.equipment ?? 'wheel';
    if (equipment !== 'wheel' && equipment !== 'pad') throw badRequest('Equipamento inválido.');
    const voice = b.voice ?? 'all';
    if (voice !== 'all' && voice !== 'less' && voice !== 'end')
      throw badRequest('Opção de fala inválida.');
    const start: LessonStart = { exercise, equipment, voice };
    if (b.cornerId !== undefined) start.cornerId = reqString(b, 'cornerId', 'cornerId', 20);
    const target = optNumber(b, 'target', 'target', { min: 30, max: 100 });
    if (target != null) start.target = target;
    const reps = optNumber(b, 'reps', 'reps', { min: 1, max: 20 });
    if (reps != null) start.reps = Math.round(reps);
    const result = runtime.startLesson(start);
    if ('refused' in result) throw conflict(REFUSALS[result.refused], result.refused);
    return result;
  });

  app.delete(
    '/lesson',
    async (): Promise<{ lesson: LiveLesson | null }> => ({
      lesson: runtime.stopLesson(),
    }),
  );
}
