import { useCallback, useMemo, useRef, useState } from 'react';
import CheckpointsTable from './components/checkpoints/CheckpointsTable';
import TimelineDock from './components/dock/TimelineDock';
import HelpModal from './components/layout/HelpModal';
import Navbar, { type Tab } from './components/layout/Navbar';
import MapView, { type CheckpointRef, type Insets, type LayerToggles } from './components/map/MapView';
import ParamsPanel from './components/params/ParamsPanel';
import ResultsPanel from './components/results/ResultsPanel';
import { timeline } from './hooks/usePlayback';
import { useHealth } from './hooks/useHealth';
import { useTheme } from './hooks/useTheme';
import { ApiError, api } from './lib/api';
import type { Analysis, AnalyzeRequest, Metric } from './types';

const GAP = 12;
const SIDEBAR_W = 344;
const DOCK_H = 70;
/** Width reserved on the right for the map's icon toolbar, so fitted routes never sit under it. */
const CONTROLS_W = 48;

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

  const sidebarVisible = !mapOnly && tab === 'dispatch';
  const left = sidebarVisible ? SIDEBAR_W + GAP * 2 : GAP;
  const insets: Insets = useMemo(
    () => ({ top: GAP, left, right: CONTROLS_W + GAP, bottom: analysis ? DOCK_H + GAP * 2 : GAP }),
    [left, analysis],
  );
  const checkpointCount = analysis?.routes.reduce((n, r) => n + r.checkpoints.length, 0) ?? 0;
  const showForm = editing || !analysis;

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

        <aside
          className="panel absolute z-10 overflow-hidden transition-transform duration-300"
          style={{ top: GAP, bottom: GAP, left: GAP, width: SIDEBAR_W, transform: sidebarVisible ? 'none' : `translateX(-${SIDEBAR_W + GAP * 2}px)` }}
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
              onSelectRoute={setSelectedRouteId}
              onHoverCheckpoint={setHighlight}
              onLocateCheckpoint={locate}
              onEdit={() => setEditing(true)}
              onOpenTable={() => setTab('checkpoints')}
            />
          )}
        </aside>

        {analysis && tab === 'dispatch' && (
          <TimelineDock
            analysis={analysis}
            selectedRouteId={selectedRouteId}
            metric={metric}
            onMetricChange={setMetric}
            theme={theme}
            style={{ left, right: GAP, bottom: GAP, height: DOCK_H }}
          />
        )}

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
