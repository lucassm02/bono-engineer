/** The driver over the last weeks (spec 25): lesson hits per skill and how steady the laps were. */

import type { ProfileSkill, ProfileWeek } from '@gt7/shared';
import { formatFixed } from '../../lib/format.ts';
import { t as uiText } from '../../lib/i18n.ts';
import { api } from '../api.ts';
import { useFetch } from '../useFetch.ts';

const SKILLS: [ProfileSkill, () => string][] = [
  ['braking', () => uiText('Frenagem')],
  ['release', () => uiText('Soltura e volante')],
  ['exit', () => uiText('Saída')],
];

const percent = (s: ProfileWeek['skills'][ProfileSkill]) =>
  s ? `${Math.round((s.hits / s.counted) * 100)}%` : '–';

const weekLabel = (ago: number) => (ago === 0 ? uiText('Esta semana') : uiText('Há {0} sem.', ago));

export function ProfileCard() {
  const weeks = useFetch('profile', () => api.profile()).data?.weeks;
  if (!weeks?.length) return null;
  return (
    <section className="ui-card focus" aria-label={uiText('Seu perfil')}>
      <h2 className="ui-card-title">{uiText('Seu perfil')}</h2>
      <div className="focus-scroll">
        <table className="focus-table num">
          <thead>
            <tr>
              <th scope="col" />
              {weeks.map((w) => (
                <th key={w.weeksAgo} scope="col">
                  {weekLabel(w.weeksAgo)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SKILLS.map(([skill, label]) => (
              <tr key={skill}>
                <th scope="row">{label()}</th>
                {weeks.map((w) => (
                  <td key={w.weeksAgo}>{percent(w.skills[skill])}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">{uiText('Variação das voltas')}</th>
              {weeks.map((w) => (
                <td key={w.weeksAgo}>
                  {w.spreadMs === null ? '–' : `${formatFixed(w.spreadMs / 1000, 2)} s`}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="ui-help">
        {uiText('Acertos nas aulas de cada semana. Na variação, quanto menor, mais constante.')}
      </p>
    </section>
  );
}
