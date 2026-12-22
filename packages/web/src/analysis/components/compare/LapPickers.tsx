/** "Trocar voltas": the lap, reference and overlay selectors, opened on demand. */

import type { COMPARISON_REFERENCE_KINDS, Lap } from '@gt7/shared';
import { Icon } from '../../../components/ui/Icon.tsx';
import { Modal } from '../../../components/ui/Modal.tsx';
import { formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { formatDateTime, REFERENCE_KIND_LABELS } from '../../lib/labels.ts';

type RefKind = (typeof COMPARISON_REFERENCE_KINDS)[number];
const REF_KINDS: RefKind[] = ['auto', 'bestReference', 'personalBest', 'sessionBest'];

export function lapOptionLabel(l: Lap): string {
  const who = l.isReference
    ? `ref ${l.referenceMeta?.driverName ?? ''}`.trim()
    : `volta ${l.number} · ${formatDateTime(l.startedAt)}`;
  return `${formatLapTime(l.timeMs)} · ${who}${l.valid ? '' : uiText(' (inválida)')}`;
}

export function lapTitle(l: Lap): string {
  if (l.isReference) {
    return `${l.referenceMeta?.driverName ?? uiText('Referência')}${l.flags.includes('replay') ? ' (replay)' : ''}`;
  }
  return uiText('Volta {0}', l.number);
}

interface Props {
  open: boolean;
  onClose: () => void;
  lap: Lap;
  refLap: Lap;
  refParam: string;
  otherLaps: Lap[];
  extra: string[];
  extraLaps: Lap[];
  maxExtra: number;
  colors: { subject: string; reference: string; extra: readonly string[] };
  demo: boolean;
  onRef: (ref: string) => void;
  onAddExtra: (id: string) => void;
  onRemoveExtra: (id: string) => void;
}

export function LapPickers({
  open,
  onClose,
  lap,
  refLap,
  refParam,
  otherLaps,
  extra,
  extraLaps,
  maxExtra,
  colors,
  demo,
  onRef,
  onAddExtra,
  onRemoveExtra,
}: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={uiText('Trocar voltas')}
      subtitle={uiText(
        'A volta analisada fica fixa. Escolha contra qual referência medir e, se quiser, sobreponha até duas outras voltas nos gráficos.',
      )}
      footer={
        <>
          <a
            className="ui-btn"
            data-variant="secondary"
            href={routes.compare({ track: lap.trackId ?? undefined })}
          >
            {uiText('Escolher outra volta analisada')}
          </a>
          <button type="button" className="ui-btn" data-variant="secondary" onClick={onClose}>
            {uiText('Fechar')}
          </button>
        </>
      }
    >
      <div className="cmp-pickers">
        <div className="ui-field">
          <span className="ui-label">{uiText('Volta analisada')}</span>
          <div className="cmp-lapbox">
            <i className="cmp-swatch" style={{ background: colors.subject }} />
            <span className="cmp-lapbox-text">
              <strong>{lapTitle(lap)}</strong>
              <span className="cmp-lapbox-time">{formatLapTime(lap.timeMs)}</span>
              {!lap.valid && (
                <span className="ui-badge" data-tone="loss">
                  {uiText('inválida')}
                </span>
              )}
            </span>
            <a
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              href={routes.session(lap.sessionId)}
            >
              {uiText('Ver sessão')}
            </a>
          </div>
        </div>
        <label className="ui-field">
          <span className="ui-label">{uiText('Referência')}</span>
          <select className="ui-select" value={refParam} onChange={(e) => onRef(e.target.value)}>
            {REF_KINDS.map((k) => (
              <option key={k} value={k}>
                {REFERENCE_KIND_LABELS[k]}
              </option>
            ))}
            {!REF_KINDS.includes(refParam as RefKind) &&
              !otherLaps.some((l) => l.id === refParam) && (
                <option value={refParam}>{lapOptionLabel(refLap)}</option>
              )}
            {otherLaps.length > 0 && (
              <optgroup label={uiText('Outra volta desta pista')}>
                {otherLaps.map((l) => (
                  <option key={l.id} value={l.id}>
                    {lapOptionLabel(l)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <span className="ui-help">
            <i className="cmp-swatch" style={{ background: colors.reference }} /> {lapTitle(refLap)}{' '}
            · {formatLapTime(refLap.timeMs)}
          </span>
        </label>
        {!demo && extra.length < maxExtra && otherLaps.length > 0 && (
          <label className="ui-field">
            <span className="ui-label">{uiText('Sobrepor outra volta')}</span>
            <select
              className="ui-select"
              value=""
              onChange={(e) => e.target.value && onAddExtra(e.target.value)}
            >
              <option value="">{uiText('Escolher…')}</option>
              {otherLaps
                .filter((l) => l.id !== refLap.id && !extra.includes(l.id))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {lapOptionLabel(l)}
                  </option>
                ))}
            </select>
            <span className="ui-help">
              {`${uiText('Aparece tracejada nos gráficos (até')} `}
              {maxExtra}).
            </span>
          </label>
        )}
        {extraLaps.length > 0 && (
          <div className="cmp-extras">
            {extraLaps.map((l, k) => (
              <span key={l.id} className="cmp-chip">
                <i
                  className="cmp-swatch"
                  style={{ backgroundColor: colors.extra[k] }}
                  data-dash="1"
                />
                {lapTitle(l)} · {formatLapTime(l.timeMs)}
                <button
                  type="button"
                  aria-label={uiText('Remover {0} do gráfico', lapTitle(l))}
                  onClick={() => onRemoveExtra(l.id)}
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
