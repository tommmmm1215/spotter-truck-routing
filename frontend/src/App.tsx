import { useCallback, useMemo, useRef, useState } from 'react';
import CheckpointsTable from './components/checkpoints/CheckpointsTable';
import Deck, { type View } from './components/deck/Deck';
import HelpModal from './components/layout/HelpModal';
import TripBar from './components/layout/TripBar';
import MapKey from './components/map/MapKey';
import MapView, { type CheckpointRef, type Insets, type LayerToggles } from './components/map/MapView';
import RouteDrawer from './components/results/RouteDrawer';
import { useHealth } from './hooks/useHealth';
import { timeline } from './hooks/usePlayback';
import { useTheme } from './hooks/useTheme';
import { ApiError, api } from './lib/api';
import { asValue, initialTrip, toRequest, type Example, type Trip } from './lib/trip';
import type { Analysis, ItineraryLeg, Metric } from './types';

const EDGE = 12;
/** Width reserved on the right for the map's icon toolbar, so fitted routes never sit under it. */
const CONTROLS_W = 44;
/** Height of the map key in the bottom-left corner of the map. */
const KEY_H = 34;

/**
 * Layout: the trip on one line, the map across the full width, and the deck, where each route
 * is a straightened road. Route details open beside the map only when asked for.
 */
export default function App() {
  const { theme, setTheme } = useTheme();
  const { health, error: healthError } = useHealth();

  const [trip, setTrip] = useState<Trip>(initialTrip);
  const [view, setView] = useState<View>('map');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>('risk');
  const [layers, setLayers] = useState<LayerToggles>({ heatmap: true, checkpoints: true, alternatives: true });
  const [highlight, setHighlight] = useState<CheckpointRef | null>(null);
  const [focus, setFocus] = useState<(CheckpointRef & { nonce: number }) | null>(null);
  const [legFocus, setLegFocus] = useState<{ leg: ItineraryLeg; nonce: number } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const inflight = useRef<AbortController | null>(null);

  const analyze = useCallback(async (next: Trip) => {
    const req = toRequest(next);
    if (!req) return;
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const result = await api.analyze(req, ctrl.signal);
      timeline.set(0);
      setAnalysis(result);
      setSelectedRouteId(result.recommended_route_id);
      setHighlight(null);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const e = err as ApiError;
      const prefix = e.status === 504 ? 'Timed out' : e.status >= 500 ? 'Upstream problem' : e.status === 422 ? 'Not found' : 'Could not analyze';
      setError(`${prefix}: ${e.message}`);
    } finally {
      if (inflight.current === ctrl) setLoading(false);
    }
  }, []);

  const runExample = useCallback(
    (ex: Example) => {
      const next = { ...trip, origin: asValue(ex.origin), destination: asValue(ex.destination) };
      setTrip(next);
      analyze(next);
    },
    [trip, analyze],
  );

  const locate = useCallback((ref: CheckpointRef) => {
    setView('map');
    setSelectedRouteId(ref.routeId);
    setFocus({ ...ref, nonce: Date.now() });
  }, []);

  const insets: Insets = useMemo(
    () => ({ top: EDGE, left: EDGE, right: CONTROLS_W + EDGE, bottom: analysis ? KEY_H + EDGE : EDGE }),
    [analysis],
  );
  const selected = analysis?.routes.find((r) => r.id === selectedRouteId) ?? analysis?.routes[0] ?? null;
  const showDrawer = drawerOpen && view === 'map' && !!analysis;

  return (
    <div className="flex h-full flex-col">
      <TripBar
        trip={trip}
        onChange={setTrip}
        onSubmit={() => analyze(trip)}
        onExample={runExample}
        loading={loading}
        theme={theme}
        onTheme={setTheme}
        onHelp={() => setHelpOpen(true)}
        health={health}
        healthError={healthError}
      />

      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <section className="relative min-w-0 flex-1">
          <MapView
            theme={theme}
            analysis={analysis}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            metric={metric}
            layers={layers}
            onLayersChange={setLayers}
            highlight={highlight}
            focus={focus}
            legFocus={legFocus}
            insets={insets}
            layoutKey={showDrawer}
          />
          {analysis && layers.heatmap && <MapKey metric={metric} onMetricChange={setMetric} rules={analysis.rules} theme={theme} />}
        </section>
        {showDrawer && selected && (
          <RouteDrawer route={selected} rules={analysis.rules} onHoverCheckpoint={setHighlight} onLocateCheckpoint={locate} onLocateLeg={(leg) => setLegFocus({ leg, nonce: Date.now() })} onClose={() => setDrawerOpen(false)} />
        )}
        {view === 'table' && (
          <div className="absolute inset-0 z-20">
            <CheckpointsTable analysis={analysis} onLocate={locate} />
          </div>
        )}
      </main>

      <Deck
        analysis={analysis}
        selected={selected}
        onSelectRoute={setSelectedRouteId}
        loading={loading}
        error={error}
        onExample={runExample}
        view={view}
        onView={setView}
        drawerOpen={showDrawer}
        onToggleDrawer={() => {
          setView('map');
          setDrawerOpen(!showDrawer);
        }}
      />

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
