/** "Referências": the top laps kept for this track and how to record another one. */

import type { ApiTrackAnalysis } from '@gt7/shared';
import { Icon } from '../../../components/ui/Icon.tsx';
import { formatLapTime } from '../../../lib/format.ts';
import { t as uiText } from '../../../lib/i18n.ts';
import { routes } from '../../../lib/route.ts';
import { CarName } from '../CarName.tsx';
import { Card, Tag } from '../ui.tsx';

export function ReferencesPanel({ data }: { data: ApiTrackAnalysis }) {
  const pbByCar = new Map(data.records.cars.map((c) => [c.carCode, c.personalBestLapId]));
  const anyPb = [...data.records.cars].sort(
    (a, b) => (a.personalBestMs ?? 1e12) - (b.personalBestMs ?? 1e12),
  )[0]?.personalBestLapId;
  const record = (
    <a className="a-btn" href={routes.capture()}>
      <Icon name="capture" size={18} />
      {uiText('Gravar volta de replay')}
    </a>
  );

  return (
    <Card
      title={uiText('Referências do top mundial')}
      actions={data.references.length > 0 && record}
    >
      {data.references.length > 0 ? (
        <div className="a-table-wrap">
          <table className="a-table a-table-cards">
            <thead>
              <tr>
                <th>{uiText('Piloto')}</th>
                <th>{uiText('Carro')}</th>
                <th className="num-col">{uiText('Tempo')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.references.map((r) => {
                const mine = pbByCar.get(r.carCode) ?? anyPb ?? null;
                return (
                  <tr key={r.lapId}>
                    <td>
                      <Tag tone="ref">ref</Tag> {r.driverName ?? uiText('sem nome')}
                    </td>
                    <td data-label={uiText('Carro')}>
                      <CarName carCode={r.carCode} />
                    </td>
                    <td className="num num-col" data-label={uiText('Tempo')}>
                      {formatLapTime(r.timeMs)}
                    </td>
                    <td>
                      {mine && (
                        <a
                          className="a-btn a-btn-ghost a-btn-sm"
                          href={routes.compare({ lap: mine, ref: r.lapId })}
                        >
                          {uiText('Comparar com minha melhor')}
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ui-empty a-empty">
          <strong>{uiText('Nenhuma volta de referência guardada para esta pista')}</strong>
          <p>
            {uiText(
              'Assista ao replay de um piloto do ranking no Time Trial e o app grava a volta dele como alvo para você comparar.',
            )}
          </p>
          {record}
        </div>
      )}
    </Card>
  );
}
