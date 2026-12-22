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
      className="absolute panel bottom-2 left-2 z-10 flex max-w-[calc(100%-290px)] flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1"
      role="group"
      aria-label="Corridor heatmap"
    >
      <span className="sr-only">Heatmap</span>
      <Segmented ariaLabel="Heatmap metric" size="sm" value={metric} onChange={onMetricChange} options={METRICS.map((m) => ({ value: m.id, label: m.label }))} />
      <Legend metric={metric} rules={rules} theme={theme} />
    </div>
  );
}

export default memo(MapKey);
