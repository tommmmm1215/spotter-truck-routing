import { Pause, Play } from 'lucide-react';
import { memo, useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { MAX_HOUR, usePlayback, useTimelineHour } from '../../hooks/usePlayback';
import { fmtDuration, fmtMiles, fmtNum, fmtOffset, tzShort } from '../../lib/format';
import { roadsInName } from '../../lib/glyph';
import { tierOf } from '../../lib/risk';
import type { Analysis, RouteResult, Rules, Scale, Tier } from '../../types';
import Shield from '../ui/Shield';

const HEAD_H = 26;
const ROW_H = 33;
/** Half the road's width in px at each tier: the worse the weather, the wider the road. */
const HALF = [2, 4.5, 7, 9.5, 12] as const;
const HALF_NO_DATA = 2;
/** Hours over which the road widens at a tier change. */
const FLARE = 0.15;
const COLUMNS = '268px minmax(0, 1fr) 212px';
/** Past this hour the arrival label would run out of the grid. */
const LABEL_LIMIT = 40;

const TICKS = Array.from({ length: MAX_HOUR / 6 + 1 }, (_, i) => i * 6);
const pct = (hour: number) => `${(hour / MAX_HOUR) * 100}%`;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const clock = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

interface Span {
  from: number;
  to: number;
  tier: Tier | null;
}

/**
 * The hours each checkpoint "owns" (half-way to its neighbours, the same rule the backend uses
 * for miles and `checkpointAt` uses on the map), merged when consecutive tiers match.
 */
function spansOf(route: RouteResult): Span[] {
  const cps = route.checkpoints;
  const hoursOf = (i: number) => cps[i].elapsed_seconds / 3600;
  const out: Span[] = [];
  for (let i = 0; i < cps.length; i++) {
    const from = i === 0 ? 0 : (hoursOf(i - 1) + hoursOf(i)) / 2;
    if (from >= MAX_HOUR) break;
    const to = Math.min(i === cps.length - 1 ? route.duration_seconds / 3600 : (hoursOf(i) + hoursOf(i + 1)) / 2, MAX_HOUR);
    if (to <= from) continue;
    const tier = cps[i].risk?.final_risk_tier ?? null;
    const prev = out[out.length - 1];
    if (prev && prev.tier === tier) prev.to = to;
    else out.push({ from, to, tier });
  }
  return out;
}

const halfOf = (span: Span) => (span.tier == null ? HALF_NO_DATA : HALF[span.tier]);

/** Outline of one stretch; the wider of two neighbours tapers down to meet the narrower one. */
function outline(span: Span, prev: Span | undefined, next: Span | undefined): string {
  const h = halfOf(span);
  const start = prev ? Math.min(h, halfOf(prev)) : h;
  const end = next ? Math.min(h, halfOf(next)) : h;
  const { from, to } = span;
  const flare = Math.min(FLARE, (to - from) / 2);
  const mid = ROW_H / 2;
  return (
    `M${from},${mid - start}L${from + flare},${mid - h}H${to - flare}L${to},${mid - end}` +
    `V${mid + end}L${to - flare},${mid + h}H${from + flare}L${from},${mid + start}Z`
  );
}

function Road({ route, selected, order }: { route: RouteResult; selected: boolean; order: number }) {
  const spans = useMemo(() => spansOf(route), [route]);
  const arrival = route.duration_seconds / 3600;
  return (
    <>
      <svg className="road-in absolute inset-0 h-full w-full" style={{ animationDelay: `${order * 110}ms` }} viewBox={`0 0 ${MAX_HOUR} ${ROW_H}`} preserveAspectRatio="none" aria-hidden>
        <g opacity={selected ? 1 : 0.62}>
          {spans.map((s, i) => (
            <path key={s.from} d={outline(s, spans[i - 1], spans[i + 1])} style={{ fill: `var(--tier-${s.tier ?? 'na'})` }} />
          ))}
        </g>
      </svg>
      {arrival <= LABEL_LIMIT && (
        <span className="num absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-2.5 text-xs text-ink-2" style={{ left: pct(arrival) }}>
          arrives <b className="font-semibold text-ink">{clock.format(new Date(route.arrival_utc))}</b>
        </span>
      )}
    </>
  );
}

function RouteLabel({ route, selected, onSelect }: { route: RouteResult; selected: boolean; onSelect: (id: string) => void }) {
  const roads = roadsInName(route.name);
  return (
    <button
      type="button"
      onClick={() => onSelect(route.id)}
      aria-pressed={selected}
      aria-label={`Route ${route.rank}, ${route.name}, ${fmtDuration(route.duration_seconds)}, ${fmtMiles(route.distance_miles)}${route.recommended ? ', recommended' : ''}`}
      title={route.name}
      className={`num flex w-full items-center gap-2 pl-4 pr-3 text-left transition-colors ${selected ? 'bg-hover' : 'hover:bg-input'}`}
      style={{ height: ROW_H }}
    >
      <span className="wide w-3.5 shrink-0 text-[17px] font-extrabold" style={{ color: `var(--route-${route.rank})` }}>
        {route.rank}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {roads.slice(0, 2).map((r) => (
          <Shield key={r} code={r} height={19} />
        ))}
      </span>
      <span className="min-w-0 truncate text-xs text-ink-2">
        <b className="font-semibold text-ink">{fmtDuration(route.duration_seconds)}</b> {fmtMiles(route.distance_miles)}
      </span>
      {route.recommended && <span className="ml-auto shrink-0 text-xs font-bold text-accent">Best</span>}
    </button>
  );
}

/** Worst reading met on the route; it takes its tier's colour once it leaves Low. */
function Peak({ value, digits, scale }: { value: number | null; digits: number; scale: Scale }) {
  const tier = value == null ? null : tierOf(scale, value);
  return (
    <span className={tier ? 'font-bold' : 'text-ink-2'} style={tier ? { color: `var(--tier-${tier}-text)` } : undefined}>
      {fmtNum(value, digits)}
    </span>
  );
}

function Peaks({ route, rules, selected }: { route: RouteResult; rules: Rules; selected: boolean }) {
  const m = route.metrics;
  return (
    <div className={`num grid grid-cols-3 items-center pl-3 pr-4 text-right text-[13px] ${selected ? 'bg-hover' : ''}`} style={{ height: ROW_H }}>
      <Peak value={m.peak_wind_mph} digits={0} scale={rules.wind} />
      <Peak value={m.peak_rain_inhr} digits={2} scale={rules.rain} />
      <Peak value={m.peak_snow_inhr} digits={2} scale={rules.snow} />
    </div>
  );
}

function HourReadout({ departure }: { departure: number }) {
  const hour = useTimelineHour();
  const when = new Date(departure + hour * 3_600_000);
  return (
    <span className="num flex items-baseline gap-2 whitespace-nowrap">
      <span className="wide w-[62px] text-[15px] font-extrabold tracking-[-0.02em]">{fmtOffset(Math.round(hour * 4) / 4)}</span>
      <span className="text-xs text-ink-2">
        {clock.format(when)} {tzShort(when)}
      </span>
    </span>
  );
}

/** Pointer and keyboard scrubbing over the roads; the playhead crosses every one of them. */
function Scrubber({ routes, onSeek, onSelect }: { routes: RouteResult[]; onSeek: (hour: number) => void; onSelect: (id: string) => void }) {
  const hour = useTimelineHour();
  const box = useRef<HTMLDivElement>(null);

  const seekTo = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    onSeek(Math.round(clamp((clientX - r.left) / r.width, 0, 1) * MAX_HOUR * 4) / 4);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    seekTo(e.clientX);
    const row = Math.floor((e.clientY - box.current!.getBoundingClientRect().top - HEAD_H) / ROW_H);
    if (routes[row]) onSelect(routes[row].id);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) seekTo(e.clientX);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 6, PageDown: -6 }[e.key];
    if (step != null) onSeek(clamp(hour + step, 0, MAX_HOUR));
    else if (e.key === 'Home') onSeek(0);
    else if (e.key === 'End') onSeek(MAX_HOUR);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label="Forecast hour after departure"
      aria-valuemin={0}
      aria-valuemax={MAX_HOUR}
      aria-valuenow={hour}
      aria-valuetext={`plus ${hour.toFixed(2)} hours`}
      className="scrubber relative z-10 cursor-ew-resize touch-none"
      style={{ gridColumn: 2, gridRow: `1 / span ${routes.length + 1}` }}
      onPointerDown={down}
      onPointerMove={move}
      onKeyDown={key}
    >
      <div className="playhead" style={{ left: pct(hour), top: HEAD_H - 8 }} />
    </div>
  );
}

