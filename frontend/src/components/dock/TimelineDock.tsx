import { Pause, Play, RotateCcw } from 'lucide-react';
import { memo, useMemo, type CSSProperties } from 'react';
import { MAX_HOUR, usePlayback, useTimelineHour } from '../../hooks/usePlayback';
import { fmtLocal, fmtOffset } from '../../lib/format';
import { METRICS } from '../../lib/risk';
import type { Analysis, Metric, RouteResult, Theme } from '../../types';
import Segmented from '../ui/Segmented';
import Legend from './Legend';

const TICKS = [0, 12, 24, 36, 48];
/** Half the slider thumb width: the thumb centre travels from THUMB/2 to width − THUMB/2. */
const INSET = 10;
const at = (hour: number) => `calc(${INSET}px + (100% - ${INSET * 2}px) * ${hour / MAX_HOUR})`;

/**
 * The slider track is drawn as a road (asphalt, dashed yellow centre line). Its lower edge line
 * carries the selected truck's exposure: each checkpoint's tier from its ETA to the next one,
 * so dragging the thumb reads like driving the trip. A white bar across the road marks arrival.
 */
function ExposureTrack({ route }: { route: RouteResult | undefined }) {
  const spans = useMemo(() => {
    if (!route) return [];
    const cps = route.checkpoints;
    const out: { from: number; to: number; color: string }[] = [];
    for (let i = 0; i < cps.length; i++) {
      const from = cps[i].elapsed_seconds / 3600;
      if (from >= MAX_HOUR) break;
      const to = i + 1 < cps.length ? Math.min(cps[i + 1].elapsed_seconds / 3600, MAX_HOUR) : from;
      if (to <= from) continue;
      const tier = cps[i].risk?.final_risk_tier;
      out.push({ from, to, color: tier == null ? 'var(--tier-na)' : `var(--tier-${tier})` });
    }
    return out;
  }, [route]);
  const arrival = route ? route.duration_seconds / 3600 : null;

  return (
    <div className="road pointer-events-none absolute inset-x-0 top-[4px] h-[14px] overflow-hidden rounded-[3px]" aria-hidden>
      {spans.map((s, i) => (
        <div
          key={i}
          className="absolute bottom-0 h-[3px]"
          style={{ left: at(s.from), width: `calc((100% - ${INSET * 2}px) * ${(s.to - s.from) / MAX_HOUR} + 1px)`, background: s.color }}
        />
      ))}
      {arrival != null && arrival < MAX_HOUR && <div className="absolute inset-y-0 w-[3px] bg-white" style={{ left: at(arrival) }} />}
    </div>
  );
}

function HourReadout({ departure, route }: { departure: string; route: RouteResult | undefined }) {
  const hour = useTimelineHour();
  const when = new Date(new Date(departure).getTime() + hour * 3_600_000);
  const arrived = route && hour * 3600 >= route.duration_seconds;
  return (
    <div className="num w-[132px] shrink-0 leading-tight">
      <div className="flex items-baseline gap-1.5">
        <span className="text-[19px] font-black uppercase">{fmtOffset(Math.round(hour * 4) / 4).toUpperCase()}</span>
        {arrived && <span className="text-[10px] font-black uppercase tracking-[0.06em] text-ink-3">Arrived</span>}
      </div>
      <div className="truncate text-[11px] font-semibold text-ink-2">{fmtLocal(when)}</div>
    </div>
  );
}

function Slider({ onSeek, route }: { onSeek: (hour: number) => void; route: RouteResult | undefined }) {
  const hour = useTimelineHour();
  return (
    <div className="relative min-w-0 flex-1" title={route ? `Route #${route.rank}: risk the truck meets at each hour` : undefined}>
      <ExposureTrack route={route} />
      <input
        type="range"
        className="timeline relative w-full"
        min={0}
        max={MAX_HOUR}
        step={0.25}
        value={hour}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Forecast hour after departure"
        aria-valuetext={`plus ${hour.toFixed(1)} hours`}
      />
      <div className="num relative h-3 text-[10px] font-bold text-ink-3">
        {TICKS.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: at(t) }}>
            +{t}H
          </span>
        ))}
      </div>
    </div>
  );
}

interface Props {
  analysis: Analysis;
  selectedRouteId: string | null;
  metric: Metric;
  onMetricChange: (m: Metric) => void;
  theme: Theme;
  style: CSSProperties;
}

/**
 * One row: playback, the forecast hour, the slider (whose track is the selected truck's
 * exposure), and what the corridor heatmap is showing with its scale.
 */
function TimelineDock({ analysis, selectedRouteId, metric, onMetricChange, theme, style }: Props) {
  const { playing, toggle, seek } = usePlayback();
  const route = analysis.routes.find((r) => r.id === selectedRouteId);

  return (
    <div className="panel absolute z-10 flex items-center gap-3 px-3 transition-[left] duration-300" style={style}>
      <button
        type="button"
        onClick={toggle}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-[#17191C] bg-accent text-accent-ink transition hover:bg-accent-hover"
        aria-label={playing ? 'Pause forecast' : 'Play forecast'}
      >
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} className="ml-0.5" fill="currentColor" />}
      </button>
      <button
        type="button"
        onClick={() => seek(0)}
        className="-ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-2 transition hover:bg-hover hover:text-ink"
        aria-label="Back to departure"
        title="Back to +0h"
      >
        <RotateCcw size={13} />
      </button>
      <HourReadout departure={analysis.query.departure_utc} route={route} />
      <Slider onSeek={seek} route={route} />
      <div className="flex w-[300px] shrink-0 flex-col gap-1.5 border-l border-line pl-3" aria-label="Corridor heatmap">
        <Segmented ariaLabel="Heatmap metric" size="sm" stretch value={metric} onChange={onMetricChange} options={METRICS.map((m) => ({ value: m.id, label: m.label }))} />
        <Legend metric={metric} rules={analysis.rules} theme={theme} />
      </div>
    </div>
  );
}

export default memo(TimelineDock);
