import { parseRoad } from '../../lib/glyph';

const INK = '#17191C';

/** Shield outline for a given width (height is fixed at 26 units). */
const interstatePath = (w: number) =>
  `M2 3.6C${w * 0.28} 1.4 ${w * 0.72} 1.4 ${w - 2} 3.6C${w - 1.3} 12.2 ${w - 4.2} 19.6 ${w / 2} 24.6C4.2 19.6 1.3 12.2 2 3.6Z`;
const usPath = (w: number) =>
  `M3.4 1.6H${w - 3.4}C${w - 3.4} 3.6 ${w - 1.4} 4.6 ${w - 1.4} 4.6C${w - 1.4} 14 ${w - 5.6} 20.2 ${w / 2} 24.6C5.6 20.2 1.4 14 1.4 4.6C1.4 4.6 3.4 3.6 3.4 1.6Z`;

/**
 * A US route marker drawn from the road code: blue-and-red Interstate shield, black-on-white
 * US route shield, oval state route, or a plain sign plate for anything else.
 */
export default function Shield({ code, height = 20 }: { code: string; height?: number }) {
  const road = parseRoad(code);
  if (road.kind === 'other') {
    return (
      <span
        className="inline-flex shrink-0 items-center rounded-[3px] border-[1.5px] px-1 text-[10px] font-extrabold leading-[14px]"
        style={{ borderColor: INK, background: '#fff', color: INK }}
        title={road.label}
      >
        {road.num}
      </span>
    );
  }
  const digits = road.num.length;
  const w = digits >= 3 ? 31 : 26;
  const fontSize = digits >= 3 ? 9 : 10.5;
  const width = (height * w) / 26;
  const id = `clip-${road.kind}-${road.num}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${w} 26`} role="img" aria-label={road.label} className="shrink-0">
      <title>{road.label}</title>
      {road.kind === 'interstate' && (
        <>
          <defs>
            <clipPath id={id}>
              <path d={interstatePath(w)} />
            </clipPath>
          </defs>
          <path d={interstatePath(w)} fill="#fff" stroke={INK} strokeWidth="2.4" />
          <g clipPath={`url(#${id})`}>
            <rect x="0" y="0" width={w} height="26" fill="#003F87" />
            <rect x="0" y="0" width={w} height="8.4" fill="#C8102E" />
          </g>
          <path d={interstatePath(w)} fill="none" stroke="#fff" strokeWidth="1.1" />
          <text x={w / 2} y="18.6" textAnchor="middle" fontSize={fontSize} fontWeight="800" fill="#fff" fontFamily="Overpass, sans-serif">
            {road.num}
          </text>
        </>
      )}
      {road.kind === 'us' && (
        <>
          <path d={usPath(w)} fill="#fff" stroke={INK} strokeWidth="1.8" />
          <text x={w / 2} y="16.6" textAnchor="middle" fontSize={fontSize} fontWeight="800" fill={INK} fontFamily="Overpass, sans-serif">
            {road.num}
          </text>
        </>
      )}
      {road.kind === 'state' && (
        <>
          <ellipse cx={w / 2} cy="13" rx={w / 2 - 1.4} ry="10.6" fill="#fff" stroke={INK} strokeWidth="1.8" />
          <text x={w / 2} y="16.8" textAnchor="middle" fontSize={fontSize} fontWeight="800" fill={INK} fontFamily="Overpass, sans-serif">
            {road.num}
          </text>
        </>
      )}
    </svg>
  );
}
