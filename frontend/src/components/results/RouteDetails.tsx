import { CloudRain, Snowflake, Weight, Wind } from 'lucide-react';
import { fmtDuration, fmtLocal, fmtMiles, fmtNum, fmtUtc } from '../../lib/format';
import { TIER_LABELS, tierLabel, tierOf } from '../../lib/risk';
import type { Rules, RouteResult, Scale, Tier } from '../../types';
import Shield from '../ui/Shield';
import { TierGlyph } from '../ui/TierBadge';

const TIER_FIELDS = ['low_miles', 'moderate_miles', 'high_miles', 'severe_miles', 'no_travel_miles'] as const;

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title}>
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className="num whitespace-nowrap text-[13px] font-extrabold">{value}</div>
    </div>
  );
}

/** Worst reading of one condition met anywhere on the route at the truck's ETA, with its tier. */
function Peak({ icon: Icon, label, value, digits, scale, extra }: { icon: typeof Wind; label: string; value: number | null; digits: number; scale: Scale; extra?: string }) {
  const tier = value == null ? null : tierOf(scale, value);
  return (
    <tr>
      <th scope="row" className="py-0.5 text-left font-semibold text-ink-2">
        <Icon size={12} className="mr-1.5 inline align-[-1px]" />
        {label}
      </th>
      <td className="py-0.5 font-extrabold">
        {fmtNum(value, digits, scale.unit)}
        {extra && <span className="ml-1.5 font-medium text-ink-3">{extra}</span>}
      </td>
      <td className="whitespace-nowrap py-0.5 text-right font-semibold text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <TierGlyph tier={tier} size={9} />
          {tierLabel(tier)}
        </span>
      </td>
    </tr>
  );
}

/** Everything about the selected route that its trip-log row leaves out. */
export default function RouteDetails({ route, rules }: { route: RouteResult; rules: Rules }) {
  const m = route.metrics;
  const mix: { tier: Tier | null; label: string; miles: number }[] = [
    ...TIER_FIELDS.map((field, tier) => ({ tier: tier as Tier, label: TIER_LABELS[tier], miles: m[field] })),
    { tier: null, label: 'No data', miles: m.unavailable_miles },
  ].filter((s) => s.miles > 0);

  return (
    <div className="space-y-2.5">
      <div>
        <h3 className="flex items-center gap-2 text-[13px] font-extrabold">
          <span className="num flex h-[18px] w-[18px] items-center justify-center rounded-[3px] pt-0.5 text-[11px] font-black text-white" style={{ background: `var(--route-${route.rank})` }}>
            {route.rank}
          </span>
          {route.recommended ? 'Recommended route' : route.recommendation_reason ? `Why it ranks #${route.rank}` : `Alternative, ranked #${route.rank}`}
        </h3>
        {route.recommendation_reason && <p className="mt-1 text-xs leading-snug text-ink-2">{route.recommendation_reason}</p>}
      </div>

      <div className="flex justify-between gap-2">
        <Stat label="Distance" value={fmtMiles(route.distance_miles)} />
        <Stat label="Drive time" value={fmtDuration(route.duration_seconds)} />
        <Stat label="Arrives" value={fmtLocal(route.arrival_utc).replace(/^\w+, /, '')} title={fmtUtc(route.arrival_utc)} />
      </div>

      <div>
        <div className="flex h-2 gap-px overflow-hidden rounded-[2px]" aria-hidden>
          {mix.map((s) => (
            <span key={s.label} className="min-w-[3px]" style={{ flexGrow: s.miles, flexBasis: 0, background: `var(--tier-${s.tier ?? 'na'})` }} />
          ))}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
          {mix.map((s) => (
            <span key={s.label} className="num inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
              <TierGlyph tier={s.tier} size={9} />
              {s.label} {fmtMiles(s.miles)}
            </span>
          ))}
        </div>
      </div>

      <table className="num w-full text-xs">
        <caption className="pb-0.5 text-left text-[11px] text-ink-3">
          Worst conditions at ETA{m.avg_risk_score != null && `, average risk ${m.avg_risk_score.toFixed(2)} of 4`}
        </caption>
        <tbody>
          <Peak icon={Wind} label="Wind" value={m.peak_wind_mph} digits={0} scale={rules.wind} extra={m.peak_gust_mph != null ? `gust ${fmtNum(m.peak_gust_mph)}` : undefined} />
          <Peak icon={CloudRain} label="Rain" value={m.peak_rain_inhr} digits={2} scale={rules.rain} />
          <Peak icon={Snowflake} label="Snow" value={m.peak_snow_inhr} digits={2} scale={rules.snow} />
        </tbody>
      </table>

      {m.load_rule_checkpoints > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-accent-text">
          <Weight size={12} /> Load rule raised risk at {m.load_rule_checkpoints} checkpoint{m.load_rule_checkpoints > 1 ? 's' : ''}
        </div>
      )}

      {route.highway_segments.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1.5" aria-label="Highways driven">
          {route.highway_segments.map((h) => (
            <span key={h.name} className="num inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
              <Shield code={h.name} height={18} /> {fmtMiles(h.miles)}
            </span>
          ))}
        </div>
      )}
      {route.source === 'lateral_waypoint' && <div className="text-[11px] text-ink-3">Detour generated via a lateral waypoint.</div>}
    </div>
  );
}
