import { Pause, Play, RotateCcw } from 'lucide-react';
import { memo, useMemo, useRef, type KeyboardEvent, type MutableRefObject, type PointerEvent } from 'react';
import { MAX_HOUR, usePlayback, useTimelineHour } from '../../hooks/usePlayback';
import { fmtDuration, fmtMiles, fmtOffset, tzShort } from '../../lib/format';
import { roadsInName } from '../../lib/glyph';
import { checkpointAt } from '../../lib/risk';
import type { Analysis, RouteResult, Tier } from '../../types';
import Sep from '../ui/Sep';
import Shield from '../ui/Shield';
import TierBadge, { TierGlyph } from '../ui/TierBadge';

const HEAD_H = 34;
const ROW_H = 40;
const CLOCK_H = 18;
/** Horizontal room inside the time column: the lane key sits in it and the playhead never clips. */
const PAD = 16;
const LANE_INSET = 4; // px above and below the five tier lanes of a row
const HOURS = Array.from({ length: MAX_HOUR + 1 }, (_, h) => h);
const pct = (hour: number) => `${(hour / MAX_HOUR) * 100}%`;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

interface Span {
  from: number;
  to: number;
  tier: Tier | null;
}

/**
 * The hours each checkpoint "owns" (half-way to its neighbours, the same rule the backend uses
 * for miles and `checkpointAt` uses for the live readout), merged when consecutive tiers match.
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

/** Mile the truck has reached `seconds` after departure, interpolated between checkpoints. */
function mileAt(route: RouteResult, seconds: number): number {
  const cps = route.checkpoints;
  for (let i = 0; i < cps.length - 1; i++) {
    const a = cps[i];
    const b = cps[i + 1];
    if (seconds <= b.elapsed_seconds) {
      const f = (seconds - a.elapsed_seconds) / Math.max(b.elapsed_seconds - a.elapsed_seconds, 1);
      return a.milepost + (b.milepost - a.milepost) * clamp(f, 0, 1);
    }
  }
  return route.distance_miles;
}

const clockFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

