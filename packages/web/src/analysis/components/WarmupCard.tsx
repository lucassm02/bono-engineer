/** The five-minute warm-up (spec 25): the three costliest corners of this track, a few tries each. */

import { type LessonExercise, lessonForCorner, WARMUP_REPS } from '@gt7/shared';
import { t as uiText } from '../../lib/i18n.ts';
import { api } from '../api.ts';
import { cornerLabel } from '../lib/chartData.ts';
import { useFetch } from '../useFetch.ts';

export function WarmupCard({
  trackId,
  carCode,
  done,
  titleOf,
  disabled,
  onStart,
  onRestart,
}: {
  trackId: string;
  carCode: number;
  /** Steps already started. */
  done: number;
  titleOf: (exercise: LessonExercise) => string | undefined;
  disabled: boolean;
  onStart: (exercise: LessonExercise, cornerId: string) => void;
  onRestart: () => void;
}) {
  const found = useFetch(`warm:${trackId}:${carCode}`, () => api.warmup(trackId, carCode));
  const rows = found.data?.focus?.report.rows ?? [];
  if (rows.length === 0) return null;
  const steps = rows.map((row) => ({ row, lesson: lessonForCorner(row) }));
  const next = steps[done];

  return (
    <section className="ui-card focus" aria-label={uiText('Aquecimento')}>
      <h2 className="ui-card-title">{uiText('Aquecimento')}</h2>
      <p className="ui-help">
        {uiText('As curvas que mais custam nesta pista, {0} tentativas em cada.', WARMUP_REPS)}
      </p>
      <ol className="focus-steps">
        {steps.map(({ row, lesson }, i) => (
          <li key={row.cornerId} data-done={i < done ? '1' : undefined}>
            {cornerLabel({ id: row.cornerId, name: row.name })} · {titleOf(lesson.exercise)}
          </li>
        ))}
      </ol>
      {next ? (
        <button
          type="button"
          className="ui-btn"
          data-variant="secondary"
          disabled={disabled}
          onClick={() => onStart(next.lesson.exercise, next.row.cornerId)}
        >
          {done === 0 ? uiText('Começar o aquecimento') : uiText('Próxima curva')}
        </button>
      ) : (
        <button type="button" className="ui-btn" data-variant="secondary" onClick={onRestart}>
          {uiText('Aquecimento feito. Repetir')}
        </button>
      )}
    </section>
  );
}
