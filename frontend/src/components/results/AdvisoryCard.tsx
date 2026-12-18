import { AlertTriangle, Ban, CheckCircle2, CloudOff, Info } from 'lucide-react';
import type { Advisory } from '../../types';

const STYLE: Record<Advisory['level'], { icon: typeof Info; color: string }> = {
  clear: { icon: CheckCircle2, color: 'var(--tier-0)' },
  caution: { icon: AlertTriangle, color: 'var(--tier-1)' },
  severe: { icon: AlertTriangle, color: 'var(--tier-3)' },
  no_travel: { icon: Ban, color: 'var(--tier-4)' },
  unknown: { icon: CloudOff, color: 'var(--tier-na)' },
};

/** Trip headline, driven entirely by the analysis advisory from the API. */
export default function AdvisoryCard({ advisory, notice }: { advisory: Advisory; notice: string | null }) {
  const { icon: Icon, color } = STYLE[advisory.level];
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-line bg-input py-2.5 pl-3 pr-3" style={{ borderLeft: `3px solid ${color}` }} role="status">
      <Icon size={16} style={{ color }} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <div className="text-[13px] font-bold leading-snug">{advisory.title}</div>
        <div className="num text-xs leading-snug text-ink-2">{advisory.message}</div>
        {notice && <div className="mt-1 text-[11px] text-ink-3">{notice}</div>}
      </div>
    </div>
  );
}
