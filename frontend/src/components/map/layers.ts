import type { ExpressionSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { HEAT_GRADIENTS, PALETTE } from '../../lib/palette';
import type { Metric, Theme } from '../../types';

// Every app-owned source/layer id starts with this prefix so theme switches can carry them over.
const PREFIX = 'sr-';
export const SRC = {
  heat: 'sr-heat',
  routes: 'sr-routes',
  checkpoints: 'sr-checkpoints',
  focus: 'sr-focus',
} as const;
export const LYR = {
  heat: 'sr-heat-layer',
  routeCasing: 'sr-route-casing',
  routeLine: 'sr-route-line',
  cpCircle: 'sr-cp-circle',
  cpNoTravel: 'sr-cp-notravel',
  focusRing: 'sr-focus-ring',
} as const;
const NO_TRAVEL_ICON = 'sr-prohibited';

/** Line simplification in px (MapLibre's default 0.375 visibly cuts curves on long routes). */
const ROUTE_TOLERANCE = 0.05;

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * Heatmap kernel maths. MapLibre's kernel is a Gaussian with sigma = radius / 3.
 * Summed over a hex lattice with spacing s, interior density is
 *     weight * intensity * 0.3216 * (radius / s)^2
 * so with radius = 1.8 s and intensity = 1 / (0.3216 * 1.8^2) density equals the point
 * weight, and the colour ramp can be indexed by score directly.
 */
const RADIUS_TO_SPACING = 1.8;
const HEAT_INTENSITY = 1 / (0.3216 * RADIUS_TO_SPACING ** 2);

/** heatmap-radius expression that tracks the grid spacing (miles) at every zoom. */
export function heatRadius(spacingMiles: number, latitude: number): ExpressionSpecification {
  const metersPerPixelZ0 = 78271.517 * Math.cos((latitude * Math.PI) / 180); // 512 px tiles
  const r0 = (RADIUS_TO_SPACING * spacingMiles * 1609.344) / metersPerPixelZ0;
  return ['interpolate', ['exponential', 2], ['zoom'], 0, r0, 16, r0 * 2 ** 16];
}

export function heatColor(theme: Theme, metric: Metric): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['heatmap-density'],
    ...HEAT_GRADIENTS[theme][metric].flat(),
  ] as unknown as ExpressionSpecification;
}

