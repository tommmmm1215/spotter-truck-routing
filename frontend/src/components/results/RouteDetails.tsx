import { CloudRain, Snowflake, Weight, Wind } from 'lucide-react';
import { fmtDuration, fmtLocal, fmtMiles, fmtNum, fmtUtc } from '../../lib/format';
import { TIER_LABELS, tierLabel, tierOf } from '../../lib/risk';
import type { Rules, RouteResult, Scale, Tier } from '../../types';
import Shield from '../ui/Shield';
import { TierGlyph } from '../ui/TierBadge';

const TIER_FIELDS = ['low_miles', 'moderate_miles', 'high_miles', 'severe_miles', 'no_travel_miles'] as const;

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="min-w-0" title={title}>
      <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-ink-3">{label}</div>
      <div className="num truncate text-[13px] font-extrabold">{value}</div>
    </div>
  );
}

/** Worst reading of one condition met anywhere on the route at the truck's ETA, with its tier. */
function Peak({ icon: Icon, label, value, digits, scale, extra }: { icon: typeof Wind; label: string; value: number | null; digits: number; scale: Scale; extra?: string }) {
  const tier = value == null ? null : tierOf(scale, value);
  return (
    <div className="min-w-0 rounded-md border border-line bg-input px-2.5 py-2" style={{ borderLeftWidth: 3, borderLeftColor: `var(--tier-${tier ?? 'na'})` }} title={`Highest ${label.toLowerCase()} at ETA on this route${extra ? ` (${extra})` : ''}`}>
      <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-ink-3">
        <Icon size={12} /> {label}
      </div>
      <div className="num truncate text-[14px] font-extrabold">
        {fmtNum(value, digits)} <span className="text-[10.5px] font-medium text-ink-3">{scale.unit}</span>
      </div>
      <div className="num flex items-center gap-1 truncate text-[10.5px] text-ink-2">
        <TierGlyph tier={tier} size={8} />
        {tierLabel(tier)}
      </div>
    </div>
  );
}

/** Everything about the selected route that the compact row leaves out. */
export default function RouteDetails({ route, rules }: { route: RouteResult; rules: Rules }) {
  const m = route.metrics;

  return (
    <div className="space-y-2">
      {route.recommendation_reason && (
        route.recommended ? (
          <div className="sign-rec text-xs leading-snug">
            <div className="mb-1 text-[10px] font-black uppercase tracking-[0.06em] text-white/90">Recommended</div>
            <p className="text-white/85">{route.recommendation_reason}</p>
          </div>
        ) : (
          <div className="rounded-md border-[1.5px] border-line px-3 pb-2 pt-2 text-xs leading-snug">
            <div className="mb-0.5 text-[10px] font-black uppercase tracking-[0.06em] text-ink-3">Why it ranks #{route.rank}</div>
            <p className="text-ink-2">{route.recommendation_reason}</p>
          </div>
        )
      )}

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Distance" value={fmtMiles(route.distance_miles)} />
        <Stat label="Drive time" value={fmtDuration(route.duration_seconds)} />
        <Stat label="Arrives" value={fmtLocal(route.arrival_utc).replace(/^\w+, /, '')} title={fmtUtc(route.arrival_utc)} />
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {TIER_FIELDS.map((field, tier) =>
          m[field] > 0 ? (
            <span key={field} className="num inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
              <TierGlyph tier={tier as Tier} size={9} />
              {TIER_LABELS[tier]} {fmtMiles(m[field])}
            </span>
          ) : null,
        )}
        {m.unavailable_miles > 0 && (
          <span className="num inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
            <TierGlyph tier={null} size={9} /> No data {fmtMiles(m.unavailable_miles)}
          </span>
        )}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="sign-label">Peak conditions at ETA</span>
          {m.avg_risk_score != null && <span className="num text-[11px] text-ink-3">avg risk {m.avg_risk_score.toFixed(2)} / 4</span>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Peak icon={Wind} label="Wind" value={m.peak_wind_mph} digits={0} scale={rules.wind} extra={m.peak_gust_mph != null ? `peak gust ${fmtNum(m.peak_gust_mph, 0, 'mph')}` : undefined} />
          <Peak icon={CloudRain} label="Rain" value={m.peak_rain_inhr} digits={2} scale={rules.rain} />
          <Peak icon={Snowflake} label="Snow" value={m.peak_snow_inhr} digits={2} scale={rules.snow} />
        </div>
      </div>

      {m.load_rule_checkpoints > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-accent-text">
          <Weight size={12} /> Load rule raised risk at {m.load_rule_checkpoints} checkpoint{m.load_rule_checkpoints > 1 ? 's' : ''}
        </div>
      )}

      {route.highway_segments.length > 0 && (
        <div>
          <div className="sign-label mb-1.5">Highways driven</div>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {route.highway_segments.map((h) => (
              <span key={h.name} className="num inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
                <Shield code={h.name} height={18} /> {fmtMiles(h.miles)}
              </span>
            ))}
          </div>
        </div>
      )}
      {route.source === 'lateral_waypoint' && <div className="text-[11px] text-ink-3">Detour generated via a lateral waypoint.</div>}
    </div>
  );
}
