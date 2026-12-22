import { Weight } from 'lucide-react';
import { fmtLocal, fmtOffset } from '../../lib/format';
import type { Checkpoint, RouteResult } from '../../types';
import type { CheckpointRef } from '../map/MapView';
import TierBadge from '../ui/TierBadge';
import WeatherReadings from '../ui/WeatherReadings';
import Sep from '../ui/Sep';

interface Props {
  route: RouteResult;
  /** Subset to show; defaults to every checkpoint of the route. */
  items?: Checkpoint[];
  onHover: (ref: CheckpointRef | null) => void;
  onLocate: (ref: CheckpointRef) => void;
}

/** Compact, scrollable checkpoint timeline for the selected route. */
export default function CheckpointList({ route, items = route.checkpoints, onHover, onLocate }: Props) {
  return (
    <ol className="divide-y divide-[var(--panel-border)]" onMouseLeave={() => onHover(null)}>
      {items.map((cp) => {
        return (
          <li key={cp.index}>
            <button
              type="button"
              className="num grid w-full grid-cols-[auto_1fr_auto] items-center gap-2.5 rounded-[3px] px-1 py-1.5 text-left text-xs transition hover:bg-hover"
              onMouseEnter={() => onHover({ routeId: route.id, index: cp.index })}
              onFocus={() => onHover({ routeId: route.id, index: cp.index })}
              onClick={() => onLocate({ routeId: route.id, index: cp.index })}
              title="Locate on map"
            >
              <span className="w-12 text-[13px] font-bold">{Math.round(cp.milepost)} mi</span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink-2">
                  {fmtOffset(Math.round(cp.elapsed_seconds / 360) / 10)}<Sep />{fmtLocal(cp.eta_utc).replace(/, \w+ \d+,/, '')}
                </span>
                <span className="flex items-center gap-1 text-[11px] text-ink-3">
                  <WeatherReadings weather={cp.weather} risk={cp.risk} />
                  {cp.risk?.load_rule_triggered && <Weight size={11} className="ml-1 text-accent-text" aria-label="Load rule applied" />}
                  {cp.weather_status === 'interpolated' && <span><Sep />gap-filled</span>}
                </span>
              </span>
              <TierBadge tier={cp.risk?.final_risk_tier} size="xs" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
