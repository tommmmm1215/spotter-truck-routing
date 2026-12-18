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
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] font-bold uppercase tracking-[0.04em] ${
        size === 'xs' ? 'px-1.5 pb-[1px] pt-[3px] text-[10.5px]' : 'px-2 pb-0.5 pt-1 text-[11px]'
      }`}
      style={{ color: `var(--tier-${key}-text)`, background: `color-mix(in srgb, var(--tier-${key}) 14%, transparent)` }}
    >
      <TierGlyph tier={tier} size={size === 'xs' ? 9 : 10} />
      {tierLabel(tier)}
    </span>
  );
}
