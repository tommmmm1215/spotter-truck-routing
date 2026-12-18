import { escapeHtml, fmtCoord, fmtDuration, fmtLocal, fmtMiles, fmtNum, fmtOffset, fmtUtc } from '../../lib/format';
import { tierGlyphSvg } from '../../lib/glyph';
import { PALETTE } from '../../lib/palette';
import { HAZARD_LABELS, tierLabel } from '../../lib/risk';
import type { Checkpoint, RouteResult, Tier } from '../../types';

/** Tier label in its text colour after its sign-shape glyph (CSS variables, so popups follow theme changes). */
function pill(tier: Tier | null) {
  const key = tier == null ? 'na' : tier;
  return `<span style="display:inline-flex;align-items:center;gap:5px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;font-size:11px;color:var(--tier-${key}-text)">
    ${tierGlyphSvg(tier, 10)}${tierLabel(tier)}</span>`;
}

const row = (label: string, value: string) =>
  `<div style="display:flex;justify-content:space-between;gap:16px;padding:2px 0">
    <span style="color:var(--text-2)">${label}</span><span style="font-variant-numeric:tabular-nums;font-weight:600;text-align:right">${value}</span></div>`;

/**
 * The variable message sign that rides with the truck: what it meets at the forecast hour
 * (its nearest checkpoint at that ETA). Amber on black in both themes, so readings above Low
 * use the bright (night) tier colours.
 */
export function truckCard(cp: Checkpoint): string {
  const r = cp.risk;
  const w = cp.weather;
  const bright = (tier: Tier) => PALETTE.dark.tier[tier];
  const reading = (label: string, value: string, tier: Tier | undefined) => {
    const hot = tier != null && tier > 0;
    return `<span style="white-space:nowrap${hot ? `;color:${bright(tier)}` : ''}"><span style="opacity:0.62">${label}</span> ${value}</span>`;
  };
  const tier = r ? r.final_risk_tier : null;
  return `<div style="display:flex;align-items:center;gap:7px;margin-bottom:2px">
      <span>Mile ${cp.milepost.toFixed(0)}</span>
      <span style="opacity:0.45">|</span>
      <span style="display:inline-flex;align-items:center;gap:4px;color:${tier == null ? '#9CA3AF' : bright(tier)}">${tierGlyphSvg(tier, 9)}${tierLabel(tier)}</span>
    </div>
    <div style="display:flex;gap:10px">
      ${reading('Wind', fmtNum(w.wind_mph, 0, 'mph'), r?.wind_tier)}
      ${reading('Rain', fmtNum(w.rain_inhr, 2, 'in/hr'), r?.rain_tier)}
      ${reading('Snow', fmtNum(w.snow_inhr, 2, 'in/hr'), r?.snow_tier)}
    </div>`;
}

/** HTML for the route summary shown when hovering a route line. All dynamic strings are escaped. */
export function routePopup(route: RouteResult): string {
  const m = route.metrics;
  const tierMiles = (['low_miles', 'moderate_miles', 'high_miles', 'severe_miles', 'no_travel_miles'] as const)
    .map((field, tier) => (m[field] > 0 ? `${pill(tier as Tier)} <span style="font-variant-numeric:tabular-nums">${fmtMiles(m[field])}</span>` : ''))
    .filter(Boolean)
    .join('<span class="sep" style="color:var(--text-3)"></span>');
  return `<div style="min-width:230px;font-size:12px;line-height:1.4">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px">
      <span style="font-weight:800;font-size:13px;color:var(--route-${route.rank})">Route #${route.rank}</span>
      ${route.recommended ? '<span style="background:var(--accent);color:var(--accent-ink);font-weight:900;font-size:9.5px;letter-spacing:0.06em;text-transform:uppercase;padding:2px 5px 1px;border-radius:3px">Recommended</span>' : ''}
    </div>
    <div style="font-weight:600;margin-bottom:6px">${escapeHtml(route.name)}</div>
    ${row('Distance', fmtMiles(route.distance_miles))}
    ${row('Drive time', fmtDuration(route.duration_seconds))}
    ${row('Arrives', fmtLocal(route.arrival_utc))}
    ${row('Peak risk', pill(m.peak_risk_tier))}
    ${row('Avg risk (0–4)', m.avg_risk_score == null ? '—' : m.avg_risk_score.toFixed(2))}
    <div style="margin-top:6px;font-size:11px">${tierMiles || '<span style="color:var(--text-2)">No forecast data</span>'}</div>
  </div>`;
}

/** HTML for a checkpoint popup. All dynamic strings are escaped. */
export function checkpointPopup(cp: Checkpoint, route: RouteResult): string {
  const w = cp.weather;
  const r = cp.risk;
  const kind = cp.kind === 'origin' ? 'Origin' : cp.kind === 'destination' ? 'Destination' : 'Checkpoint';
  const status =
    cp.weather_status === 'ok'
      ? ''
      : `<div style="margin-top:6px;padding:4px 8px;border-radius:8px;background:var(--input);color:var(--text-2);font-size:11px">
          Forecast ${cp.weather_status === 'interpolated' ? 'gap filled from neighbouring hours' : 'unavailable for this ETA'}</div>`;
  const tiers = r
    ? `<div style="display:flex;align-items:center;gap:6px;margin:8px 0 6px">${pill(r.base_risk_tier)}
         <span style="color:var(--text-3)">→</span>${pill(r.final_risk_tier)}</div>`
    : `<div style="margin:8px 0 6px;color:var(--text-2);font-weight:600">Risk not assessed</div>`;
  const loadRule = r?.load_rule_triggered
    ? `<div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:var(--accent);color:var(--accent-ink);font-weight:600;font-size:11px;line-height:1.35">
         <b>Load rule:</b> ${escapeHtml(r.load_rule_triggered)}</div>`
    : '';

  return `<div style="min-width:230px;font-size:12px;line-height:1.4">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px">
      <span style="font-weight:800;font-size:13px">MP ${cp.milepost.toFixed(1)}</span>
      <span style="color:var(--text-2);font-size:11px">Route #${route.rank}<span class="sep"></span>${kind}</span>
    </div>
    <div style="color:var(--text-3);font-size:11px;font-variant-numeric:tabular-nums">${fmtCoord(cp.lat, cp.lon)}</div>
    ${tiers}
    ${row('ETA', `${fmtOffset(Math.round((cp.elapsed_seconds / 3600) * 10) / 10)}<span class="sep"></span>${fmtUtc(cp.eta_utc)}`)}
    ${row('Local', fmtLocal(cp.eta_utc))}
    ${row('Wind', `${fmtNum(w.wind_mph, 0, 'mph')} <span style="color:var(--text-3);font-weight:500">gust ${fmtNum(w.gust_mph, 0)}</span>`)}
    ${row('Rain', fmtNum(w.rain_inhr, 2, 'in/hr'))}
    ${row('Snow', fmtNum(w.snow_inhr, 2, 'in/hr'))}
    ${row('Dominant hazard', r ? HAZARD_LABELS[r.dominant_hazard] : '—')}
    ${loadRule}${status}
  </div>`;
}
