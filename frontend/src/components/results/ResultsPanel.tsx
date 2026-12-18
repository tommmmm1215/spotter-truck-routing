import { ArrowRight, Pencil } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { fmtLocal } from '../../lib/format';
import type { Analysis } from '../../types';
import type { CheckpointRef } from '../map/MapView';
import AdvisoryCard from './AdvisoryCard';
import CheckpointList from './CheckpointList';
import RouteDetails from './RouteDetails';
import RouteRow from './RouteRow';
import Sep from '../ui/Sep';

interface Props {
  analysis: Analysis;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onHoverCheckpoint: (ref: CheckpointRef | null) => void;
  onLocateCheckpoint: (ref: CheckpointRef) => void;
  onEdit: () => void;
  onOpenTable: () => void;
}

const city = (label: string) => label.split(',')[0];

function ResultsPanel({ analysis, selectedRouteId, onSelectRoute, onHoverCheckpoint, onLocateCheckpoint, onEdit, onOpenTable }: Props) {
  const selected = analysis.routes.find((r) => r.id === selectedRouteId) ?? analysis.routes[0];
  const q = analysis.query;
  const hazards = selected.checkpoints.filter((cp) => (cp.risk?.final_risk_tier ?? 0) >= 1 || cp.risk == null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [selected.id]);
  const list = showAll ? selected.checkpoints : hazards;

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <header className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="line-clamp-2 pt-0.5 text-[16px] font-black uppercase leading-[1.15] tracking-[0.03em]" title={`${q.origin.label} → ${q.destination.label}`}>
            {city(q.origin.label)} → {city(q.destination.label)}
          </h2>
          <div className="num truncate text-[11px] font-semibold text-ink-3">
            {q.load_weight_lb.toLocaleString()} lb<Sep />every {q.checkpoint_interval_miles} mi<Sep />{fmtLocal(q.departure_utc)}
          </div>
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="flex shrink-0 items-center gap-1.5 rounded-md border-[1.5px] border-line px-2.5 pb-1 pt-1.5 text-[11px] font-extrabold uppercase tracking-[0.05em] text-ink-2 transition hover:border-ink hover:text-ink"
        >
          <Pencil size={12} /> Edit
        </button>
      </header>

      <div className="px-4">
        <AdvisoryCard advisory={analysis.advisory} notice={analysis.notice} />
      </div>

      <section className="space-y-2 px-4 pt-3" aria-label="Route options">
        {analysis.routes.map((r) => (
          <RouteRow key={r.id} route={r} selected={r.id === selected.id} onSelect={onSelectRoute} />
        ))}
      </section>

      <section className="mx-4 mt-4 border-t border-line pt-3" aria-label={`Route #${selected.rank} details`}>
        <h3 className="mb-2 flex items-center gap-2 text-[12px] font-black uppercase tracking-[0.06em]">
          <span className="num flex h-5 w-5 items-center justify-center rounded-[3px] pt-0.5 text-[11px] text-white" style={{ background: `var(--route-${selected.rank})` }}>
            {selected.rank}
          </span>
          Route {selected.rank} details
        </h3>
        <RouteDetails route={selected} rules={analysis.rules} />
      </section>

      <section className="mx-4 mt-4 border-t border-line pb-4 pt-3" aria-label="Checkpoints">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="text-[12px] font-black uppercase tracking-[0.06em]">{showAll ? 'All checkpoints' : 'Checkpoints to watch'}</h3>
          <button type="button" className="num text-[11px] font-bold text-accent-text underline-offset-2 hover:underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? (hazards.length ? `Only Moderate+ (${hazards.length})` : 'Hide') : `Show all ${selected.checkpoints.length}`}
          </button>
        </div>
        {!showAll && hazards.length === 0 && <p className="mb-1 text-[11px] text-ink-3">None: every checkpoint is Low at the truck's ETA.</p>}
        <CheckpointList route={selected} items={list} onHover={onHoverCheckpoint} onLocate={onLocateCheckpoint} />
        <button type="button" onClick={onOpenTable} className="mt-2 flex items-center gap-1 text-[11px] font-bold text-ink-2 underline-offset-2 hover:text-ink hover:underline">
          Full weather table for all routes <ArrowRight size={12} />
        </button>
      </section>
    </div>
  );
}

export default memo(ResultsPanel);
