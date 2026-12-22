/** What matters of a race, one line per lap: net change of position, impacts and tyre warnings. */

import type { SessionEvent } from '@gt7/shared';
import { t as uiText } from '../../../lib/i18n.ts';
import { type TimelineRow, timelineRows } from '../../lib/race.ts';

export interface LapDigest {
  lap: number;
  tone: TimelineRow['tone'];
  parts: { key: string; tone: TimelineRow['tone']; text: string }[];
}

export function lapDigest(events: readonly SessionEvent[]): LapDigest[] {
  const laps = [...new Set(events.map((e) => e.lap))].sort((a, b) => a - b);
  const out: LapDigest[] = [];
  for (const lap of laps) {
    const own = events.filter((e) => e.lap === lap);
    const parts: LapDigest['parts'] = [];
    const moves = own.filter(
      (e) =>
        e.kind === 'position' && typeof e.data.from === 'number' && typeof e.data.to === 'number',
    );
    let tone: LapDigest['tone'] = 'neutral';
    if (moves.length > 0) {
      const from = moves[0]!.data.from as number;
      const to = moves.at(-1)!.data.to as number;
      if (from !== to) {
        tone = to < from ? 'gain' : 'loss';
        parts.push({ key: 'net', tone, text: uiText('P{0} → P{1}', from, to) });
      }
    }
    const impacts = own.filter((e) => e.kind === 'impact').length;
    if (impacts > 0) {
      parts.push({
        key: 'impacts',
        tone: 'loss',
        text: impacts === 1 ? uiText('1 impacto') : uiText('{0} impactos', impacts),
      });
    }
    const tyre = timelineRows(own.filter((e) => e.kind === 'tyreWearWarning')).at(-1);
    if (tyre) parts.push({ key: 'tyre', tone: 'neutral', text: tyre.text });
    if (parts.length > 0) out.push({ lap, tone, parts });
  }
  return out;
}
