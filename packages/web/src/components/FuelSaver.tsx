/** Where to lift before braking to save fuel (spec 25), on the fuel view. */

import { type CornerMetrics, liftAndCoast } from '@gt7/shared';
import { useEffect, useState } from 'react';
import { formatFixed } from '../lib/format.ts';
import { fuelPlan } from '../lib/fuel.ts';
import { t as uiText } from '../lib/i18n.ts';
import { referenceMetrics } from '../lib/referenceMetrics.ts';
import { live } from '../live/liveStore.ts';

const POLL_MS = 1000;
const CHOICES = [0.1, 0.2, 0.3, 0.5];

interface Reading {
  trackId: string;
  car: number;
  perLap: number;
  lapMs: number;
  missingPerLap: number;
}

function read(): Reading | null {
  const f = live.frame;
  const lapMs = f?.lap.bestLapMs ?? f?.lap.lastLapMs;
  if (!f?.track?.id || !f.car.carCode || !f.fuel.perLapAvg || !lapMs) return null;
  return {
    trackId: f.track.id,
    car: f.car.carCode,
    perLap: f.fuel.perLapAvg,
    lapMs,
    missingPerLap: fuelPlan(f.fuel, f.lap, f.lapFraction).savePerLap ?? 0,
  };
}

export function FuelSaver() {
  const [now, setNow] = useState<Reading | null>(read);
  const [chosen, setChosen] = useState('');
  const [metrics, setMetrics] = useState<CornerMetrics[]>([]);

  useEffect(() => {
    const timer = setInterval(() => setNow(read()), POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const trackId = now?.trackId;
  const car = now?.car;
  useEffect(() => {
    setMetrics([]);
    if (!trackId || !car) return;
    let stale = false;
    referenceMetrics(trackId, car)
      .then((found) => {
        if (!stale) setMetrics(found);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [trackId, car]);

  if (!now || metrics.length === 0) return null;
  const target = chosen ? Number(chosen) : now.missingPerLap;
  const plan = liftAndCoast(metrics, now.perLap, now.lapMs, target);

  return (
    <section className="fuel-saver" aria-label={uiText('Poupar combustível')}>
      <label className="ui-field">
        <span className="ui-label">{uiText('Poupar combustível')}</span>
        <select className="ui-select" value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="">{uiText('O que falta para terminar')}</option>
          {CHOICES.map((n) => (
            <option key={n} value={n}>
              {uiText('{0} L por volta', formatFixed(n, 1))}
            </option>
          ))}
        </select>
      </label>
      {plan ? (
        <>
          <ul className="fuel-saver-zones num">
            {plan.zones.map((z) => (
              <li key={z.cornerId}>{uiText('{0}: tire o pé {1} m antes', z.cornerId, z.liftM)}</li>
            ))}
          </ul>
          <p className="dim num">
            {uiText(
              'Estimativa: poupa {0} L e custa {1} s por volta.',
              formatFixed(plan.savedL, 2),
              formatFixed(plan.costMs / 1000, 2),
            )}
            {!plan.enough && ` ${uiText('Não chega ao alvo só tirando o pé.')}`}
          </p>
        </>
      ) : (
        <p className="dim">
          {target > 0
            ? uiText('Não há freada rápida para aliviar nesta pista.')
            : uiText('O combustível chega: não é preciso poupar.')}
        </p>
      )}
    </section>
  );
}
