import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type MapMouseEvent } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { timeline } from '../../hooks/usePlayback';
import { PALETTE, routeColor, tierColor } from '../../lib/palette';
import { checkpointAt, heatWeight } from '../../lib/risk';
import type { Analysis, ItineraryLeg, Metric, Theme } from '../../types';
import { LYR, SRC, applyThemePaint, carryOverAppLayers, ensureIcon, heatColor, heatRadius, installLayers, tintBasemap } from './layers';
import Shield from '../ui/Shield';
import MapControls from './MapControls';
import { checkpointPopup, routePopup, truckCard } from './popup';

export interface LayerToggles {
  heatmap: boolean;
  checkpoints: boolean;
  alternatives: boolean;
}

export interface CheckpointRef {
  routeId: string;
  index: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Props {
  theme: Theme;
  analysis: Analysis | null;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  metric: Metric;
  layers: LayerToggles;
  onLayersChange: (next: LayerToggles) => void;
  highlight: CheckpointRef | null;
  focus: (CheckpointRef & { nonce: number }) | null;
  /** A stretch of the selected route to zoom to. */
  legFocus: { leg: ItineraryLeg; nonce: number } | null;
  insets: Insets;
  /** Changes when the map's box is resized on purpose, so the routes are fitted again. */
  layoutKey: boolean;
}

/** A stretch gets a shield on the map when it covers at least this share of the route. */
const SHIELD_MIN_SHARE = 0.06;
/** Distance of the icon toolbar from the map's top-right corner. */
const CONTROLS_EDGE = 12;
/** Room the truck card needs beside its marker (toolbar included) and above it. */
const TRUCK_CARD_ROOM = { right: 340, top: 64 };

const US_BOUNDS: LngLatBoundsLike = [
  [-124.8, 24.4],
  [-66.9, 49.4],
];

function boundsOf(analysis: Analysis): maplibregl.LngLatBounds {
  const b = new maplibregl.LngLatBounds();
  for (const r of analysis.routes) for (const c of r.geometry.coordinates) b.extend(c);
  return b;
}

/** Position along a route `seconds` after departure, using per-vertex elapsed times. */
function positionAt(coords: [number, number][], elapsed: number[], seconds: number): [number, number] {
  if (seconds <= 0) return coords[0];
  if (seconds >= elapsed[elapsed.length - 1]) return coords[coords.length - 1];
  let lo = 0;
  let hi = elapsed.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (elapsed[mid] <= seconds) lo = mid;
    else hi = mid;
  }
  const f = (seconds - elapsed[lo]) / Math.max(elapsed[hi] - elapsed[lo], 1e-6);
  return [coords[lo][0] + (coords[hi][0] - coords[lo][0]) * f, coords[lo][1] + (coords[hi][1] - coords[lo][1]) * f];
}

/** Whether a point lies on a line, within about a mile (degrees are close enough at this scale). */
function isOnLine([x, y]: [number, number], line: [number, number][]): boolean {
  const tolerance = 0.015;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const dx = line[i][0] - ax;
    const dy = line[i][1] - ay;
    const f = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
    if (Math.hypot(x - ax - f * dx, y - ay - f * dy) < tolerance) return true;
  }
  return false;
}

function markerEl(className: string, text: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return el;
}

