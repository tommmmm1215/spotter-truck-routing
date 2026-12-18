import type { Tier } from '../types';

/**
 * Risk tiers drawn as road-sign shapes, so a tier is never told apart by colour alone:
 * Low = round guide dot, Moderate / High / Severe = warning diamond, No Travel = stop octagon
 * with a bar. Returned as an SVG string so the same glyph serves React and map popups.
 */
export function tierGlyphSvg(tier: Tier | null | undefined, size = 11): string {
  const key = tier == null ? 'na' : tier;
  const fill = `var(--tier-${key})`;
  const svg = (body: string) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 12 12" aria-hidden="true" style="flex-shrink:0;display:block">${body}</svg>`;
  if (tier == null) return svg(`<circle cx="6" cy="6" r="4.6" fill="none" stroke="${fill}" stroke-width="1.6"/>`);
  if (tier === 0) return svg(`<circle cx="6" cy="6" r="5" fill="${fill}"/>`);
  if (tier === 4)
    return svg(
      `<polygon points="3.6,0.4 8.4,0.4 11.6,3.6 11.6,8.4 8.4,11.6 3.6,11.6 0.4,8.4 0.4,3.6" fill="${fill}"/>` +
        `<rect x="2.6" y="5" width="6.8" height="2" rx="0.5" fill="#fff"/>`,
    );
  return svg(`<polygon points="6,0.3 11.7,6 6,11.7 0.3,6" fill="${fill}"/>`);
}

export type RoadKind = 'interstate' | 'us' | 'state' | 'other';

/** "I-90" → interstate 90, "US-95" → US 95, "SR-26" / "WA-20" → state 26 / 20, else plain text. */
export function parseRoad(code: string): { kind: RoadKind; num: string; label: string } {
  const c = code.trim();
  let m = /^I-(\d{1,3})\b/i.exec(c);
  if (m) return { kind: 'interstate', num: m[1], label: `Interstate ${m[1]}` };
  m = /^US-(\d{1,3})\b/i.exec(c);
  if (m) return { kind: 'us', num: m[1], label: `US Route ${m[1]}` };
  m = /^([A-Z]{2})-(\d{1,4})\b/.exec(c);
  if (m) return { kind: 'state', num: m[2], label: `${m[1] === 'SR' ? 'State Route' : `${m[1]} Route`} ${m[2]}` };
  return { kind: 'other', num: c, label: c };
}

/** Road names from a route name such as "via I-90 / I-84". */
export function roadsInName(name: string): string[] {
  return name
    .replace(/^via\s+/i, '')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
}
