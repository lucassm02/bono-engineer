/** Numbered list of laps (fastest first) with the actions of each one. */

import type { Lap } from '@gt7/shared';
import { formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { formatDateTime } from '../../lib/labels.ts';
import { LapQuickActions } from '../LapActions.tsx';
import { Tag } from '../ui.tsx';

export function LapList({
  laps,
  hasTopReference,
  onChanged,
}: {
  laps: Lap[];
  hasTopReference: boolean;
  onChanged: () => void;
}) {
  const pb = laps[0];
  return (
    <ol className="a-toplaps">
      {laps.map((l, i) => (
        <li key={l.id}>
          <div className="a-toplap-main">
            <span className="a-toplap-pos num">{i + 1}º</span>
            <span className="a-toplap-time num" data-best={i === 0 ? '1' : '0'}>
              {formatLapTime(l.timeMs)}
            </span>
            <a className="a-toplap-when" href={routes.session(l.sessionId)}>
              {formatDateTime(l.startedAt)}
              {` ${uiText('· volta')} `}
              {l.number}
            </a>
            {l.isReference && <Tag tone="ref">ref</Tag>}
          </div>
          <LapQuickActions
            lap={l}
            pbLapId={pb?.id ?? null}
            hasTopReference={hasTopReference}
            onChanged={onChanged}
            onDeleted={onChanged}
          />
        </li>
      ))}
    </ol>
  );
}
