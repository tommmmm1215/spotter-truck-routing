import type { Advisory } from '../../types';

/**
 * The trip headline as a road sign, driven entirely by the API advisory: a guide-green square
 * when clear, a warning diamond for caution or severe, a stop octagon for No Travel.
 */
const SIGN: Record<Advisory['level'], { tier: string; shape: 'square' | 'diamond' | 'octagon' | 'circle'; mark: string }> = {
  clear: { tier: '0', shape: 'square', mark: '✓' },
  caution: { tier: '1', shape: 'diamond', mark: '!' },
  severe: { tier: '3', shape: 'diamond', mark: '!' },
  no_travel: { tier: '4', shape: 'octagon', mark: '—' },
  unknown: { tier: 'na', shape: 'circle', mark: '?' },
};

function SignShape({ level }: { level: Advisory['level'] }) {
  const { tier, shape, mark } = SIGN[level];
  const fill = `var(--tier-${tier})`;
  const ink = level === 'caution' ? '#17191C' : '#fff';
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden className="shrink-0">
      {shape === 'square' && <rect x="2" y="2" width="22" height="22" rx="4" fill={fill} />}
      {shape === 'diamond' && <polygon points="13,0.8 25.2,13 13,25.2 0.8,13" fill={fill} stroke="#17191C" strokeWidth="1.2" />}
      {shape === 'octagon' && <polygon points="8,1 18,1 25,8 25,18 18,25 8,25 1,18 1,8" fill={fill} stroke="#fff" strokeWidth="1.4" />}
      {shape === 'circle' && <circle cx="13" cy="13" r="11" fill={fill} />}
      <text x="13" y="17.6" textAnchor="middle" fontSize="13" fontWeight="900" fill={ink} fontFamily="Overpass, sans-serif">
        {mark}
      </text>
    </svg>
  );
}

export default function AdvisoryCard({ advisory, notice }: { advisory: Advisory; notice: string | null }) {
  const { tier } = SIGN[advisory.level];
  return (
    <div
      className="flex gap-2.5 rounded-md border border-line px-3 py-2.5"
      style={{ background: `color-mix(in srgb, var(--tier-${tier}) 10%, var(--panel))`, borderLeftWidth: 4, borderLeftColor: `var(--tier-${tier})` }}
      role="status"
    >
      <SignShape level={advisory.level} />
      <div className="min-w-0">
        <div className="pt-0.5 text-[13px] font-black uppercase tracking-[0.04em]" style={{ color: `var(--tier-${tier}-text)` }}>
          {advisory.title}
        </div>
        <p className="num mt-0.5 text-xs leading-snug text-ink-2">{advisory.message}</p>
        {notice && <p className="mt-1 text-[11px] leading-snug text-ink-3">{notice}</p>}
      </div>
    </div>
  );
}
