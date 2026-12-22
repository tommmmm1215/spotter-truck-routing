import { fmtDuration, fmtMiles } from '../../lib/format';
import { checkpointAt, tierLabel } from '../../lib/risk';
import type { ItineraryLeg, RouteResult, Tier } from '../../types';
import Shield from '../ui/Shield';
import { TierGlyph } from '../ui/TierBadge';

/** Worst tier among the leg's checkpoints; a leg between two checkpoints uses the nearest one. */
function legTier(route: RouteResult, leg: ItineraryLeg): Tier | null {
  const tiers = route.checkpoints
    .filter((cp) => cp.elapsed_seconds >= leg.start_seconds && cp.elapsed_seconds <= leg.end_seconds && cp.risk)
    .map((cp) => cp.risk!.final_risk_tier);
  if (tiers.length) return Math.max(...tiers) as Tier;
  return checkpointAt(route.checkpoints, (leg.start_seconds + leg.end_seconds) / 2)?.risk?.final_risk_tier ?? null;
}

/** The drive in order, one line per road; choosing a line zooms the map to it. */
export default function Itinerary({ route, onLocate }: { route: RouteResult; onLocate: (leg: ItineraryLeg) => void }) {
  return (
    <ol className="num -mx-1.5">
      {route.itinerary.map((leg) => {
        const tier = legTier(route, leg);
        const numbered = /\d/.test(leg.road);
        return (
          <li key={leg.start_seconds}>
            <button
              type="button"
              onClick={() => onLocate(leg)}
              title="Zoom the map to this stretch"
              className="grid w-full grid-cols-[34px_1fr_auto] items-center gap-2 rounded-[3px] px-1.5 py-1.5 text-left text-xs transition-colors hover:bg-hover"
            >
              <span className="flex justify-center">{numbered ? <Shield code={leg.road} height={22} /> : <span className="h-[3px] w-5 bg-ink-3" />}</span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {leg.road}, {fmtMiles(leg.end_mile - leg.start_mile)}
                </span>
                <span className="block text-[11px] text-ink-3">
                  mile {Math.round(leg.start_mile)} to {Math.round(leg.end_mile)}, {fmtDuration(leg.end_seconds - leg.start_seconds)}
                </span>
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap text-ink-2">
                <TierGlyph tier={tier} size={9} /> {tierLabel(tier)}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
