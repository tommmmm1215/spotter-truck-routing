import type { Checkpoint } from '../../types';

/**
 * The route as a horizontal strip, origin to destination. Each checkpoint's segment is
 * drawn with the width of the road it owns and the colour of its final tier at ETA.
 */
export default function RiskStrip({ checkpoints, height = 8 }: { checkpoints: Checkpoint[]; height?: number }) {
  const total = checkpoints.reduce((s, c) => s + c.segment_miles, 0) || 1;
  return (
    // Thin strips are drawn continuous: 1 px separators between ~80 segments read as a dotted rule.
    <div className={`flex w-full overflow-hidden rounded-full bg-line ${height > 4 ? 'gap-px' : ''}`} style={{ height }} role="img" aria-label="Risk along the route">
      {checkpoints.map((cp) => {
        const tier = cp.risk?.final_risk_tier;
        return (
          <div
            key={cp.index}
            title={`MP ${cp.milepost.toFixed(0)}: ${cp.risk?.final_risk_label ?? 'No data'}`}
            style={{
              flexGrow: cp.segment_miles / total,
              flexBasis: 0,
              background: tier == null ? 'var(--tier-na)' : `var(--tier-${tier})`,
            }}
          />
        );
      })}
    </div>
  );
}
