/**
 * Table of laps of one session with the selection / compare bar, the stint headers, the per-lap
 * actions and the inline "reference with details" form.
 */

import { type Lap, type Stint, stintOfLaps } from '@gt7/shared';
import { Fragment, type ReactNode, useMemo, useState } from 'react';
import { humanizeError } from '../../../lib/copy.ts';
import { formatLapTime, formatSectorTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { addNotice } from '../../../state/uiStore.ts';
import { api, urls } from '../../api.ts';
import { plural } from '../../lib/history.ts';
import { INFO_FLAGS, LAP_FLAG_LABELS } from '../../lib/labels.ts';
import { formatLapTimeInput, parseLapTime } from '../../lib/lapTime.ts';
import { LapQuickActions } from '../LapActions.tsx';
import { RankingTimeInput } from '../RankingTimeInput.tsx';
import { Empty, Tag } from '../ui.tsx';

const MAX_SELECTED = 3;

/** Best valid sector times of the session (purple), index-aligned. */
function bestSectors(laps: Lap[]): (number | null)[] {
  const n = Math.max(0, ...laps.map((l) => l.sectorTimesMs.length));
  const out: (number | null)[] = [];
  for (let k = 0; k < n; k++) {
    let best: number | null = null;
    for (const l of laps) {
      const v = l.sectorTimesMs[k];
      if (l.valid && typeof v === 'number' && (best === null || v < best)) best = v;
    }
    out.push(best);
  }
  return out;
}

function ReferenceForm({
  lap,
  onDone,
  onCancel,
}: {
  lap: Lap;
  onDone: (l: Lap) => void;
  onCancel: () => void;
}) {
  const [driver, setDriver] = useState(lap.referenceMeta?.driverName ?? uiText('Você'));
  const [time, setTime] = useState(formatLapTimeInput(lap.referenceMeta?.rankingTimeMs ?? null));
  const [notes, setNotes] = useState(lap.referenceMeta?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rankingMs = time.trim() ? parseLapTime(time) : null;
  return (
    <form
      className="a-inline-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (time.trim() && rankingMs === null) {
          setErr(uiText('Tempo inválido. Use o formato 1:30.960.'));
          return;
        }
        setBusy(true);
        try {
          const saved = await api.setReference(lap.id, {
            driverName: driver.trim() || uiText('Você'),
            ...(rankingMs ? { rankingTimeMs: rankingMs } : {}),
            notes: notes.trim() || null,
          });
          onDone(saved);
        } catch (x) {
          setErr(humanizeError(x).text);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        {uiText('Piloto')}
        <input
          className="a-input"
          value={driver}
          maxLength={80}
          onChange={(e) => setDriver(e.target.value)}
        />
      </label>
      <label htmlFor={`ranking-time-${lap.id}`}>
        {uiText('Tempo do ranking (opcional)')}
        <RankingTimeInput
          id={`ranking-time-${lap.id}`}
          className="a-input"
          value={time}
          onValueChange={setTime}
          aria-invalid={time.trim() !== '' && rankingMs === null}
        />
      </label>
      <label className="a-grow">
        {uiText('Notas')}
        <input
          className="a-input"
          value={notes}
          maxLength={500}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <div className="a-actions">
        <button type="submit" className="a-btn" disabled={busy}>
          {uiText('Salvar referência')}
        </button>
        <button type="button" className="a-btn a-btn-ghost" onClick={onCancel}>
          {uiText('Cancelar')}
        </button>
      </div>
      {err && <p className="a-form-error">{err}</p>}
    </form>
  );
}

/** Header of a stint inside the table of laps: its laps, its best lap and how long the box took. */
function StintRow({ stint, colSpan }: { stint: Stint; colSpan: number }) {
  const parts = [
    plural(stint.lapCount, uiText('volta'), uiText('voltas')),
    stint.bestLapMs !== null ? `${uiText('melhor')} ${formatLapTime(stint.bestLapMs)}` : null,
    stint.avgLapMs !== null ? `${uiText('ritmo médio')} ${formatLapTime(stint.avgLapMs)}` : null,
    stint.pitMs !== null ? uiText('{0} s no box antes', Math.round(stint.pitMs / 1000)) : null,
  ].filter((x): x is string => x !== null);
  return (
    <tr className="a-stint-row">
      <td colSpan={colSpan}>
        <div className="a-stint-head">
          <strong>{uiText('Stint {0}', stint.number)}</strong>
          <span>{parts.join(' · ')}</span>
        </div>
      </td>
    </tr>
  );
}

export function LapTable({
  sessionId,
  laps,
  stints,
  bestLap,
  pbLapId,
  hasTopReference,
  onLapChanged,
  onLapDeleted,
}: {
  sessionId: string;
  laps: Lap[];
  stints: Stint[];
  /** Best valid lap of the session (null when there is none). */
  bestLap: Lap | null;
  pbLapId: string | null;
  hasTopReference: boolean;
  onLapChanged: (lap: Lap) => void;
  onLapDeleted: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const stintOf = useMemo(() => stintOfLaps(stints), [stints]);
  const best = useMemo(() => bestSectors(laps), [laps]);
  const sectorCount = Math.max(0, ...laps.map((l) => l.sectorTimesMs.length));

  const toggle = (lapId: string) =>
    setSelected((s) =>
      s.includes(lapId)
        ? s.filter((x) => x !== lapId)
        : s.length >= MAX_SELECTED
          ? s
          : [...s, lapId],
    );

  const compareHref =
    selected.length === 0
      ? null
      : routes.compare({
          lap: selected[0]!,
          ref: selected[1] ?? 'auto',
          extra: selected.slice(2),
        });

  return (
    <section className="sess-laps">
      <div className="a-selbar" data-active={selected.length > 0 ? '1' : '0'}>
        <span>
          {selected.length === 0
            ? uiText('Marque de 1 a 3 voltas para comparar (a 1ª é a sua, a 2ª a referência).')
            : uiText(
                '{0} volta(s) marcada(s){1}',
                selected.length,
                selected.length === 1 ? uiText(' — referência automática') : '',
              )}
        </span>
        {compareHref && (
          <a className="a-btn" href={compareHref}>
            {uiText('Comparar')}
          </a>
        )}
        {selected.length > 0 && (
          <button type="button" className="a-btn a-btn-ghost" onClick={() => setSelected([])}>
            {uiText('Limpar')}
          </button>
        )}
      </div>

      {laps.length === 0 ? (
        <Empty action={{ label: uiText('Abrir a tela ao vivo'), href: routes.live() }}>
          {uiText('Esta sessão ainda não tem voltas completas.')}
        </Empty>
      ) : (
        <div className="a-table-wrap">
          <table className="a-table a-laps a-table-cards">
            <thead>
              <tr>
                <th aria-label={uiText('Selecionar')} />
                <th className="num-col">{uiText('Volta')}</th>
                <th className="num-col">{uiText('Tempo')}</th>
                {Array.from({ length: sectorCount }, (_, k) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: sector columns
                  <th key={k} className="num-col">
                    S{k + 1}
                  </th>
                ))}
                <th>{uiText('Situação')}</th>
                <th>{uiText('Ações')}</th>
              </tr>
            </thead>
            <tbody>
              {laps.map((l, idx) => {
                const stint =
                  stints.length > 1 ? stints.find((s) => s.number === stintOf.get(l.id)) : null;
                const prevStint = idx > 0 ? stintOf.get(laps[idx - 1]!.id) : undefined;
                const stintHead = stint && stint.number !== prevStint ? stint : null;
                const sel = selected.indexOf(l.id);
                const isBest = bestLap?.id === l.id;
                const badFlags = l.flags.filter((f) => !INFO_FLAGS.has(f));
                const infoFlags = l.flags.filter((f) => INFO_FLAGS.has(f));
                return (
                  <Fragment key={l.id}>
                    {stintHead && <StintRow stint={stintHead} colSpan={5 + sectorCount} />}
                    <FragmentRows
                      editing={editing === l.id}
                      colSpan={5 + sectorCount}
                      form={
                        <ReferenceForm
                          lap={l}
                          onCancel={() => setEditing(null)}
                          onDone={(saved) => {
                            onLapChanged(saved);
                            setEditing(null);
                            addNotice('info', uiText('Volta marcada como referência.'));
                          }}
                        />
                      }
                    >
                      <tr
                        data-selected={sel >= 0 ? '1' : '0'}
                        data-invalid={l.valid ? '0' : '1'}
                        data-best={isBest ? '1' : '0'}
                      >
                        <td>
                          <label className="a-check">
                            <input
                              type="checkbox"
                              checked={sel >= 0}
                              disabled={sel < 0 && selected.length >= MAX_SELECTED}
                              onChange={() => toggle(l.id)}
                              aria-label={uiText('Selecionar volta {0}', l.number)}
                            />
                            {sel >= 0 && <span className="a-check-n">{sel + 1}</span>}
                          </label>
                        </td>
                        <td className="num num-col a-lap-n" data-label="Volta">
                          {l.number}
                        </td>
                        <td className="num num-col">
                          <span data-best={isBest ? '1' : '0'} className="a-laptime">
                            {formatLapTime(l.timeMs)}
                          </span>
                        </td>
                        {Array.from({ length: sectorCount }, (_, k) => {
                          const v = l.sectorTimesMs[k] ?? null;
                          const purple = l.valid && v !== null && v === best[k];
                          const sectorKey = `S${k + 1}`;
                          return (
                            <td
                              key={sectorKey}
                              className="num num-col"
                              data-label={`S${k + 1}`}
                              data-sector={purple ? 'best' : ''}
                            >
                              {formatSectorTime(v)}
                            </td>
                          );
                        })}
                        <td className="a-lap-status">
                          <div className="a-laptags">
                            {l.valid ? (
                              <Tag tone="sb">{uiText('válida')}</Tag>
                            ) : (
                              <Tag
                                tone="bad"
                                title={badFlags.map((f) => LAP_FLAG_LABELS[f]).join(', ')}
                              >
                                {uiText('inválida')}
                              </Tag>
                            )}
                            {isBest && <Tag tone="pb">{uiText('melhor da sessão')}</Tag>}
                            {l.flags.includes('outLap') && (
                              <Tag
                                tone="warn"
                                title={uiText(
                                  'Saiu dos boxes ou do grid: volta lenta, não conta como volta lançada',
                                )}
                              >
                                {uiText('volta de saída')}
                              </Tag>
                            )}
                            {l.flags.includes('inLap') && (
                              <Tag
                                tone="warn"
                                title={uiText('Terminou nos boxes ou no fim da sessão')}
                              >
                                {uiText('volta de entrada')}
                              </Tag>
                            )}
                            {badFlags
                              .filter((f) => f !== 'outLap' && f !== 'inLap')
                              .map((f) => (
                                <span key={f} className="a-flag">
                                  {LAP_FLAG_LABELS[f]}
                                </span>
                              ))}
                            {infoFlags.map((f) => (
                              <span key={f} className="a-flag a-flag-info">
                                {LAP_FLAG_LABELS[f]}
                              </span>
                            ))}
                            {l.isReference && (
                              <Tag tone="ref" title={l.referenceMeta?.notes ?? undefined}>
                                {`${uiText('referência ·')} `}
                                {l.referenceMeta?.driverName ?? uiText('referência')}
                                {l.referenceMeta?.rankingTimeMs
                                  ? ` (${formatLapTime(l.referenceMeta.rankingTimeMs)})`
                                  : ''}
                              </Tag>
                            )}
                          </div>
                        </td>
                        <td className="a-lap-actions">
                          <LapQuickActions
                            lap={l}
                            pbLapId={pbLapId}
                            hasTopReference={hasTopReference}
                            onChanged={onLapChanged}
                            onDeleted={() => {
                              setSelected((x) => x.filter((y) => y !== l.id));
                              onLapDeleted();
                            }}
                            extra={
                              <>
                                {!l.isReference && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="a-menu-item"
                                    onClick={() => setEditing(l.id)}
                                  >
                                    {uiText('Referência com detalhes…')}
                                  </button>
                                )}
                                <a
                                  role="menuitem"
                                  href={routes.coach({ session: sessionId, lap: l.id })}
                                >
                                  {uiText('Debrief desta volta')}
                                </a>
                                <a role="menuitem" href={urls.lapCsv(l.id)} download>
                                  {uiText('Baixar CSV')}
                                </a>
                                <a role="menuitem" href={urls.lapTrace(l.id)} download>
                                  {uiText('Baixar trace (JSON)')}
                                </a>
                              </>
                            }
                          />
                        </td>
                      </tr>
                    </FragmentRows>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="a-section-note">
        {uiText(
          'Roxo = melhor setor da sessão (voltas válidas). Voltas de replay e com tempo divergente só são marcadas, não invalidadas.',
        )}
      </p>
    </section>
  );
}

function FragmentRows({
  children,
  editing,
  form,
  colSpan,
}: {
  children: ReactNode;
  editing: boolean;
  form: ReactNode;
  colSpan: number;
}) {
  return (
    <>
      {children}
      {editing && (
        <tr className="a-form-row">
          <td colSpan={colSpan}>{form}</td>
        </tr>
      )}
    </>
  );
}
