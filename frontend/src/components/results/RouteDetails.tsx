import { Award, CloudRain, Snowflake, Weight, Wind } from 'lucide-react';
import { fmtDuration, fmtLocal, fmtMiles, fmtNum, fmtUtc } from '../../lib/format';
import { TIER_LABELS, tierLabel, tierOf } from '../../lib/risk';
import type { Rules, RouteResult, Scale, Tier } from '../../types';

const TIER_FIELDS = ['low_miles', 'moderate_miles', 'high_miles', 'severe_miles', 'no_travel_miles'] as const;

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="min-w-0" title={title}>
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className="num truncate text-[13px] font-bold">{value}</div>
    </div>
  );
}

/** Worst reading of one condition met anywhere on the route at the truck's ETA, with its tier. */
function Peak({ icon: Icon, label, value, digits, scale, extra }: { icon: typeof Wind; label: string; value: number | null; digits: number; scale: Scale; extra?: string }) {
  const tier = value == null ? null : tierOf(scale, value);
  return (
    <div className="min-w-0 rounded-xl bg-input px-2.5 py-2" title={`Highest ${label.toLowerCase()} at ETA on this route${extra ? ` (${extra})` : ''}`}>
      <div className="flex items-center gap-1 text-[11px] text-ink-3">
        <Icon size={12} /> {label}
      </div>
      <div className="num truncate text-[13px] font-bold">
        {fmtNum(value, digits)} <span className="text-[10.5px] font-medium text-ink-3">{scale.unit}</span>
      </div>
      <div className="num flex items-center gap-1 truncate text-[10.5px] text-ink-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: tier == null ? 'var(--tier-na)' : `var(--tier-${tier})` }} />
        {tierLabel(tier)}
      </div>
    </div>
  );
}

/** Everything about the selected route that the compact row leaves out. */
export default function RouteDetails({ route, rules }: { route: RouteResult; rules: Rules }) {
  const m = route.metrics;

  return (
    <div className="space-y-3">
      {route.recommendation_reason && (
        <div className="rounded-xl border border-line px-3 py-2 text-xs leading-snug">
          <div className={`mb-0.5 flex items-center gap-1 font-bold ${route.recommended ? 'text-coral-text' : 'text-ink-2'}`}>
            {route.recommended ? (
              <>
                <Award size={12} /> Recommended
              </>
            ) : (
              `Why it ranks #${route.rank}`
            )}
          </div>
          <p className="text-ink-2">{route.recommendation_reason}</p>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Distance" value={fmtMiles(route.distance_miles)} />
        <Stat label="Drive time" value={fmtDuration(route.duration_seconds)} />
        <Stat label="Arrives" value={fmtLocal(route.arrival_utc).replace(/^\w+, /, '')} title={fmtUtc(route.arrival_utc)} />
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {TIER_FIELDS.map((field, tier) =>
          m[field] > 0 ? (
            <span key={field} className="num inline-flex items-center gap-1.5 text-[11px] text-ink-2">
              <span className="h-2 w-2 rounded-full" style={{ background: `var(--tier-${tier as Tier})` }} />
              {TIER_LABELS[tier]} {fmtMiles(m[field])}
            </span>
          ) : null,
        )}
        {m.unavailable_miles > 0 && (
          <span className="num inline-flex items-center gap-1.5 text-[11px] text-ink-2">
            <span className="h-2 w-2 rounded-full bg-tier-na" /> No data {fmtMiles(m.unavailable_miles)}
          </span>
        )}
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between text-[11px]">
          <span className="font-semibold text-ink-2">Peak conditions at ETA</span>
          {m.avg_risk_score != null && <span className="num text-ink-3">avg risk {m.avg_risk_score.toFixed(2)} / 4</span>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Peak icon={Wind} label="Wind" value={m.peak_wind_mph} digits={0} scale={rules.wind} extra={m.peak_gust_mph != null ? `peak gust ${fmtNum(m.peak_gust_mph, 0, 'mph')}` : undefined} />
          <Peak icon={CloudRain} label="Rain" value={m.peak_rain_inhr} digits={2} scale={rules.rain} />
          <Peak icon={Snowflake} label="Snow" value={m.peak_snow_inhr} digits={2} scale={rules.snow} />
        </div>
      </div>

      {m.load_rule_checkpoints > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-coral-text">
          <Weight size={12} /> Load rule raised risk at {m.load_rule_checkpoints} checkpoint{m.load_rule_checkpoints > 1 ? 's' : ''}
        </div>
      )}

      {route.highway_segments.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {route.highway_segments.map((h) => (
            <span key={h.name} className="num rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2">
              {h.name} <span className="text-ink-3">· {fmtMiles(h.miles)}</span>
            </span>
          ))}
        </div>
      )}
      {route.source === 'lateral_waypoint' && <div className="text-[11px] text-ink-3">Detour generated via a lateral waypoint.</div>}
    </div>
  );
}
