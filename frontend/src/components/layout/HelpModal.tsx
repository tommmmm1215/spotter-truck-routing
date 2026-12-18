import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import TierBadge from '../ui/TierBadge';

const ROWS = [
  { name: 'Wind (mph)', cells: ['< 25', '[25, 35)', '[35, 45)', '[45, 55)', '≥ 55'] },
  { name: 'Rain (in/hr)', cells: ['< 0.10', '[0.10, 0.25)', '[0.25, 0.50)', '[0.50, 1.00]', '> 1.00'] },
  { name: 'Snow (in/hr)', cells: ['< 0.5', '[0.5, 1.0)', '[1.0, 2.0)', '[2.0, 3.0]', '> 3.0'] },
];

/** Reference card for the official thresholds, load rules and ranking. */
export default function HelpModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    dialog.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        className="panel scroll-thin max-h-[88vh] w-full max-w-3xl overflow-y-auto p-6 outline-none"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 id="help-title" className="pt-0.5 text-lg font-black uppercase tracking-[0.04em]">
              How routes are scored
            </h2>
            <p className="text-sm text-ink-2">Every checkpoint uses the forecast for the hour the truck reaches it, not the weather at departure.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-ink-2 hover:bg-hover hover:text-ink" aria-label="Close help">
            <X size={18} />
          </button>
        </div>

        <h3 className="mb-2 text-[12px] font-black uppercase tracking-[0.06em]">Weather thresholds</h3>
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="num w-full text-left text-xs">
            <thead className="bg-input">
              <tr>
                <th className="px-3 py-2 font-semibold text-ink-2">Condition</th>
                {[0, 1, 2, 3, 4].map((t) => (
                  <th key={t} className="px-3 py-2">
                    <TierBadge tier={t as 0} size="xs" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.name} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{r.name}</td>
                  {r.cells.map((c) => (
                    <td key={c} className="px-3 py-2 text-ink-2">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-ink-3">
          Shared edges are half-open (the lower bound belongs to the higher tier); the brief's "&gt;1.00" and "&gt;3.0" keep 1.00 in/hr rain and 3.0 in/hr snow as Severe.
          The checkpoint tier is the worst of the three. Wind is the sustained 10 m wind; gusts are shown but never used.
        </p>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[12px] font-black uppercase tracking-[0.06em]">Load rules (sustained wind)</h3>
            <ul className="space-y-1.5 text-xs text-ink-2">
              <li><b className="text-ink">≥ 55 mph</b> → No Travel for any load</li>
              <li><b className="text-ink">45–54 mph</b> and load <b className="text-ink">&gt; 30,000 lb</b> → No Travel</li>
              <li><b className="text-ink">35–44 mph</b> and load <b className="text-ink">&gt; 40,000 lb</b> → Severe</li>
              <li>Load rules only raise a tier; the popup shows base → final.</li>
            </ul>
          </div>
          <div>
            <h3 className="mb-2 text-[12px] font-black uppercase tracking-[0.06em]">Recommendation order</h3>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-ink-2">
              <li>Any route without No Travel miles beats every route with them.</li>
              <li>Fewest Severe + No Travel miles (ties: fewer No Travel miles).</li>
              <li>Fewest High miles.</li>
              <li>Lowest mile-weighted average risk (0–4).</li>
              <li>Shortest drive time.</li>
            </ol>
          </div>
        </div>

        <h3 className="mb-2 mt-5 text-[12px] font-black uppercase tracking-[0.06em]">Data & timing</h3>
        <ul className="space-y-1.5 text-xs text-ink-2">
          <li>Routes: OSRM (3 alternatives requested; missing ones are built from lateral waypoints and de-duplicated by overlap).</li>
          <li>Weather: Open-Meteo hourly, mph and in/hr. Wind is interpolated to the ETA; rain and snow use the hourly bucket the ETA falls in.</li>
          <li>Each checkpoint owns the road halfway to its neighbours, so tier miles add up to the route distance.</li>
          <li>The heatmap blends hourly forecasts on a corridor grid in the browser; scrubbing makes no network requests.</li>
        </ul>
      </div>
    </div>
  );
}
