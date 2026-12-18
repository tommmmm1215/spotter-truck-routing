import { Ban } from 'lucide-react';
import { tierLabel } from '../../lib/risk';
import type { Tier } from '../../types';

/** Risk tier pill: colour + text (+ icon for No Travel), never colour alone. */
export default function TierBadge({ tier, size = 'sm' }: { tier: Tier | null | undefined; size?: 'xs' | 'sm' }) {
  const key = tier == null ? 'na' : tier;
  const color = `var(--tier-${key})`;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
      style={{ color: `var(--tier-${key}-text)`, background: `color-mix(in srgb, ${color} 14%, transparent)` }}
    >
      {tier === 4 ? <Ban size={11} strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />}
      {tierLabel(tier)}
    </span>
  );
}
