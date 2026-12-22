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

/** The map's key: one strip along the bottom edge, so it costs the map a line instead of a corner. */
function MapKey({ metric, onMetricChange, rules, theme }: Props) {
  return (
    <div
      className="absolute bottom-2 left-2 z-10 flex max-w-[calc(100%-290px)] flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-panel py-1 pl-2.5 pr-3"
      role="group"
      aria-label="Corridor heatmap"
    >
      <span className="pt-0.5 text-[10px] font-black uppercase tracking-[0.06em] text-ink-2">Heatmap</span>
      <Segmented ariaLabel="Heatmap metric" size="sm" value={metric} onChange={onMetricChange} options={METRICS.map((m) => ({ value: m.id, label: m.label }))} />
      <Legend metric={metric} rules={rules} theme={theme} />
    </div>
  );
}

export default memo(MapKey);
