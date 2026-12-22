import { memo } from 'react';
import { METRICS } from '../../lib/risk';
import type { Metric, Rules, Theme } from '../../types';
import Segmented from '../ui/Segmented';
import Legend from './Legend';

interface Props {
  metric: Metric;
  onMetricChange: (m: Metric) => void;
  rules: Rules;
  theme: Theme;
}

/** The map's key, boxed in a corner like an atlas legend: what the corridor heatmap shows and its scale. */
function MapKey({ metric, onMetricChange, rules, theme }: Props) {
  return (
    <div className="absolute bottom-3 left-3 z-10 w-[260px] overflow-hidden rounded-md border-[1.5px] border-ink bg-panel" aria-label="Corridor heatmap">
      <div className="flex items-baseline justify-between bg-sign px-2 pb-1 pt-1 text-white" style={{ boxShadow: 'inset 0 0 0 1px var(--sign), inset 0 0 0 1.5px rgba(255,255,255,0.5)' }}>
        <span className="text-[10px] font-black uppercase tracking-[0.06em]">Corridor heatmap</span>
        <span className="text-[9px] font-semibold text-white/70">at the log hour</span>
      </div>
      <div className="px-2 pb-1.5 pt-1">
        <Segmented ariaLabel="Heatmap metric" size="sm" stretch value={metric} onChange={onMetricChange} options={METRICS.map((m) => ({ value: m.id, label: m.label }))} />
        <div className="mt-1.5">
          <Legend metric={metric} rules={rules} theme={theme} />
        </div>
      </div>
    </div>
  );
}

export default memo(MapKey);
