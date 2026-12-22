import { tierGlyphSvg } from '../../lib/glyph';
import { tierLabel } from '../../lib/risk';
import type { Tier } from '../../types';

/** Risk tier in its sign shape (dot, diamond, octagon) and text colour: never colour alone. */
export function TierGlyph({ tier, size = 11 }: { tier: Tier | null | undefined; size?: number }) {
  return <span className="inline-flex" dangerouslySetInnerHTML={{ __html: tierGlyphSvg(tier, size) }} />;
}

export default function TierBadge({ tier, size = 'sm' }: { tier: Tier | null | undefined; size?: 'xs' | 'sm' }) {
  const key = tier == null ? 'na' : tier;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold ${
        size === 'xs' ? 'text-xs' : 'text-[13px]'
      }`}
      style={{ color: `var(--tier-${key}-text)` }}
    >
      <TierGlyph tier={tier} size={size === 'xs' ? 9 : 10} />
      {tierLabel(tier)}
    </span>
  );
}