export default function MapView(props: Props) {
  const { theme, analysis, selectedRouteId, metric, layers, highlight, focus, insets } = props;
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loaded = useRef(false);
  // Map callbacks and the effects below read props through this ref, so each effect lists only
  // the props that should trigger it (MapLibre handlers are registered once, at creation).
  const latest = useRef(props);
  latest.current = props;
  const hoverPopup = useRef<maplibregl.Popup | null>(null);
  const pinnedPopup = useRef<maplibregl.Popup | null>(null);
  const endpointMarkers = useRef<maplibregl.Marker[]>([]);
  const shieldMarkers = useRef<{ marker: maplibregl.Marker; root: Root }[]>([]);
  const truckMarker = useRef<maplibregl.Marker | null>(null);
  const truckCardKey = useRef('');
  const appliedTheme = useRef<Theme>(theme);
  const frameRef = useRef(0);

  // --------------------------------------------------------------- create once
  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: PALETTE[theme].basemap,
      bounds: US_BOUNDS,
      fitBoundsOptions: { padding: 40 },
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;

    const initialTheme = theme;
    map.on('load', () => {
      tintBasemap(map, appliedTheme.current);
      installLayers(map, appliedTheme.current);
      loaded.current = true;
      syncAll();
      // The theme may have been toggled while the first style was still loading.
      if (appliedTheme.current !== initialTheme) swapBasemap(appliedTheme.current);
    });
    map.on('styleimagemissing', (e) => {
      if (e.id === 'sr-prohibited') ensureIcon(map, appliedTheme.current);
    });

    // Checkpoint hover / click.
    hoverPopup.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '300px' });
    const findCheckpoint = (e: MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const f = e.features?.[0];
      const a = latest.current.analysis;
      if (!f || !a) return null;
      const route = a.routes.find((r) => r.id === f.properties.routeId);
      const cp = route?.checkpoints[f.properties.index as number];
      return route && cp ? { route, cp } : null;
    };
    map.on('mousemove', LYR.cpCircle, (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const hit = findCheckpoint(e);
      if (!hit) return;
      hoverPopup.current!.setLngLat([hit.cp.lon, hit.cp.lat]).setHTML(checkpointPopup(hit.cp, hit.route)).addTo(map);
    });
    map.on('mouseleave', LYR.cpCircle, () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.current!.remove();
    });
    map.on('click', LYR.cpCircle, (e) => {
      const hit = findCheckpoint(e);
      if (!hit) return;
      hoverPopup.current!.remove();
      openPinned(hit.route.id, hit.cp.index);
      latest.current.onSelectRoute(hit.route.id);
    });
    map.on('mousemove', LYR.routeLine, (e) => {
      map.getCanvas().style.cursor = 'pointer';
      // Checkpoint dots sit on the line and have their own popup.
      if (map.queryRenderedFeatures(e.point, { layers: [LYR.cpCircle] }).length) return;
      const route = latest.current.analysis?.routes.find((r) => r.id === e.features?.[0]?.properties.id);
      if (route) hoverPopup.current!.setLngLat(e.lngLat).setHTML(routePopup(route)).addTo(map);
    });
    map.on('mouseleave', LYR.routeLine, () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.current!.remove();
    });
    map.on('click', LYR.routeLine, (e) => {
      if (map.queryRenderedFeatures(e.point, { layers: [LYR.cpCircle] }).length) return;
      const id = e.features?.[0]?.properties.id;
      if (id) latest.current.onSelectRoute(id);
    });

    map.on('move', placeTruckCard);

    const unsubscribe = timeline.subscribe(scheduleTimeUpdate);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frameRef.current);
      map.remove();
      mapRef.current = null;
      loaded.current = false;
    };
  }, []);

  // --------------------------------------------------------------- data syncing
  function openPinned(routeId: string, index: number) {
    const map = mapRef.current;
    const a = latest.current.analysis;
    const route = a?.routes.find((r) => r.id === routeId);
    const cp = route?.checkpoints[index];
    if (!map || !route || !cp) return;
    pinnedPopup.current?.remove();
    pinnedPopup.current = new maplibregl.Popup({ offset: 12, maxWidth: '300px' })
      .setLngLat([cp.lon, cp.lat])
      .setHTML(checkpointPopup(cp, route))
      .addTo(map);
  }

  function syncRoutes() {
    const map = mapRef.current;
    const { analysis: a, selectedRouteId: sel, layers: lt } = latest.current;
    const t = appliedTheme.current;
    if (!map || !loaded.current) return;
    const routes = (a?.routes ?? []).filter((r) => lt.alternatives || r.id === sel);
    (map.getSource(SRC.routes) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: routes.map((r) => ({
        type: 'Feature',
        geometry: r.geometry,
        properties: { id: r.id, color: routeColor(t, r.rank), selected: r.id === sel, z: r.id === sel ? 10 : 5 - r.rank },
      })),
    });
    // Routes that share a road reach it at different hours, so their tiers can disagree. On the
    // selected route's road only its own checkpoints are drawn.
    const selectedLine = routes.find((r) => r.id === sel)?.geometry.coordinates;
    (map.getSource(SRC.checkpoints) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: lt.checkpoints
        ? routes.flatMap((r) =>
            r.checkpoints.filter((cp) => r.id === sel || !selectedLine || !isOnLine([cp.lon, cp.lat], selectedLine)).map((cp) => ({
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: [cp.lon, cp.lat] },
              properties: {
                routeId: r.id,
                index: cp.index,
                tier: cp.risk?.final_risk_tier ?? -1,
                color: tierColor(t, cp.risk?.final_risk_tier ?? null),
                selected: r.id === sel,
                z: (r.id === sel ? 10 : 0) + (cp.risk?.final_risk_tier ?? 0),
              },
            })),
          )
        : [],
    });
  }

  function syncEndpoints() {
    const map = mapRef.current;
    const a = latest.current.analysis;
    endpointMarkers.current.forEach((m) => m.remove());
    endpointMarkers.current = [];
    if (!map || !a) return;
    const make = (text: string, cls: string, lngLat: [number, number], title: string) => {
      const el = markerEl(cls, text);
      el.title = title;
      return new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(map);
    };
    const { origin, destination } = a.query;
    endpointMarkers.current = [
      make('A', 'endpoint endpoint-a', [origin.lon, origin.lat], origin.label),
      make('B', 'endpoint endpoint-b', [destination.lon, destination.lat], destination.label),
    ];
  }

  /** Road shields along the selected route, one per stretch long enough to carry it. */
  function syncShields() {
    const map = mapRef.current;
    const { analysis: a, selectedRouteId: sel } = latest.current;
    for (const { marker, root } of shieldMarkers.current) {
      marker.remove();
      setTimeout(() => root.unmount()); // React refuses to unmount a root while it is rendering
    }
    shieldMarkers.current = [];
    const route = a?.routes.find((r) => r.id === sel);
    if (!map || !route) return;
    shieldMarkers.current = route.itinerary
      .filter((leg) => /\d/.test(leg.road) && leg.end_mile - leg.start_mile >= SHIELD_MIN_SHARE * route.distance_miles)
      .map((leg) => {
        const el = markerEl('route-shield', '');
        const root = createRoot(el);
        root.render(<Shield code={leg.road} height={22} />);
        const at = positionAt(route.geometry.coordinates, route.geometry_elapsed_seconds, (leg.start_seconds + leg.end_seconds) / 2);
        return { root, marker: new maplibregl.Marker({ element: el, offset: [0, -20] }).setLngLat(at).addTo(map) };
      });
  }

  function syncHeatStatic() {
    const map = mapRef.current;
    const { analysis: a, metric: m, layers: lt } = latest.current;
    if (!map || !loaded.current) return;
    map.setLayoutProperty(LYR.heat, 'visibility', lt.heatmap && a ? 'visible' : 'none');
    map.setPaintProperty(LYR.heat, 'heatmap-color', heatColor(appliedTheme.current, m));
    if (a) {
      const lats = a.heatmap.points.features.map((f) => f.geometry.coordinates[1]);
      const midLat = lats.length ? lats.reduce((s, v) => s + v, 0) / lats.length : 39;
      map.setPaintProperty(LYR.heat, 'heatmap-radius', heatRadius(a.heatmap.spacing_miles, midLat));
    }
  }

  // Heatmap + truck position for the current forecast hour (no network, no React render).
  function scheduleTimeUpdate() {
    if (frameRef.current) return; // coalesce to one heatmap update per animation frame
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      updateForHour();
    });
  }

  function updateForHour() {
    const map = mapRef.current;
    const { analysis: a, metric: m, selectedRouteId: sel } = latest.current;
    if (!map || !loaded.current) return;
    const hour = timeline.get();
    const source = map.getSource(SRC.heat) as GeoJSONSource;
    if (!a) {
      source.setData({ type: 'FeatureCollection', features: [] });
      truckMarker.current?.remove();
      return;
    }
    if (latest.current.layers.heatmap) {
      // Blend the two surrounding hourly forecasts in memory; no network, ~300 points.
      const pos = Math.min(a.heatmap.departure_offset_hours + hour, a.heatmap.hours - 1);
      const features: GeoJSON.Feature[] = [];
      for (const f of a.heatmap.points.features) {
        const v = heatWeight(f.properties, m, pos, a.rules);
        if (v != null) features.push({ type: 'Feature', geometry: f.geometry, properties: { v } });
      }
      source.setData({ type: 'FeatureCollection', features });
    }

    const route = a.routes.find((r) => r.id === sel);
    if (route) {
      const lngLat = positionAt(route.geometry.coordinates, route.geometry_elapsed_seconds, hour * 3600);
      if (!truckMarker.current) {
        const el = markerEl('truck', '');
        el.appendChild(markerEl('truck-card', ''));
        truckMarker.current = new maplibregl.Marker({ element: el });
      }
      const el = truckMarker.current.getElement();
      el.style.setProperty('--route-color', routeColor(appliedTheme.current, route.rank));
      el.title = hour * 3600 >= route.duration_seconds ? 'Arrived' : `Truck position at +${hour.toFixed(1)}h`;
      // Rewrite the card only when the truck reaches another checkpoint (not every frame).
      const cp = checkpointAt(route.checkpoints, hour * 3600);
      const key = cp ? `${route.id}:${cp.index}` : '';
      if (key !== truckCardKey.current) {
        truckCardKey.current = key;
        (el.firstElementChild as HTMLElement).innerHTML = cp ? truckCard(cp) : '';
      }
      truckMarker.current.setLngLat(lngLat).addTo(map);
      placeTruckCard();
    } else {
      truckMarker.current?.remove();
    }
  }

  /** Put the truck card on whichever side of the marker has room for it. */
  function placeTruckCard() {
    const map = mapRef.current;
    const marker = truckMarker.current;
    if (!map || !marker) return;
    const { x, y } = map.project(marker.getLngLat());
    const { classList } = marker.getElement();
    classList.toggle('truck-flip', x > map.getContainer().clientWidth - TRUCK_CARD_ROOM.right);
    classList.toggle('truck-below', y < TRUCK_CARD_ROOM.top);
  }

  function syncFocus() {
    const map = mapRef.current;
    const { analysis: a, highlight: h } = latest.current;
    if (!map || !loaded.current) return;
    const cp = h && a?.routes.find((r) => r.id === h.routeId)?.checkpoints[h.index];
    (map.getSource(SRC.focus) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: cp ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [cp.lon, cp.lat] }, properties: {} }] : [],
    });
  }

  function fitAll(animate = true) {
    const map = mapRef.current;
    const { analysis: a, insets: pad } = latest.current;
    if (!map) return;
    // The trip log opens with the results and shrinks the map's grid cell in the same commit;
    // measure now rather than wait for the ResizeObserver, or the fit uses the old size.
    map.resize();
    const padding = { top: pad.top + 16, right: pad.right + 28, bottom: pad.bottom + 16, left: pad.left + 28 };
    if (a) map.fitBounds(boundsOf(a), { padding, duration: animate ? 700 : 0, maxZoom: 11 });
    else map.fitBounds(US_BOUNDS, { padding, duration: animate ? 700 : 0 });
  }

  function syncAll() {
    syncRoutes();
    syncEndpoints();
    syncHeatStatic();
    syncFocus();
    updateForHour();
  }

  // --------------------------------------------------------------- effects
  useEffect(() => {
    pinnedPopup.current?.remove();
    truckCardKey.current = ''; // route ids repeat across analyses
    syncRoutes();
    syncEndpoints();
    syncShields();
    syncHeatStatic();
    updateForHour();
    if (analysis) fitAll();
  }, [analysis]);

  useEffect(() => {
    syncRoutes();
    updateForHour();
  }, [selectedRouteId, layers.alternatives, layers.checkpoints]);

  useEffect(syncShields, [selectedRouteId]);

  useEffect(() => {
    const map = mapRef.current;
    const route = analysis?.routes.find((r) => r.id === selectedRouteId);
    if (!props.legFocus || !map || !route) return;
    const { start_seconds: from, end_seconds: to } = props.legFocus.leg;
    const b = new maplibregl.LngLatBounds();
    route.geometry.coordinates.forEach((c, i) => {
      const t = route.geometry_elapsed_seconds[i];
      if (t >= from && t <= to) b.extend(c);
    });
    if (b.isEmpty()) return;
    const padding = { top: insets.top + 40, right: insets.right + 28, bottom: insets.bottom + 28, left: insets.left + 28 };
    map.fitBounds(b, { padding, duration: 900, maxZoom: 13 });
  }, [props.legFocus]);

  useEffect(() => {
    syncHeatStatic();
    updateForHour();
  }, [metric, layers.heatmap]);

  useEffect(() => {
    if (analysis) fitAll();
  }, [props.layoutKey]);

  useEffect(syncFocus, [highlight]);

  useEffect(() => {
    if (!focus) return;
    const cp = analysis?.routes.find((r) => r.id === focus.routeId)?.checkpoints[focus.index];
    const map = mapRef.current;
    if (!cp || !map) return;
    map.flyTo({ center: [cp.lon, cp.lat], zoom: Math.max(map.getZoom(), 8), duration: 900, padding: insets });
    map.once('moveend', () => openPinned(focus.routeId, focus.index));
  }, [focus]);

  // Theme: swap only the basemap; app sources, layers and camera are preserved.
  function swapBasemap(next: Theme) {
    const map = mapRef.current;
    if (!map) return;
    // A diffed setStyle never fires style.load, which would skip the repaint below.
    map.setStyle(PALETTE[next].basemap, { diff: false, transformStyle: carryOverAppLayers });
    map.once('style.load', () => {
      tintBasemap(map, next);
      ensureIcon(map, next);
      installLayers(map, next); // no-op for carried layers, safety net otherwise
      applyThemePaint(map, next, latest.current.metric);
      syncAll();
    });
  }

  useEffect(() => {
    if (appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    if (loaded.current) swapBasemap(theme);
  }, [theme]);

  return (
    <>
      <div ref={container} className="absolute inset-0" aria-label="Route map" role="region" />
      <MapControls
        style={{ top: CONTROLS_EDGE, right: CONTROLS_EDGE }}
        layers={layers}
        onLayersChange={props.onLayersChange}
        onZoomIn={() => mapRef.current?.zoomIn()}
        onZoomOut={() => mapRef.current?.zoomOut()}
        onFit={() => fitAll()}
        canFit={!!analysis}
      />
    </>
  );
}