/** A red "prohibited" sign drawn on a canvas, used on No Travel checkpoints. */
function prohibitedIcon(theme: Theme): ImageData {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.fillStyle = PALETTE[theme].casing;
  ctx.beginPath();
  ctx.arc(c, c, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE[theme].tier[4];
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c - 11, c - 11);
  ctx.lineTo(c + 11, c + 11);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

export function ensureIcon(map: MapLibreMap, theme: Theme) {
  if (map.hasImage(NO_TRAVEL_ICON)) map.removeImage(NO_TRAVEL_ICON);
  map.addImage(NO_TRAVEL_ICON, prohibitedIcon(theme), { pixelRatio: 2 });
}

function firstSymbolLayer(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
}

/** Tint the stock basemap: solid water and visible state lines, so it reads as a road atlas. */
export function tintBasemap(map: MapLibreMap, theme: Theme) {
  const p = PALETTE[theme];
  for (const layer of map.getStyle().layers) {
    if (layer.id.startsWith(PREFIX)) continue;
    if (layer.type === 'background') map.setPaintProperty(layer.id, 'background-color', p.land);
    else if (layer.type === 'fill' && /^water/.test(layer.id)) map.setPaintProperty(layer.id, 'fill-color', p.water);
    else if (layer.type === 'fill' && /^(landcover|landuse|park)/.test(layer.id)) map.setPaintProperty(layer.id, 'fill-opacity', 0);
    else if (layer.type === 'line' && /^boundary/.test(layer.id)) map.setPaintProperty(layer.id, 'line-color', p.border);
  }
}

/** Add app sources and layers once (idempotent). */
export function installLayers(map: MapLibreMap, theme: Theme) {
  for (const id of Object.values(SRC)) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY, tolerance: ROUTE_TOLERANCE });
  }
  ensureIcon(map, theme);
  const p = PALETTE[theme];

  if (!map.getLayer(LYR.heat)) {
    map.addLayer(
      {
        id: LYR.heat,
        type: 'heatmap',
        source: SRC.heat,
        paint: {
          'heatmap-weight': ['get', 'v'],
          'heatmap-intensity': HEAT_INTENSITY,
          'heatmap-radius': 30,
          'heatmap-color': heatColor(theme, 'risk'),
          'heatmap-opacity': 0.85,
        },
      },
      firstSymbolLayer(map), // under place labels so city names stay readable
    );
  }
  if (!map.getLayer(LYR.routeCasing)) {
    map.addLayer({
      id: LYR.routeCasing,
      type: 'line',
      source: SRC.routes,
      layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'z'] },
      paint: {
        'line-color': p.casing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['get', 'selected'], 7, 5], 10, ['case', ['get', 'selected'], 11, 8]],
        'line-opacity': ['case', ['get', 'selected'], 0.95, 0.7],
      },
    });
  }
  if (!map.getLayer(LYR.routeLine)) {
    map.addLayer({
      id: LYR.routeLine,
      type: 'line',
      source: SRC.routes,
      layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'z'] },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['get', 'selected'], 4.5, 3], 10, ['case', ['get', 'selected'], 7, 4.5]],
        'line-opacity': ['case', ['get', 'selected'], 1, 0.55],
      },
    });
  }
  if (!map.getLayer(LYR.cpCircle)) {
    map.addLayer({
      id: LYR.cpCircle,
      type: 'circle',
      source: SRC.checkpoints,
      layout: { 'circle-sort-key': ['get', 'z'] },
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['get', 'selected'], 2.5, 1.5], 7, ['case', ['get', 'selected'], 4.5, 2.5], 11, ['case', ['get', 'selected'], 8, 5]],
        'circle-stroke-color': p.casing,
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['get', 'selected'], 1, 0.5], 8, ['case', ['get', 'selected'], 2, 1]],
        'circle-opacity': ['case', ['get', 'selected'], 1, 0.75],
      },
    });
  }
  if (!map.getLayer(LYR.cpNoTravel)) {
    map.addLayer({
      id: LYR.cpNoTravel,
      type: 'symbol',
      source: SRC.checkpoints,
      filter: ['==', ['get', 'tier'], 4],
      layout: {
        'icon-image': NO_TRAVEL_ICON,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.45, 10, 0.75],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  }
  if (!map.getLayer(LYR.focusRing)) {
    map.addLayer({
      id: LYR.focusRing,
      type: 'circle',
      source: SRC.focus,
      paint: {
        'circle-radius': 14,
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-color': p.focus,
        'circle-stroke-width': 3,
      },
    });
  }
}

/** Repaint theme-dependent, non-data-driven properties. */
export function applyThemePaint(map: MapLibreMap, theme: Theme, metric: Metric) {
  const p = PALETTE[theme];
  map.setPaintProperty(LYR.routeCasing, 'line-color', p.casing);
  map.setPaintProperty(LYR.cpCircle, 'circle-stroke-color', p.casing);
  map.setPaintProperty(LYR.focusRing, 'circle-stroke-color', p.focus);
  map.setPaintProperty(LYR.heat, 'heatmap-color', heatColor(theme, metric));
}

/** setStyle transform that keeps app sources/layers (and their data) across basemap swaps. */
export function carryOverAppLayers(prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  if (!prev) return next;
  const sources = { ...next.sources };
  for (const [id, source] of Object.entries(prev.sources)) if (id.startsWith(PREFIX)) sources[id] = source;
  const app = prev.layers.filter((l) => l.id.startsWith(PREFIX));
  const heat = app.filter((l) => l.id === LYR.heat);
  const rest = app.filter((l) => l.id !== LYR.heat);
  const layers = [...next.layers];
  const symbolAt = layers.findIndex((l) => l.type === 'symbol');
  layers.splice(symbolAt < 0 ? layers.length : symbolAt, 0, ...heat);
  layers.push(...rest);
  return { ...next, sources, layers };
}
