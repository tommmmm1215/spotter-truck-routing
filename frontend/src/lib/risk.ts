import type { HeatmapProps, Metric, Rules, Scale, Tier } from '../types';

export const TIER_LABELS = ['Low', 'Moderate', 'High', 'Severe', 'No Travel'] as const;

export const HAZARD_LABELS = { wind: 'Wind', rain: 'Rain', snow: 'Snow', none: 'None' } as const;

/**
 * Continuous 0..4 score for one condition, mirroring `Scale.score` in
 * backend/routing_engine/services/risk.py. The thresholds come from the API
 * (`analysis.rules`), so they are never duplicated in the frontend.
 */
export function scaleScore(scale: Scale, value: number): number {
  const { moderate, high, severe, no_travel: noTravel, no_travel_inclusive: inclusive } = scale;
  if (value > noTravel || (inclusive && value >= noTravel)) return 4;
  const bands: [number, number][] = [
    [0, moderate],
    [moderate, high],
    [high, severe],
    [severe, noTravel],
  ];
  for (let tier = 3; tier >= 0; tier--) {
    const [lo, hi] = bands[tier];
    if (value >= lo) return tier + Math.min(Math.max((value - lo) / (hi - lo), 0), 0.999);
  }
  return 0;
}

export const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: 'risk', label: 'Risk Tier', unit: '' },
  { id: 'wind', label: 'Wind', unit: 'mph' },
  { id: 'rain', label: 'Rain', unit: 'in/hr' },
  { id: 'snow', label: 'Snow', unit: 'in/hr' },
];

const FIELD: Record<Metric, keyof HeatmapProps> = {
  risk: 'risk_score',
  wind: 'wind_mph',
  rain: 'rain_inhr',
  snow: 'snow_inhr',
};

function lerpAt(values: (number | null)[], pos: number): number | null {
  const k = Math.floor(pos);
  const f = pos - k;
  const a = values[k];
  const b = values[Math.min(k + 1, values.length - 1)];
  if (a == null || b == null) return a ?? b ?? null;
  return a + (b - a) * f;
}

/** Heatmap weight in 0..1 for one grid point at fractional hour index `pos`. */
export function heatWeight(props: HeatmapProps, metric: Metric, pos: number, rules: Rules): number | null {
  const raw = lerpAt(props[FIELD[metric]], pos);
  if (raw == null) return null;
  const score = metric === 'risk' ? raw : scaleScore(rules[metric], raw);
  return score / 4;
}

/** Tick labels for the legend: the rule boundary values of the chosen metric. */
export function legendTicks(metric: Metric, rules: Rules): string[] {
  if (metric === 'risk') return ['Low', 'Moderate', 'High', 'Severe', 'No Travel'];
  const s = rules[metric];
  const fmt = (v: number) => (metric === 'wind' ? `${v}` : v.toFixed(2).replace(/0$/, ''));
  return ['0', fmt(s.moderate), fmt(s.high), fmt(s.severe), `${s.no_travel_inclusive ? '≥' : '>'}${fmt(s.no_travel)}`];
}

/** Tier of one reading on one scale (same half-open boundaries as the backend). */
export const tierOf = (scale: Scale, value: number): Tier => Math.floor(scaleScore(scale, value)) as Tier;

/** The checkpoint whose ETA is closest to `seconds` after departure (the one that owns that stretch of road). */
export function checkpointAt<T extends { elapsed_seconds: number }>(checkpoints: T[], seconds: number): T | undefined {
  let best: T | undefined;
  for (const cp of checkpoints) {
    if (!best || Math.abs(cp.elapsed_seconds - seconds) < Math.abs(best.elapsed_seconds - seconds)) best = cp;
  }
  return best;
}

export const tierLabel = (tier: Tier | null | undefined) => (tier == null ? 'No data' : TIER_LABELS[tier]);
