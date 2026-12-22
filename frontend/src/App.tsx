import { useCallback, useMemo, useRef, useState } from 'react';
import CheckpointsTable from './components/checkpoints/CheckpointsTable';
import HelpModal from './components/layout/HelpModal';
import Logbook from './components/logbook/Logbook';
import Navbar, { type Tab } from './components/layout/Navbar';
import MapKey from './components/map/MapKey';
import MapView, { type CheckpointRef, type Insets, type LayerToggles } from './components/map/MapView';
import ParamsPanel from './components/params/ParamsPanel';
import ResultsPanel from './components/results/ResultsPanel';
import { timeline } from './hooks/usePlayback';
import { useHealth } from './hooks/useHealth';
import { useTheme } from './hooks/useTheme';
import { ApiError, api } from './lib/api';
import type { Analysis, AnalyzeRequest, Metric } from './types';

/**
 * Layout: two columns (words on the left, pictures on the right) and two rows. The sidebar sits
 * above the log's route labels and the map above the log's hour grid, so the log's time axis
 * starts exactly where the map does. Panels are flush and ruled, not cards floating on the map.
 */
const COLUMN_W = 280;
const EDGE = 12;
/** Width reserved on the right for the map's icon toolbar, so fitted routes never sit under it. */
const CONTROLS_W = 48;
/** Height of the map key in the bottom-left corner of the map. */
const KEY_H = 92;

export default function App() {
  const { theme, setTheme } = useTheme();
  const { health, error: healthError } = useHealth();

  const [tab, setTab] = useState<Tab>('dispatch');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>('risk');
  const [layers, setLayers] = useState<LayerToggles>({ heatmap: true, checkpoints: true, alternatives: true });
  const [highlight, setHighlight] = useState<CheckpointRef | null>(null);
  const [focus, setFocus] = useState<(CheckpointRef & { nonce: number }) | null>(null);
  const [mapOnly, setMapOnly] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const inflight = useRef<AbortController | null>(null);

  const analyze = useCallback(async (req: AnalyzeRequest) => {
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
      setEditing(false);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const e = err as ApiError;
      const prefix = e.status === 504 ? 'Timed out' : e.status >= 500 ? 'Upstream problem' : e.status === 422 ? 'Not found' : 'Could not analyze';
      setError(`${prefix}: ${e.message}`);
    } finally {
      if (inflight.current === ctrl) setLoading(false);
    }
  }, []);

  const locate = useCallback((ref: CheckpointRef) => {
    setTab('dispatch');
    setSelectedRouteId(ref.routeId);
    setFocus({ ...ref, nonce: Date.now() });
  }, []);

  const showForm = editing || !analysis;
  const sidebarVisible = !mapOnly && tab === 'dispatch';
  const logVisible = sidebarVisible && !!analysis && !showForm;
  const insets: Insets = useMemo(
    () => ({ top: EDGE, left: EDGE, right: CONTROLS_W + EDGE, bottom: analysis ? KEY_H + EDGE * 2 : EDGE }),
    [analysis],
  );
  const checkpointCount = analysis?.routes.reduce((n, r) => n + r.checkpoints.length, 0) ?? 0;

  return (
    <div className="flex h-full flex-col">
      <Navbar
        tab={tab}
        onTab={setTab}
        checkpointCount={checkpointCount}
        theme={theme}
        onTheme={setTheme}
        mapOnly={mapOnly}
        onToggleMapOnly={() => setMapOnly((v) => !v)}
        onHelp={() => setHelpOpen(true)}
        health={health}
        healthError={healthError}
      />

      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className="grid h-full"
          style={{ gridTemplateColumns: `${sidebarVisible ? COLUMN_W : 0}px minmax(0, 1fr)`, gridTemplateRows: 'minmax(0, 1fr) auto' }}
        >
          <aside
            className={`dispatch-bg min-h-0 overflow-hidden bg-panel ${sidebarVisible ? 'border-r border-line' : ''}`}
            style={{ gridColumn: 1, gridRow: 1 }}
            aria-hidden={!sidebarVisible}
          >
            {/* The form stays mounted so its values survive a trip to the results view. */}
            <div className={showForm ? 'h-full' : 'hidden'}>
              <ParamsPanel loading={loading} error={error} onAnalyze={analyze} onBack={analysis ? () => setEditing(false) : undefined} />
            </div>
            {!showForm && analysis && (
              <ResultsPanel
                analysis={analysis}
                selectedRouteId={selectedRouteId}
                onHoverCheckpoint={setHighlight}
                onLocateCheckpoint={locate}
                onEdit={() => setEditing(true)}
                onOpenTable={() => setTab('checkpoints')}
              />
            )}
          </aside>

          <section className={`relative min-h-0${sidebarVisible ? ' map-edge' : ''}`} style={{ gridColumn: 2, gridRow: 1 }}>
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
              insets={insets}
            />
            {analysis && layers.heatmap && <MapKey metric={metric} onMetricChange={setMetric} rules={analysis.rules} theme={theme} />}
          </section>

          {logVisible && (
            <div style={{ gridColumn: '1 / -1', gridRow: 2 }}>
              <Logbook analysis={analysis} selectedRouteId={selectedRouteId} onSelectRoute={setSelectedRouteId} gutter={COLUMN_W} />
            </div>
          )}
        </div>

        {tab === 'checkpoints' && (
          <div className="absolute inset-0 z-20 bg-canvas">
            <CheckpointsTable analysis={analysis} onLocate={locate} />
          </div>
        )}
      </main>

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