/** Five tier lanes, No Travel on top, drawn like the duty-status rows of a driver's log. */
function Track({ route, selected }: { route: RouteResult; selected: boolean }) {
  const spans = useMemo(() => spansOf(route), [route]);
  const path = useMemo(() => {
    let d = '';
    let open = false;
    for (const s of spans) {
      if (s.tier == null) {
        open = false;
        continue;
      }
      const y = 4 - s.tier + 0.5;
      d += open ? `V${y}H${s.to}` : `M${s.from},${y}H${s.to}`;
      open = true;
    }
    return d;
  }, [spans]);
  const arrival = route.duration_seconds / 3600;

  return (
    <div className="absolute" style={{ left: PAD, right: PAD, top: LANE_INSET, bottom: LANE_INSET }}>
      <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${MAX_HOUR} 5`} preserveAspectRatio="none" aria-hidden>
        {[1, 2, 3, 4].map((y) => (
          <line key={y} x1={0} x2={MAX_HOUR} y1={y} y2={y} style={{ stroke: 'var(--panel-border)' }} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {HOURS.map((h) => (
          <line
            key={h}
            x1={h}
            x2={h}
            y1={0}
            y2={5}
            style={{ stroke: h % 6 === 0 ? 'var(--text-3)' : 'var(--panel-border)' }}
            strokeOpacity={h % 6 === 0 ? 0.45 : 1}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {spans.map((s, i) =>
          s.tier == null ? (
            <rect key={i} x={s.from} width={s.to - s.from} y={0} height={5} style={{ fill: 'var(--tier-na)' }} fillOpacity={0.3} />
          ) : (
            <rect key={i} x={s.from} width={s.to - s.from} y={4 - s.tier} height={1} style={{ fill: `var(--tier-${s.tier})` }} fillOpacity={selected ? 0.95 : 0.6} />
          ),
        )}
        <path d={path} fill="none" style={{ stroke: 'var(--text)' }} strokeWidth={selected ? 2 : 1.25} strokeOpacity={selected ? 1 : 0.7} vectorEffect="non-scaling-stroke" />
      </svg>
      {arrival < MAX_HOUR && (
        <>
          <div className="log-hatch absolute inset-y-0 right-0" style={{ left: pct(arrival) }} />
          <div className="absolute -inset-y-[3px] w-[2px] bg-ink" style={{ left: pct(arrival) }} />
          <span className="num absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-2 pt-0.5 text-[10px] font-black uppercase tracking-[0.06em] text-ink-2" style={{ left: pct(arrival) }}>
            Arrives {fmtOffset(Math.round(arrival * 10) / 10).toUpperCase()}
          </span>
        </>
      )}
    </div>
  );
}

/** The tier key for a row's lanes, sitting in the padding before +0H. */
function LaneKey() {
  return (
    <div className="absolute flex flex-col justify-around" style={{ left: 3, width: PAD - 6, top: LANE_INSET, bottom: LANE_INSET }} aria-hidden>
      {([4, 3, 2, 1, 0] as Tier[]).map((t) => (
        <span key={t} className="flex justify-center leading-none">
          <TierGlyph tier={t} size={6} />
        </span>
      ))}
    </div>
  );
}

/** What each truck is facing at the slider hour: where it is and the tier there. */
function LiveReadout({ route }: { route: RouteResult }) {
  const hour = useTimelineHour();
  const seconds = hour * 3600;
  if (seconds >= route.duration_seconds) {
    return <span className="w-[84px] shrink-0 self-center pr-2 text-right text-[10px] font-black uppercase tracking-[0.06em] text-ink-3">Arrived</span>;
  }
  const cp = checkpointAt(route.checkpoints, seconds);
  return (
    <span className="flex w-[84px] shrink-0 flex-col items-end justify-center gap-0.5 pr-2">
      <span className="num text-[10px] font-bold uppercase tracking-[0.04em] text-ink-3">Mile {Math.round(mileAt(route, seconds))}</span>
      <TierBadge tier={cp?.risk?.final_risk_tier ?? null} size="xs" />
    </span>
  );
}

function RouteLabel({ route, selected, onSelect, row }: { route: RouteResult; selected: boolean; onSelect: (id: string) => void; row: number }) {
  const roads = roadsInName(route.name);
  return (
    <button
      type="button"
      onClick={() => onSelect(route.id)}
      aria-pressed={selected}
      aria-label={`Route ${route.rank}, ${route.name}${route.recommended ? ', recommended' : ''}`}
      className={`flex items-stretch border-r border-t border-line text-left transition-colors ${selected ? 'bg-hover' : 'hover:bg-hover'}`}
      style={{ gridColumn: 1, gridRow: row, height: ROW_H }}
    >
      <span
        className="num flex w-7 shrink-0 items-center justify-center pt-0.5 text-[13px] font-black text-white"
        style={{ background: `var(--route-${route.rank})`, boxShadow: selected ? 'inset -3px 0 0 rgba(0,0,0,0.25)' : undefined }}
      >
        {route.rank}
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-2.5">
        <span className="flex min-w-0 items-center gap-1 overflow-hidden" title={route.name}>
          {roads.length ? roads.map((r) => <Shield key={r} code={r} height={16} />) : <span className="truncate text-[12px] font-bold">{route.name}</span>}
          {route.recommended && (
            <span className="ml-0.5 shrink-0 rounded-[3px] bg-accent px-1.5 pb-px pt-[3px] text-[9px] font-black uppercase tracking-[0.06em] text-accent-ink">Best</span>
          )}
        </span>
        <span className="num truncate text-[11px] font-semibold text-ink-2">
          {fmtMiles(route.distance_miles)}
          <Sep />
          {fmtDuration(route.duration_seconds)}
        </span>
      </span>
      <LiveReadout route={route} />
    </button>
  );
}

function HourReadout({ departure }: { departure: string }) {
  const hour = useTimelineHour();
  const when = new Date(new Date(departure).getTime() + hour * 3_600_000);
  return (
    <div className="num min-w-0 leading-none">
      <div className="pt-0.5 text-[17px] font-black">{fmtOffset(Math.round(hour * 4) / 4).toUpperCase()}</div>
      <div className="mt-0.5 truncate text-[10.5px] font-semibold uppercase text-ink-2">{clockFmt.format(when)}</div>
    </div>
  );
}

/** Pointer and keyboard scrubbing over the whole grid; the playhead line crosses every row. */
function Scrubber({ rows, onSeek, rowRefs, routes, onSelect }: {
  rows: number;
  onSeek: (hour: number) => void;
  rowRefs: MutableRefObject<(HTMLDivElement | null)[]>;
  routes: RouteResult[];
  onSelect: (id: string) => void;
}) {
  const hour = useTimelineHour();
  const box = useRef<HTMLDivElement>(null);

  const hourAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.round(clamp((clientX - r.left) / r.width, 0, 1) * MAX_HOUR * 4) / 4;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeek(hourAt(e.clientX));
    const i = rowRefs.current.findIndex((el) => {
      const r = el?.getBoundingClientRect();
      return r && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (i >= 0) onSelect(routes[i].id);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(hourAt(e.clientX));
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
      role="slider"
      tabIndex={0}
      aria-label="Forecast hour after departure"
      aria-valuemin={0}
      aria-valuemax={MAX_HOUR}
      aria-valuenow={hour}
      aria-valuetext={`plus ${hour.toFixed(2)} hours`}
      className="log-scrubber relative z-10 cursor-ew-resize touch-none"
      style={{ gridColumn: 2, gridRow: `1 / span ${rows}` }}
      onPointerDown={down}
      onPointerMove={move}
      onKeyDown={key}
    >
      <div ref={box} className="absolute inset-y-0" style={{ left: PAD, right: PAD }}>
        <div className="pointer-events-none absolute bottom-0 w-[2px] -translate-x-1/2 bg-ink" style={{ left: pct(hour), top: HEAD_H - 10 }} />
        <div
          className="pointer-events-none absolute h-[13px] w-[13px] -translate-x-1/2 rotate-45 border-2 border-[#17191C] bg-accent"
          style={{ left: pct(hour), top: HEAD_H - 16 }}
        />
      </div>
    </div>
  );
}

interface Props {
  analysis: Analysis;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  gutter: number;
}

/**
 * The trip log: one row per route over the 48 forecast hours, laid out like the grid of a
 * driver's logbook. Each row has five lanes (Low at the bottom, No Travel at the top) and a
 * line that steps to the tier the truck meets at every hour, so tier reads from position as
 * well as colour. The left column lines up with the sidebar and the hour axis with the map.
 */
function Logbook({ analysis, selectedRouteId, onSelectRoute, gutter }: Props) {
  const { playing, toggle, seek } = usePlayback();
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const routes = analysis.routes;
  const rows = routes.length + 2;
  const departure = new Date(analysis.query.departure_utc).getTime();

  return (
    <section
      aria-label="Trip log, 48 forecast hours"
      className="grid select-none border-t-2 border-ink bg-panel"
      style={{ gridTemplateColumns: `${gutter}px minmax(0, 1fr)`, gridTemplateRows: `${HEAD_H}px repeat(${routes.length}, ${ROW_H}px) ${CLOCK_H}px` }}
    >
      {/* Header: playback and the hour readout | the hour scale */}
      <div className="flex items-center gap-2 border-r border-line px-3" style={{ gridColumn: 1, gridRow: 1 }}>
        <button
          type="button"
          onClick={toggle}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-[#17191C] bg-accent text-accent-ink transition hover:bg-accent-hover"
          aria-label={playing ? 'Pause forecast' : 'Play forecast'}
        >
          {playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} className="ml-0.5" fill="currentColor" />}
        </button>
        <button
          type="button"
          onClick={() => seek(0)}
          className="-ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-2 transition hover:bg-hover hover:text-ink"
          aria-label="Back to departure"
          title="Back to +0h"
        >
          <RotateCcw size={12} />
        </button>
        <HourReadout departure={analysis.query.departure_utc} />
        <span className="ml-auto text-right text-[10px] font-black uppercase leading-tight tracking-[0.08em] text-ink-3">
          Trip log
          <br />
          <span className="font-bold tracking-[0.04em]">risk at the truck</span>
        </span>
      </div>
      <div className="relative" style={{ gridColumn: 2, gridRow: 1 }} aria-hidden>
        <div className="absolute inset-y-0" style={{ left: PAD, right: PAD }}>
          {HOURS.map((h) => (
            <div
              key={h}
              className={`absolute bottom-0 w-px ${h % 6 === 0 ? 'h-[7px] bg-ink-3' : 'h-[4px] bg-line'}`}
              style={{ left: pct(h) }}
            />
          ))}
          {HOURS.filter((h) => h % 6 === 0).map((h) => (
            <span
              key={h}
              className="num absolute top-[5px] text-[10px] font-black text-ink-2"
              style={{ left: pct(h), transform: h === 0 ? 'none' : h === MAX_HOUR ? 'translateX(-100%)' : 'translateX(-50%)' }}
            >
              +{h}H
            </span>
          ))}
        </div>
      </div>

      {routes.map((r, i) => {
        const selected = r.id === selectedRouteId;
        return (
          <RouteRowCells key={r.id} route={r} row={i + 2} selected={selected} onSelect={onSelectRoute} trackRef={(el) => (rowRefs.current[i] = el)} />
        );
      })}

      {/* Local clock under the axis, so +6H also reads as a time of day. */}
      <div className="flex items-center border-r border-t border-line px-3 text-[9.5px] font-black uppercase tracking-[0.08em] text-ink-3" style={{ gridColumn: 1, gridRow: rows }}>
        Local time {tzShort(new Date(departure))}
      </div>
      <div className="relative border-t border-line" style={{ gridColumn: 2, gridRow: rows }} aria-hidden>
        <div className="absolute inset-y-0" style={{ left: PAD, right: PAD }}>
          {HOURS.filter((h) => h % 6 === 0).map((h) => (
            <span
              key={h}
              className="num absolute top-[3px] whitespace-nowrap text-[9.5px] font-semibold uppercase text-ink-3"
              style={{ left: pct(h), transform: h === 0 ? 'none' : h === MAX_HOUR ? 'translateX(-100%)' : 'translateX(-50%)' }}
            >
              {clockFmt.format(departure + h * 3_600_000)}
            </span>
          ))}
        </div>
      </div>

      <Scrubber rows={rows} onSeek={seek} rowRefs={rowRefs} routes={routes} onSelect={onSelectRoute} />
    </section>
  );
}

const RouteRowCells = memo(function RouteRowCells({ route, row, selected, onSelect, trackRef }: {
  route: RouteResult;
  row: number;
  selected: boolean;
  onSelect: (id: string) => void;
  trackRef: (el: HTMLDivElement | null) => void;
}) {
  return (
    <>
      <RouteLabel route={route} selected={selected} onSelect={onSelect} row={row} />
      <div ref={trackRef} className={`relative border-t border-line ${selected ? 'bg-hover' : ''}`} style={{ gridColumn: 2, gridRow: row }}>
        <LaneKey />
        <Track route={route} selected={selected} />
      </div>
    </>
  );
});

export default memo(Logbook);
