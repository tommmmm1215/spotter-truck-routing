import { Ban } from 'lucide-react';
import { HEAT_GRADIENTS } from '../../lib/palette';
import { METRICS, TIER_LABELS, legendTicks } from '../../lib/risk';
import type { Metric, Rules, Theme } from '../../types';

/**
 * Risk tiers are categories, so they get swatches. Wind / rain / snow get a gradient whose
 * ticks sit on the rule thresholds (the same positions as the tier boundaries).
 */
export default function Legend({ metric, rules, theme }: { metric: Metric; rules: Rules; theme: Theme }) {
  if (metric === 'risk') {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1" aria-label="Risk tier legend">
        {TIER_LABELS.map((label, tier) => (
          <span key={label} className="inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] text-ink-2">
            {tier === 4 ? (
              <Ban size={11} strokeWidth={3} style={{ color: 'var(--tier-4)' }} />
            ) : (
              <span className="h-2 w-2 rounded-full" style={{ background: `var(--tier-${tier})` }} />
            )}
            {label}
          </span>
        ))}
      </div>
    );
  }

  const stops = HEAT_GRADIENTS[theme][metric].map(([at, color]) => `${color.replace(/[\d.]+\)$/, '1)')} ${at * 100}%`).join(', ');
  const ticks = legendTicks(metric, rules);
  const unit = METRICS.find((m) => m.id === metric)!.unit;
  return (
    <div className="w-full" aria-label={`${metric} legend in ${unit}`}>
      <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${stops})` }} />
      <div className="num relative mt-1 h-3 text-[10px] text-ink-2">
        {ticks.map((t, i) => (
          <span
            key={t}
            className="absolute whitespace-nowrap"
            style={{ left: `${i * 25}%`, transform: i === 0 ? 'none' : i === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}
          >
            {t}
            {i === ticks.length - 1 ? ` ${unit}` : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
