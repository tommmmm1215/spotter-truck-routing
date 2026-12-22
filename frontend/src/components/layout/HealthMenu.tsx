import { useEffect, useRef, useState } from 'react';
import type { Health } from '../../types';

const NAMES: Record<keyof Health['services'], string> = {
  osrm: 'OSRM routing',
  open_meteo: 'Open-Meteo forecast',
  geocoding: 'Geocoding',
};

const DOT = { ok: 'var(--tier-0)', degraded: 'var(--tier-1)', down: 'var(--tier-3)' } as const;

interface Props {
  health: Health | null;
  error: string | null;
}

/** Per-service status from /api/health/ (real requests to each upstream, cached 30 s). */
function HealthDetails({ health, error }: Props) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[13px] font-bold">Data sources</span>
        {health && <span className="num text-[11px] text-ink-3">checked {new Date(health.checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
      </div>
      {error && <div className="text-xs text-ink-2">{error}. Start it with <code className="font-mono">python manage.py runserver</code>.</div>}
      {!error &&
        (Object.keys(NAMES) as (keyof Health['services'])[]).map((key) => {
          const s = health?.services[key];
          return (
            <div key={key} className="flex items-center justify-between py-1 text-xs" title={s?.detail ?? undefined}>
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: s ? DOT[s.status] : 'var(--tier-na)' }} />
                {NAMES[key]}
                {s?.via_browser && <span className="text-ink-3">via browser</span>}
              </span>
              <span className="num text-ink-3">{s ? (s.status === 'ok' ? `${s.latency_ms} ms` : 'down') : '…'}</span>
            </div>
          );
        })}
    </div>
  );
}

/** Status light in the trip bar, with words only when something is wrong; click it for the per-service breakdown. */
export default function HealthMenu({ health, error }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const state = error ? 'down' : health?.status;
  const text = error ? 'Backend offline' : !health ? 'Checking…' : health.status === 'ok' ? 'Services live' : health.status === 'degraded' ? 'Degraded' : 'Services down';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={text}
        title={text}
        className="inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-[3px] px-2 text-xs font-semibold text-ink-2 transition-colors hover:bg-hover hover:text-ink"
      >
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: state ? DOT[state] : 'var(--tier-na)' }} />
        {state !== 'ok' && text}
      </button>
      {open && (
        <div className="panel absolute right-0 top-full z-30 mt-2 w-64 p-3 text-ink">
          <HealthDetails health={health} error={error} />
        </div>
      )}
    </div>
  );
}
