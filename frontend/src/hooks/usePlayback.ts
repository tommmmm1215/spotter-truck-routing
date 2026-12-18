import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export const MAX_HOUR = 48;
const HOURS_PER_SECOND = 4; // 48 h plays in 12 s

/**
 * The forecast hour (0..48, fractional) lives outside React state so that scrubbing or
 * playing at 60 fps re-renders only its subscribers (the dock label), while the map
 * subscribes imperatively and never re-renders at all.
 */
let current = 0;
const listeners = new Set<() => void>();

export const timeline = {
  get: () => current,
  set(hour: number) {
    const next = Math.min(Math.max(hour, 0), MAX_HOUR);
    if (next === current) return;
    current = next;
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export const useTimelineHour = () => useSyncExternalStore(timeline.subscribe, timeline.get);

/** Play / pause driven by requestAnimationFrame with real elapsed time. */
export function usePlayback() {
  const [playing, setPlaying] = useState(false);
  const frame = useRef<number>();

  useEffect(() => {
    if (!playing) return;
    let last: number | undefined;
    const tick = (now: number) => {
      const dt = last == null ? 0 : (now - last) / 1000;
      last = now;
      const next = timeline.get() + dt * HOURS_PER_SECOND;
      timeline.set(next);
      if (next >= MAX_HOUR) {
        setPlaying(false);
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [playing]);

  const toggle = useCallback(() => {
    if (!playing && timeline.get() >= MAX_HOUR) timeline.set(0);
    setPlaying(!playing);
  }, [playing]);

  const seek = useCallback((hour: number) => {
    setPlaying(false);
    timeline.set(hour);
  }, []);

  return { playing, toggle, seek };
}
