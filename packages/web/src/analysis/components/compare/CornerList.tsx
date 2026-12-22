/**
 * The corners of the comparison, costliest first (or in track order), with the delta of each. The
 * selected one drives the charts, the map and the advice. Phones use the stepper instead.
 */

import type { CornerComparisonRow } from '@gt7/shared';
import { type KeyboardEvent, useEffect, useRef } from 'react';
import { Icon } from '../../../components/ui/Icon.tsx';
import { formatDelta } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { type CornerSort, cornerLabel, timeTone } from '../../lib/chartData.ts';

/** Selection that means "no corner: the whole lap". */
export const WHOLE_LAP = 'all';

interface Props {
  /** Already sorted. */
  rows: CornerComparisonRow[];
  selected: string;
  onSelect: (id: string) => void;
  sort: CornerSort;
  onSort: (s: CornerSort) => void;
  totalDeltaMs: number;
}

export function CornerList({ rows, selected, onSelect, sort, onSort, totalDeltaMs }: Props) {
  const listRef = useRef<HTMLUListElement>(null);
  const ids = [WHOLE_LAP, ...rows.map((r) => r.corner.id)];

  // Keeps the selected corner visible inside the list without scrolling the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when selection or order change
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !item) return;
    const l = list.getBoundingClientRect();
    const i = item.getBoundingClientRect();
    if (i.top < l.top) list.scrollTop -= l.top - i.top;
    else if (i.bottom > l.bottom) list.scrollTop += i.bottom - l.bottom;
  }, [selected, sort]);

  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = ids.indexOf(selected);
    const next = Math.min(ids.length - 1, Math.max(0, at + step));
    onSelect(ids[next]!);
    listRef.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };

  return (
    <nav className="ui-card cw-list" aria-label={uiText('Curvas')}>
      <fieldset className="ui-segmented" aria-label={uiText('Ordenar curvas')}>
        <button type="button" aria-pressed={sort === 'timeLost'} onClick={() => onSort('timeLost')}>
          {uiText('Por perda')}
        </button>
        <button type="button" aria-pressed={sort === 'order'} onClick={() => onSort('order')}>
          {uiText('Na pista')}
        </button>
      </fieldset>
      <ul ref={listRef} onKeyDown={onKey}>
        <li>
          <button
            type="button"
            className="cw-item"
            aria-current={selected === WHOLE_LAP}
            onClick={() => onSelect(WHOLE_LAP)}
          >
            <span className="cw-item-name">{uiText('Volta inteira')}</span>
            <span className="num" data-tone={timeTone(totalDeltaMs)}>
              {formatDelta(totalDeltaMs)}
            </span>
          </button>
        </li>
        {rows.map((r) => (
          <li key={r.corner.id}>
            <button
              type="button"
              className="cw-item"
              aria-current={selected === r.corner.id}
              onClick={() => onSelect(r.corner.id)}
            >
              <span className="cw-item-name">{cornerLabel(r.corner)}</span>
              <span className="num" data-tone={timeTone(r.timeLostMs)}>
                {formatDelta(r.timeLostMs)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Phone: one corner at a time, previous / next, with a native picker in the middle. */
export function CornerStepper({
  rows,
  selected,
  onSelect,
}: Pick<Props, 'rows' | 'selected' | 'onSelect'>) {
  const ids = [WHOLE_LAP, ...rows.map((r) => r.corner.id)];
  const at = Math.max(0, ids.indexOf(selected));
  const go = (step: number) => onSelect(ids[(at + step + ids.length) % ids.length]!);
  return (
    <div className="cw-stepper">
      <button
        type="button"
        className="ui-icon-btn"
        aria-label={uiText('Curva anterior')}
        onClick={() => go(-1)}
      >
        <Icon name="back" size={20} />
      </button>
      <select
        className="ui-select"
        aria-label={uiText('Curva')}
        value={selected}
        onChange={(e) => onSelect(e.target.value)}
      >
        <option value={WHOLE_LAP}>{uiText('Volta inteira')}</option>
        {rows.map((r) => (
          <option key={r.corner.id} value={r.corner.id}>
            {`${cornerLabel(r.corner)} · ${formatDelta(r.timeLostMs)}`}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ui-icon-btn cw-next"
        aria-label={uiText('Próxima curva')}
        onClick={() => go(1)}
      >
        <Icon name="back" size={20} />
      </button>
    </div>
  );
}
