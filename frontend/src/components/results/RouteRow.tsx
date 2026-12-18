import { Award } from 'lucide-react';
import { memo } from 'react';
import { fmtDuration, fmtMiles } from '../../lib/format';
import type { RouteResult } from '../../types';
import TierBadge from '../ui/TierBadge';
import RiskStrip from './RiskStrip';

interface Props {
  route: RouteResult;
  selected: boolean;
  onSelect: (id: string) => void;
}

/** One line per route: rank, name, distance and time, worst tier, and the risk along the road. */
function RouteRow({ route, selected, onSelect }: Props) {
  const color = `var(--route-${route.rank})`;
  return (
    <button
      type="button"
      onClick={() => onSelect(route.id)}
      aria-pressed={selected}
      className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${selected ? 'bg-panel' : 'border-line hover:border-ink-3'}`}
      style={selected ? { borderColor: color, boxShadow: `inset 0 0 0 1px ${color}` } : undefined}
    >
      <div className="flex items-center gap-2.5">
        <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: color }}>
          {route.rank}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-bold" title={route.name}>
              {route.name}
            </span>
            {route.recommended && <Award size={13} className="shrink-0 text-coral-text" aria-label="Recommended" />}
          </div>
          <div className="num text-[11px] text-ink-2">
            {fmtMiles(route.distance_miles)} · {fmtDuration(route.duration_seconds)}
          </div>
        </div>
        <TierBadge tier={route.metrics.peak_risk_tier} size="xs" />
      </div>
      <div className="mt-2">
        <RiskStrip checkpoints={route.checkpoints} height={4} />
      </div>
    </button>
  );
}

export default memo(RouteRow);
