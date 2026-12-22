/** What is left to get ready for one Daily race (spec 25), on its card. */

import { lessonPassed } from '@gt7/shared';
import { formatLapTime } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { qualiRuns } from '../../lib/quali.ts';
import { routes } from '../../lib/route.ts';
import { api } from '../api.ts';
import { dailyPrep } from '../lib/dailies.ts';
import type { TrackOverview } from '../lib/history.ts';
import { useFetch } from '../useFetch.ts';

export function DailyPrep({ from, track }: { from: string; track: TrackOverview }) {
  const carCode = track.best?.carCode;
  const lessons = useFetch('prep-lessons', () => api.lessons());
  const goal = useFetch(carCode === undefined ? null : `goal:${track.id}:${carCode}`, () =>
    api.trackGoal(track.id, carCode!),
  );
  if (!lessons.data) return null;

  const since = Date.parse(from);
  const done = dailyPrep({
    validLaps: track.validLapCount,
    steadyPassed: lessons.data.some(
      (l) =>
        l.trackId === track.id &&
        l.exercise === 'steadyStint' &&
        l.startedAt >= since &&
        lessonPassed(l),
    ),
    qualiDone: qualiRuns().some((r) => r.trackId === track.id && r.at >= since),
    hasGoal: !!goal.data?.active,
  });
  const goalMs = goal.data?.active?.targetMs;
  const steps = [
    { id: 'learn', text: uiText('Aprender a pista'), href: routes.lessons({ m: '8' }) },
    { id: 'stint', text: uiText('Stint estável'), href: routes.lessons({ m: '9' }) },
    { id: 'quali', text: uiText('Simulado de classificação'), href: routes.lessons() },
    {
      id: 'goal',
      text: goalMs ? uiText('Meta: {0}', formatLapTime(goalMs)) : uiText('Meta de tempo'),
      href: routes.track(track.id, { from: 'dailies' }),
    },
  ] as const;

  return (
    <div className="dl-prep">
      <span className="ui-stat-label">{uiText('Preparação')}</span>
      <ul>
        {steps.map((s) => (
          <li key={s.id} data-done={done[s.id] ? '1' : undefined}>
            <span aria-hidden="true">{done[s.id] ? '✓' : '○'}</span> <a href={s.href}>{s.text}</a>
            <span className="visually-hidden">
              {done[s.id] ? uiText('feito') : uiText('a fazer')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
