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
    <div className="absolute bottom-3 left-3 z-10 w-[332px] rounded-md border-[1.5px] border-ink bg-panel px-2.5 pb-2 pt-2" aria-label="Corridor heatmap">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[10.5px] font-black uppercase tracking-[0.08em]">Corridor heatmap</span>
        <span className="text-[10px] font-semibold text-ink-3">at the log hour</span>
      </div>
      <Segmented ariaLabel="Heatmap metric" size="sm" stretch value={metric} onChange={onMetricChange} options={METRICS.map((m) => ({ value: m.id, label: m.label }))} />
      <div className="mt-1.5">
        <Legend metric={metric} rules={rules} theme={theme} />
      </div>
    </div>
  );
}

export default memo(MapKey);
