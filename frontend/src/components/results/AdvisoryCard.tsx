import { AlertTriangle, Ban, CheckCircle2, CloudOff, Info } from 'lucide-react';
import type { Advisory } from '../../types';

/** Each advisory level borrows the colour of the tier it reports. */
const STYLE: Record<Advisory['level'], { icon: typeof Info; tier: string }> = {
  clear: { icon: CheckCircle2, tier: '0' },
  caution: { icon: AlertTriangle, tier: '1' },
  severe: { icon: AlertTriangle, tier: '3' },
  no_travel: { icon: Ban, tier: '4' },
  unknown: { icon: CloudOff, tier: 'na' },
};

/** Trip headline, driven entirely by the analysis advisory from the API. */
export default function AdvisoryCard({ advisory, notice }: { advisory: Advisory; notice: string | null }) {
  const { icon: Icon, tier } = STYLE[advisory.level];
  const base = `var(--tier-${tier})`;
  return (
    <div className="rounded-xl px-3 py-2.5" style={{ background: `color-mix(in srgb, ${base} 9%, var(--panel))` }} role="status">
      <div className="flex items-center gap-2">
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          style={{ background: `color-mix(in srgb, ${base} 20%, transparent)`, color: `var(--tier-${tier}-text)` }}
        >
          <Icon size={14} strokeWidth={2.4} />
        </span>
        <span className="text-[13px] font-bold" style={{ color: `var(--tier-${tier}-text)` }}>
          {advisory.title}
        </span>
      </div>
      <p className="num mt-1 pl-8 text-xs leading-snug text-ink-2">{advisory.message}</p>
      {notice && <p className="mt-1 pl-8 text-[11px] leading-snug text-ink-3">{notice}</p>}
    </div>
  );
}
