/**
 * /api/lesson — the training lesson (spec 22): GET the one in progress, POST to start one, DELETE to
 * end it. Lessons are not stored yet.
 */

import type { LessonExercise, LessonRefusal, LessonStart, LiveLesson } from '@gt7/shared';
import type { FastifyInstance } from 'fastify';
import { badRequest, bodyObject, conflict, type Obj, optNumber, reqString } from '../http.ts';
import type { RouteContext } from './context.ts';

const EXERCISES: readonly LessonExercise[] = ['brakeStep', 'brakePeak', 'brakeRelease'];

const REFUSALS: Record<LessonRefusal, string> = {
  notDriving: 'Para começar a aula, esteja dirigindo na pista.',
  race: 'A aula não começa durante uma corrida.',
  noCorner: 'Para este exercício a pista precisa estar identificada e ter curvas detectadas.',
  noReference: 'Para este exercício é preciso uma volta de referência sua nesta pista.',
  noBraking: 'Essa curva não tem uma freada que dê para treinar.',
};

export function lessonRoutes(app: FastifyInstance, ctx: RouteContext): void {
  const { runtime } = ctx;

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
