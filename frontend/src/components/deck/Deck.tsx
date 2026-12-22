import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import { memo, useState } from 'react';
import { EXAMPLES, type Example } from '../../lib/trip';
import type { Advisory, Analysis, RouteResult, Tier } from '../../types';
import { TierGlyph } from '../ui/TierBadge';
import Roads from './Roads';

export type View = 'map' | 'table';

const ADVISORY_TIER: Record<Advisory['level'], Tier | null> = { clear: 0, caution: 1, severe: 3, no_travel: 4, unknown: null };

const toolBtn = 'num flex h-7 items-center gap-1 whitespace-nowrap rounded-[3px] px-2.5 text-xs font-semibold transition-colors';
const toolState = (on: boolean) => (on ? 'bg-ink text-panel' : 'text-ink-2 hover:bg-hover hover:text-ink');

/** Before the first result: what the tool does and three trips that run in one click. */
function Start({ onExample }: { onExample: (example: Example) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3 px-5 py-4">
      <h1 className="wide max-w-[560px] text-[22px] font-extrabold leading-[1.12] tracking-[-0.03em]">
        See the weather your truck will actually meet, on three routes.
      </h1>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((ex) => (
          <button
            key={ex.name}
            type="button"
            onClick={() => onExample(ex)}
            className="group flex h-9 items-center gap-2 rounded-[3px] bg-input px-3 text-[13px] font-semibold transition-colors hover:bg-hover"
          >
            {ex.name}
            <ArrowRight size={13} className="text-accent transition-transform group-hover:translate-x-0.5" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Three roads still being driven: the centre lines run until the analysis lands. */
function Driving() {
  return (
    <div className="px-5 py-4" role="status">
      <p className="mb-3 text-[13px] font-semibold">Finding routes and reading the forecast along each one…</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="lane-run mb-2.5 h-[3px]" style={{ animationDuration: `${0.7 + i * 0.18}s` }} />
      ))}
    </div>
  );
}

interface Props {
  analysis: Analysis | null;
  selected: RouteResult | null;
  onSelectRoute: (id: string) => void;
  loading: boolean;
  error: string | null;
  onExample: (example: Example) => void;
  view: View;
  onView: (view: View) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
}

/** The asphalt under the map: the verdict in words, then every route as a straightened road. */
function Deck({ analysis, selected, onSelectRoute, loading, error, onExample, view, onView, drawerOpen, onToggleDrawer }: Props) {
  const [compact, setCompact] = useState(false);

  const alert = error && (
    <div role="alert" className="flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold" style={{ color: 'var(--tier-3-text)' }}>
      <TierGlyph tier={3} size={11} /> {error}
    </div>
  );

  if (!analysis || !selected || loading) {
    return (
      <section data-theme="dark" className="deck shrink-0">
        {alert}
        {loading ? <Driving /> : <Start onExample={onExample} />}
      </section>
    );
  }

  const { advisory, notice } = analysis;
  const why = selected.recommended
    ? [advisory.message, selected.recommendation_reason]
    : [`Route ${selected.rank}:`, selected.recommendation_reason ?? `ranked #${selected.rank} of ${analysis.routes.length}.`];
  const explanation = [...why, notice].filter(Boolean).join(' ');
  const compactLabel = compact ? 'Show every route' : 'Show only the selected route';

  return (
    <section data-theme="dark" className="deck shrink-0" aria-label="Route comparison">
      {alert}
      <div className="flex h-10 items-center gap-3 pl-4 pr-2">
        <TierGlyph tier={ADVISORY_TIER[advisory.level]} size={15} />
        <h1 className="wide shrink-0 text-[15px] font-extrabold tracking-[-0.02em]">{advisory.title}</h1>
        <p className="num min-w-0 flex-1 truncate text-[13px] text-ink-2" title={explanation}>
          {explanation}
        </p>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={onToggleDrawer} aria-pressed={drawerOpen} className={`${toolBtn} ${toolState(drawerOpen)}`}>
            Route {selected.rank} details
          </button>
          <button type="button" onClick={() => onView(view === 'table' ? 'map' : 'table')} aria-pressed={view === 'table'} className={`${toolBtn} ${toolState(view === 'table')}`}>
            All {analysis.routes.reduce((n, r) => n + r.checkpoints.length, 0)} checkpoints
          </button>
          <button type="button" onClick={() => setCompact((c) => !c)} className={`${toolBtn} ${toolState(false)}`} aria-label={compactLabel} title={compactLabel}>
            {compact ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>
      <Roads key={analysis.generated_at} analysis={analysis} routes={compact ? [selected] : analysis.routes} selectedRouteId={selected.id} onSelectRoute={onSelectRoute} />
    </section>
  );
}

export default memo(Deck);
