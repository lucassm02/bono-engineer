/** "Curvas e tarefas": map, corner names and brake markers, sectors and engineer tasks. */

import type { ApiTrackAnalysis, MapCorner, Track } from '@gt7/shared';
import { useEffect, useState } from 'react';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { addNotice } from '../../../state/uiStore.ts';
import { api } from '../../api.ts';
import { CORNER_KIND_LABELS } from '../../lib/labels.ts';
import { CompareMap } from '../CompareMap.tsx';
import { TasksTab } from '../TasksTab.tsx';
import { Card, ConfirmButton, Empty } from '../ui.tsx';

function CornerRow({
  trackId,
  corner,
  focused,
  onSaved,
}: {
  trackId: string;
  corner: MapCorner;
  focused: boolean;
  onSaved: () => void;
}) {
  const [name, setName] = useState(corner.name ?? '');
  const [note, setNote] = useState(corner.brakeMarkerNote ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setName(corner.name ?? '');
    setNote(corner.brakeMarkerNote ?? '');
  }, [corner.name, corner.brakeMarkerNote]);
  const dirty = name !== (corner.name ?? '') || note !== (corner.brakeMarkerNote ?? '');
  const save = async () => {
    if (!dirty) return;
    setBusy(true);
    try {
      await api.patchCorner(trackId, corner.id, {
        name: name.trim() || null,
        brakeMarkerNote: note.trim() || null,
      });
      onSaved();
    } catch (e) {
      addNotice('error', (e as Error).message, 6000);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="trk-corner" data-focus={focused ? '1' : '0'} id={`corner-${corner.id}`}>
      <div className="trk-corner-info">
        <strong>{corner.id}</strong>
        <span className="dim a-small">
          {corner.direction === 'left' ? uiText('↰ esq.') : uiText('↱ dir.')}
          {corner.kind ? ` · ${CORNER_KIND_LABELS[corner.kind]}` : ''}
        </span>
        <span className="num a-small dim">
          {Math.round(corner.entryM)}–{Math.round(corner.exitM)} m
        </span>
      </div>
      <input
        className="a-input trk-corner-name"
        value={name}
        placeholder={uiText('Nome (ex.: Eau Rouge)')}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        aria-label={uiText('Nome da curva {0}', corner.id)}
      />
      <input
        className="a-input trk-corner-note"
        value={note}
        placeholder={uiText('Marco de frenagem (ex.: placa de 100 m)')}
        maxLength={200}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        aria-label={uiText('Marco de frenagem da curva {0}', corner.id)}
      />
      <div className="trk-corner-actions">
        <button type="button" className="a-btn a-btn-sm" disabled={!dirty || busy} onClick={save}>
          {uiText('Salvar')}
        </button>
      </div>
    </li>
  );
}

function SectorCount({ track, onSaved }: { track: Track; onSaved: () => void }) {
  const [sectors, setSectors] = useState('');
  useEffect(() => {
    setSectors(String(track.sectorGates.length || 3));
  }, [track]);
  return (
    <form
      className="a-inline-form a-mt"
      onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(sectors);
        if (!Number.isInteger(n) || n < 1 || n > 20) {
          addNotice('warn', uiText('Use de 1 a 20 setores.'));
          return;
        }
        try {
          await api.setSectorCount(track.id, n);
          addNotice('info', uiText('{0} setores de mesmo comprimento.', n));
          onSaved();
        } catch (x) {
          addNotice('error', (x as Error).message, 6000);
        }
      }}
    >
      <label>
        {uiText('Setores (iguais)')}
        <input
          className="a-input a-input-num"
          type="number"
          min={1}
          max={20}
          value={sectors}
          onChange={(e) => setSectors(e.target.value)}
        />
      </label>
      <button type="submit" className="a-btn a-btn-ghost">
        {uiText('Aplicar')}
      </button>
      <span className="dim a-small">
        {uiText('Tempos de setor de voltas antigas não são recalculados.')}
      </span>
    </form>
  );
}

export function CornersPanel({
  trackId,
  track,
  data,
  corners,
  onChanged,
}: {
  trackId: string;
  track: Track;
  data: ApiTrackAnalysis | null;
  corners: MapCorner[];
  onChanged: () => void;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const rows: MapCorner[] = corners.length
    ? corners
    : track.corners.map((c) => ({ ...c, apexX: 0, apexZ: 0 }));
  const onCorner = (cid: string) => {
    setFocus(cid);
    document
      .getElementById(`corner-${cid}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <>
      <div className="a-track-grid">
        <div className="a-map-box a-map-track">
          {data ? (
            <CompareMap
              outline={{ x: data.polyline.x, z: data.polyline.z }}
              distanceM={[]}
              lines={[]}
              corners={corners}
              brakeMarkers={[]}
              range={null}
              focusCorner={focus}
              bus={null}
              onCorner={onCorner}
            />
          ) : (
            <Empty action={{ label: uiText('Abrir a tela ao vivo'), href: routes.live() }}>
              {uiText('A pista ainda não tem linha de referência (complete uma volta limpa).')}
            </Empty>
          )}
        </div>
        <Card
          title={uiText('Curvas')}
          actions={
            <ConfirmButton
              className="a-btn a-btn-ghost a-btn-sm"
              label={uiText('Redetectar curvas')}
              question={uiText('Detectar as curvas de novo? (nomes próximos são mantidos)')}
              confirmLabel={uiText('Redetectar')}
              onConfirm={async () => {
                try {
                  const r = await api.redetectCorners(trackId);
                  addNotice(
                    'info',
                    r.detected
                      ? uiText('{0} curvas detectadas.', r.corners.length)
                      : uiText('Nada mudou.'),
                  );
                  onChanged();
                } catch (e) {
                  addNotice('error', (e as Error).message, 6000);
                }
              }}
            />
          }
        >
          {rows.length === 0 ? (
            <p className="dim">{uiText('Nenhuma curva detectada ainda.')}</p>
          ) : (
            <ul className="trk-corners">
              {rows.map((c) => (
                <CornerRow
                  key={c.id}
                  trackId={trackId}
                  corner={c}
                  focused={focus === c.id}
                  onSaved={onChanged}
                />
              ))}
            </ul>
          )}
          <SectorCount track={track} onSaved={onChanged} />
        </Card>
      </div>
      <div id="trk-tasks">
        <TasksTab trackId={trackId} cars={data?.records.cars ?? []} />
      </div>
    </>
  );
}
