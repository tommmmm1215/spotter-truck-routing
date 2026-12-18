import { Crosshair, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fmtCoord, fmtLocal, fmtNum, fmtOffset, fmtUtc } from '../../lib/format';
import { HAZARD_LABELS } from '../../lib/risk';
import type { Analysis, Hazard, Tier } from '../../types';
import type { CheckpointRef } from '../map/MapView';
import Segmented from '../ui/Segmented';
import TierBadge from '../ui/TierBadge';
import Sep from '../ui/Sep';

interface Props {
  analysis: Analysis | null;
  onLocate: (ref: CheckpointRef) => void;
}

type RouteFilter = 'all' | string;

/** Every checkpoint of the current analysis, filterable. Data comes only from the API response. */
export default function CheckpointsTable({ analysis, onLocate }: Props) {
  const [routeFilter, setRouteFilter] = useState<RouteFilter>('all');
  const [minTier, setMinTier] = useState<Tier>(0);
  const [hazard, setHazard] = useState<Hazard | 'all'>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    if (!analysis) return [];
    const q = query.trim();
    return analysis.routes.flatMap((route) =>
      route.checkpoints
        .filter((cp) => routeFilter === 'all' || route.id === routeFilter)
        .filter((cp) => (cp.risk?.final_risk_tier ?? -1) >= minTier || (minTier === 0 && !cp.risk))
        .filter((cp) => hazard === 'all' || cp.risk?.dominant_hazard === hazard)
        .filter((cp) => !q || `${cp.milepost}`.startsWith(q) || route.name.toLowerCase().includes(q.toLowerCase()))
        .map((cp) => ({ route, cp })),
    );
  }, [analysis, routeFilter, minTier, hazard, query]);

  if (!analysis) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-ink-2">
        Analyze a trip in Corridor Dispatch to list its weather checkpoints here.
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col p-5">
      <div className="panel flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <h2 className="mr-auto pt-0.5 text-[15px] font-black uppercase tracking-[0.05em]">Weather Checkpoints</h2>
          <Segmented
            ariaLabel="Route"
            size="sm"
            value={routeFilter}
            onChange={setRouteFilter}
            options={[{ value: 'all', label: 'All routes' }, ...analysis.routes.map((r) => ({ value: r.id, label: `Route #${r.rank}` }))]}
          />
          <select className="field !w-auto !py-1.5 text-xs" value={minTier} onChange={(e) => setMinTier(Number(e.target.value) as Tier)} aria-label="Minimum risk tier">
            <option value={0}>Any tier</option>
            <option value={1}>Moderate +</option>
            <option value={2}>High +</option>
            <option value={3}>Severe +</option>
            <option value={4}>No Travel</option>
          </select>
          <select className="field !w-auto !py-1.5 text-xs" value={hazard} onChange={(e) => setHazard(e.target.value as Hazard | 'all')} aria-label="Dominant hazard">
            <option value="all">Any hazard</option>
            {(['wind', 'rain', 'snow', 'none'] as const).map((h) => (
              <option key={h} value={h}>
                {HAZARD_LABELS[h]}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="field !w-44 !py-1.5 pl-8 text-xs" placeholder="Milepost or road" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <span className="num text-xs text-ink-3">{rows.length} rows</span>
        </div>

        <div className="scroll-thin min-h-0 flex-1 overflow-auto">
          <table className="num w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-panel shadow-[0_1px_0_var(--panel-border)]">
              <tr className="text-ink-2">
                {['Route', 'Milepost', 'Coordinates', 'ETA', 'Wind (gust)', 'Rain', 'Snow', 'Base → Final', 'Hazard', 'Load rule', 'Data', ''].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 pb-2 pt-2.5 text-[10.5px] font-black uppercase tracking-[0.06em] text-ink-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ route, cp }) => (
                <tr key={`${route.id}-${cp.index}`} className="border-t border-line hover:bg-hover">
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="flex h-5 w-5 items-center justify-center rounded-[3px] pt-0.5 text-[11px] font-black text-white" style={{ background: `var(--route-${route.rank})` }}>{route.rank}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2 font-semibold">{cp.milepost.toFixed(1)}</td>
                  <td className="px-3 py-2 text-ink-2">{fmtCoord(cp.lat, cp.lon)}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <div>{fmtOffset(Math.round(cp.elapsed_seconds / 360) / 10)}<Sep />{fmtLocal(cp.eta_utc)}</div>
                    <div className="text-[11px] text-ink-3">{fmtUtc(cp.eta_utc)}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {fmtNum(cp.weather.wind_mph, 0, 'mph')} <span className="text-ink-3">({fmtNum(cp.weather.gust_mph, 0)})</span>
                  </td>
                  <td className="px-3 py-2">{fmtNum(cp.weather.rain_inhr, 2)}</td>
                  <td className="px-3 py-2">{fmtNum(cp.weather.snow_inhr, 2)}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1">
                      <TierBadge tier={cp.risk?.base_risk_tier} size="xs" />
                      {cp.risk && cp.risk.base_risk_tier !== cp.risk.final_risk_tier && (
                        <>
                          <span className="text-ink-3">→</span>
                          <TierBadge tier={cp.risk.final_risk_tier} size="xs" />
                        </>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2">{cp.risk ? HAZARD_LABELS[cp.risk.dominant_hazard] : '—'}</td>
                  <td className="max-w-[220px] px-3 py-2 text-ink-2">{cp.risk?.load_rule_triggered ?? '—'}</td>
                  <td className="px-3 py-2 text-ink-3">{cp.weather_status}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => onLocate({ routeId: route.id, index: cp.index })}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-2 transition hover:border-ink hover:text-ink"
                      aria-label={`Locate route #${route.rank} milepost ${cp.milepost.toFixed(1)} on the map`}
                      title="Locate on map"
                    >
                      <Crosshair size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <div className="p-8 text-center text-sm text-ink-2">No checkpoints match these filters.</div>}
        </div>
      </div>
    </div>
  );
}