interface Props {
  analysis: Analysis;
  /** The routes to draw: all of them, or only the selected one in the compact deck. */
  routes: RouteResult[];
  selectedRouteId: string;
  onSelectRoute: (id: string) => void;
}

/**
 * Every route pulled straight over the 48 forecast hours. Colour gives the tier the truck meets
 * and width repeats it, so a bad stretch shows as a bulge before any number is read.
 */
function Roads({ analysis, routes, selectedRouteId, onSelectRoute }: Props) {
  const { playing, toggle, seek } = usePlayback();
  const departure = new Date(analysis.query.departure_utc).getTime();

  return (
    <div className="grid select-none pb-1.5" style={{ gridTemplateColumns: COLUMNS, gridTemplateRows: `${HEAD_H}px repeat(${routes.length}, ${ROW_H}px)` }}>
      <div className="flex items-center gap-2.5 pl-3" style={{ gridColumn: 1, gridRow: 1 }}>
        <button
          type="button"
          onClick={toggle}
          className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-colors hover:bg-accent-hover"
          aria-label={playing ? 'Pause forecast' : 'Play forecast'}
        >
          {playing ? <Pause size={11} fill="currentColor" /> : <Play size={11} className="ml-px" fill="currentColor" />}
        </button>
        <HourReadout departure={departure} />
      </div>
      <div className="relative" style={{ gridColumn: 2, gridRow: 1 }} aria-hidden>
        {TICKS.map((h) => (
          <span
            key={h}
            className={`num absolute top-[2px] whitespace-nowrap text-[11px] text-ink-3 ${h % 12 ? 'max-[1099px]:hidden' : ''}`}
            style={{ left: pct(h), transform: h === 0 ? 'none' : h === MAX_HOUR ? 'translateX(-100%)' : 'translateX(-50%)' }}
          >
            {clock.format(departure + h * 3_600_000)}
          </span>
        ))}
      </div>
      <div
        className="grid grid-cols-3 items-center whitespace-nowrap pl-3 pr-4 text-right text-[11px] text-ink-3"
        style={{ gridColumn: 3, gridRow: 1 }}
        title="Worst reading at the truck's ETA anywhere on the route"
      >
        <span>Wind mph</span>
        <span>Rain in/h</span>
        <span>Snow in/h</span>
      </div>

      {routes.map((r, i) => {
        const selected = r.id === selectedRouteId;
        return (
          <div key={r.id} className="contents">
            <div style={{ gridColumn: 1, gridRow: i + 2 }}>
              <RouteLabel route={r} selected={selected} onSelect={onSelectRoute} />
            </div>
            <div className={`relative ${selected ? 'bg-hover' : ''}`} style={{ gridColumn: 2, gridRow: i + 2 }}>
              {TICKS.slice(1, -1).map((h) => (
                <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: pct(h) }} />
              ))}
              <Road route={r} selected={selected} order={i} />
            </div>
            <div style={{ gridColumn: 3, gridRow: i + 2 }}>
              <Peaks route={r} rules={analysis.rules} selected={selected} />
            </div>
          </div>
        );
      })}

      <Scrubber routes={routes} onSeek={seek} onSelect={onSelectRoute} />
    </div>
  );
}

export default memo(Roads);
