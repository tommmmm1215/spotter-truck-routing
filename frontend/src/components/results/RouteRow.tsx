import { memo } from 'react';
import { roadsInName } from '../../lib/glyph';
import { fmtDuration, fmtMiles } from '../../lib/format';
import type { RouteResult } from '../../types';
import Shield from '../ui/Shield';
import TierBadge from '../ui/TierBadge';
import RiskStrip from './RiskStrip';
import Sep from '../ui/Sep';

interface Props {
  route: RouteResult;
  selected: boolean;
  onSelect: (id: string) => void;
}

/**
 * One route as a guide-sign line: a numbered tab in the route colour, the highway shields it
 * follows, distance and time, the worst tier, and the risk along the road underneath.
 */
function RouteRow({ route, selected, onSelect }: Props) {
  const color = `var(--route-${route.rank})`;
  const roads = roadsInName(route.name);
  return (
    <button
      type="button"
      onClick={() => onSelect(route.id)}
      aria-pressed={selected}
      aria-label={`Route ${route.rank}, ${route.name}${route.recommended ? ', recommended' : ''}`}
      className={`flex w-full overflow-hidden rounded-md border-[1.5px] text-left transition ${selected ? 'bg-panel' : 'border-line hover:border-ink-3'}`}
      style={selected ? { borderColor: color } : undefined}
    >
      <span className="num flex w-7 shrink-0 items-center justify-center pt-0.5 text-[13px] font-black text-white" style={{ background: color }}>
        {route.rank}
      </span>
      <span className="min-w-0 flex-1 px-2.5 pb-2 pt-2">
        <span className="flex items-center gap-1.5">
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden" title={route.name}>
            {roads.length ? roads.map((r) => <Shield key={r} code={r} height={19} />) : <span className="truncate text-[13px] font-bold">{route.name}</span>}
          </span>
          {route.recommended && (
            <span className="shrink-0 rounded-[3px] bg-accent px-1.5 pb-px pt-[3px] text-[9.5px] font-black uppercase tracking-[0.06em] text-accent-ink">Best</span>
          )}
          <TierBadge tier={route.metrics.peak_risk_tier} size="xs" />
        </span>
        <span className="num mt-1 block text-[11.5px] font-semibold text-ink-2">
          {fmtMiles(route.distance_miles)}<Sep />{fmtDuration(route.duration_seconds)}
        </span>
        <span className="mt-1.5 block">
          <RiskStrip checkpoints={route.checkpoints} height={4} />
        </span>
      </span>
    </button>
  );
}

export default memo(RouteRow);
