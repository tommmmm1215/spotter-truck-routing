import { X } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import type { ItineraryLeg, RouteResult, Rules } from '../../types';
import type { CheckpointRef } from '../map/MapView';
import CheckpointList from './CheckpointList';
import Itinerary from './Itinerary';
import RouteDetails from './RouteDetails';

interface Props {
  route: RouteResult;
  rules: Rules;
  onHoverCheckpoint: (ref: CheckpointRef | null) => void;
  onLocateCheckpoint: (ref: CheckpointRef) => void;
  onLocateLeg: (leg: ItineraryLeg) => void;
  onClose: () => void;
}

/** The selected route in full. It sits beside the map, which narrows to make room. */
function RouteDrawer({ route, rules, onHoverCheckpoint, onLocateCheckpoint, onLocateLeg, onClose }: Props) {
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [route.id]);
  const hazards = route.checkpoints.filter((cp) => (cp.risk?.final_risk_tier ?? 0) >= 1 || cp.risk == null);
  const list = showAll ? route.checkpoints : hazards;

  return (
    <aside className="scroll-thin w-[308px] shrink-0 overflow-y-auto overflow-x-hidden bg-panel" aria-label={`Route ${route.rank} details`}>
      <div className="relative px-4 pb-4 pt-3">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-[3px] text-ink-2 hover:bg-hover hover:text-ink"
          aria-label="Close route details"
        >
          <X size={15} />
        </button>
        <RouteDetails route={route} rules={rules} />
      </div>
      {route.itinerary.length > 0 && (
        <div className="px-4 pb-4">
          <h3 className="mb-1 text-[13px] font-bold">Road by road</h3>
          <Itinerary route={route} onLocate={onLocateLeg} />
        </div>
      )}
      <div className="bg-input px-4 py-3">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-bold">{showAll ? 'All checkpoints' : 'Checkpoints to watch'}</h3>
          <button type="button" className="num shrink-0 text-xs font-semibold text-ink-2 underline underline-offset-2 hover:text-ink" onClick={() => setShowAll((v) => !v)}>
            {showAll ? `Moderate and up (${hazards.length})` : `Show all ${route.checkpoints.length}`}
          </button>
        </div>
        {list.length === 0 && <p className="text-xs text-ink-2">None. Every checkpoint is Low when the truck gets there.</p>}
        <CheckpointList route={route} items={list} onHover={onHoverCheckpoint} onLocate={onLocateCheckpoint} />
      </div>
    </aside>
  );
}

export default memo(RouteDrawer);
