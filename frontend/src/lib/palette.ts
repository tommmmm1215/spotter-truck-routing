import type { Metric, Theme, Tier } from '../types';

/**
 * Colours that WebGL layers need as literals (CSS variables cannot reach MapLibre paint
 * properties). Keep these in sync with the tokens in index.css.
 */
export const PALETTE = {
  light: {
    route: ['#1E5BB8', '#9A5A1E', '#C2307A'],
    tier: ['#059669', '#CA8A04', '#EA580C', '#DC2626', '#991B1B'],
    unavailable: '#9CA3AF',
    casing: '#FFFFFF',
    halo: '#1A1D26',
    focus: '#1A1D26',
    land: '#F0F2F4',
    water: '#B4CAD9',
    border: '#8E9BAA',
    basemap: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  },
  dark: {
    route: ['#6F9DF5', '#D08C4C', '#EE6FAE'],
    tier: ['#34D399', '#FACC15', '#FB923C', '#EF4444', '#F43F5E'],
    unavailable: '#64748B',
    casing: '#14161C',
    halo: '#F0F2F6',
    focus: '#FFC629',
    land: '#2A2E39',
    water: '#171A22',
    border: '#5D6577',
    basemap: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  },
} as const satisfies Record<Theme, unknown>;

export const routeColor = (theme: Theme, rank: number) => PALETTE[theme].route[(rank - 1) % 3];
export const tierColor = (theme: Theme, tier: Tier | null | undefined) =>
  tier == null ? PALETTE[theme].unavailable : PALETTE[theme].tier[tier];

/**
 * Heatmap gradients, indexed by normalised score (0..1 = tier score / 4).
 * Each tier band [0.25k, 0.25(k+1)) holds one hue and only gains opacity toward its upper
 * edge, so a Moderate area never borrows the orange of High. Band edges sit on the rule
 * thresholds: 0.25 Moderate, 0.5 High, 0.75 Severe, 1.0 No Travel.
 */
type Stop = [number, string];
type Rgb = [number, number, number];

function banded(colors: [Rgb, Rgb, Rgb, Rgb, Rgb], alphas: [number, number][]): Stop[] {
  const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r},${g},${b},${a})`;
  const stops: Stop[] = [[0, rgba(colors[0], 0)]];
  for (let band = 0; band < 4; band++) {
    const [a0, a1] = alphas[band];
    stops.push([band * 0.25 + (band === 0 ? 0.04 : 0), rgba(colors[band], a0)]);
    stops.push([band * 0.25 + 0.245, rgba(colors[band], a1)]);
  }
  stops.push([1, rgba(colors[4], 0.9)]);
  return stops;
}

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ALPHA_LIGHT: [number, number][] = [[0.03, 0.16], [0.5, 0.62], [0.64, 0.74], [0.74, 0.84]];
const ALPHA_DARK: [number, number][] = [[0.03, 0.14], [0.46, 0.58], [0.6, 0.7], [0.7, 0.82]];

export const HEAT_GRADIENTS: Record<Theme, Record<Metric, Stop[]>> = {
  light: {
    risk: banded(PALETTE.light.tier.map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_LIGHT),
    wind: banded(['#7DD3FC', '#0EA5E9', '#4F46E5', '#9333EA', '#701A75'].map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_LIGHT),
    rain: banded(['#5EEAD4', '#14B8A6', '#0284C7', '#1D4ED8', '#1E1B69'].map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_LIGHT),
    snow: banded(['#A5B4FC', '#6366F1', '#7C3AED', '#A21CAF', '#4C1D95'].map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_LIGHT),
  },
  dark: {
    risk: banded(PALETTE.dark.tier.map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_DARK),
    wind: banded(['#7DD3FC', '#38BDF8', '#818CF8', '#C084FC', '#E879F9'].map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_DARK),
    rain: banded(['#5EEAD4', '#2DD4BF', '#38BDF8', '#60A5FA', '#A5B4FC'].map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_DARK),
    snow: banded(['#E0E7FF', '#C7D2FE', '#A78BFA', '#D8B4FE', '#FAE8FF'].map(hex) as [Rgb, Rgb, Rgb, Rgb, Rgb], ALPHA_DARK),
  },
};
