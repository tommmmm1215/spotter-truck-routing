import { ArrowLeftRight, HelpCircle, Loader2, Moon, Sun } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { localTzLabel, toLocalInput, tzShort } from '../../lib/format';
import { EXAMPLES, loadIsValid, toRequest, type Example, type Trip } from '../../lib/trip';
import type { Health, Theme } from '../../types';
import HealthMenu from './HealthMenu';
import PlaceInput from './PlaceInput';

const LOADS = [
  { label: 'Empty', value: 0 },
  { label: '32,000', value: 32_000 },
  { label: '45,000', value: 45_000 },
];

function loadHint(load: string): string {
  if (!loadIsValid(load)) return 'Enter a weight between 0 and 200,000 lb.';
  const lb = Number(load);
  if (lb > 40_000) return 'Over 40,000 lb, wind of 35–44 mph counts as Severe and 45–54 mph as No Travel.';
  if (lb > 30_000) return 'Over 30,000 lb, wind of 45–54 mph counts as No Travel.';
  return 'Stricter wind limits start above 30,000 lb.';
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center rounded-[3px] text-ink-2 transition-colors hover:bg-hover hover:text-ink"
    >
      {children}
    </button>
  );
}

interface Props {
  trip: Trip;
  onChange: (trip: Trip) => void;
  onSubmit: () => void;
  onExample: (example: Example) => void;
  loading: boolean;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onHelp: () => void;
  health: Health | null;
  healthError: string | null;
}

/** The whole trip on one line: every field stays editable, so there is no form to open or close. */
export default function TripBar({ trip, onChange, onSubmit, onExample, loading, theme, onTheme, onHelp, health, healthError }: Props) {
  const [loadOpen, setLoadOpen] = useState(false);
  const departure = trip.departure ? new Date(trip.departure) : new Date();
  const set = (patch: Partial<Trip>) => onChange({ ...trip, ...patch });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    onSubmit();
  };

  return (
    <header className="relative z-30 flex shrink-0 flex-wrap items-stretch bg-panel">
      <div className="flex h-[52px] items-center pl-4 pr-5">
        <span className="wide text-[17px] font-extrabold tracking-[-0.03em]">Spotter</span>
      </div>

      <form
        onSubmit={submit}
        className="order-last flex h-[52px] w-full min-w-0 items-stretch border-t border-line min-[1100px]:order-none min-[1100px]:w-auto min-[1100px]:flex-1 min-[1100px]:border-t-0"
      >
        <PlaceInput label="From" value={trip.origin} onChange={(origin) => set({ origin })} placeholder="Chicago, IL" examples={EXAMPLES} onExample={onExample} />
        <button
          type="button"
          onClick={() => set({ origin: trip.destination, destination: trip.origin })}
          className="relative z-[1] -mx-3.5 flex h-7 w-7 shrink-0 items-center justify-center self-center rounded-full border border-line bg-panel text-ink-2 transition-colors hover:border-ink hover:text-ink"
          aria-label="Swap origin and destination"
          title="Swap origin and destination"
        >
          <ArrowLeftRight size={12} />
        </button>
        <PlaceInput label="To" value={trip.destination} onChange={(destination) => set({ destination })} placeholder="Denver, CO" indent />

        <div className="cell w-[204px] shrink-0">
          <div className="flex justify-between">
            <label className="cell-label" htmlFor="departure" title={localTzLabel(departure)}>
              Departs, {tzShort(departure)}
            </label>
            <button
              type="button"
              className="text-[11px] font-semibold leading-[15px] text-ink-2 underline underline-offset-2 hover:text-ink"
              onClick={() => set({ departure: toLocalInput(new Date()) })}
            >
              Now
            </button>
          </div>
          <input id="departure" type="datetime-local" className="cell-input num" value={trip.departure} onChange={(e) => set({ departure: e.target.value })} required />
        </div>

        <div
          className="cell relative w-[104px] shrink-0"
          onFocus={() => setLoadOpen(true)}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setLoadOpen(false)}
          onKeyDown={(e) => e.key === 'Escape' && setLoadOpen(false)}
        >
          <label className="cell-label" htmlFor="load">
            Load, lb
          </label>
          <input
            id="load"
            type="number"
            inputMode="numeric"
            min={0}
            max={200000}
            step="any"
            className="cell-input num"
            value={trip.load}
            onChange={(e) => set({ load: e.target.value })}
            aria-invalid={!loadIsValid(trip.load)}
          />
          {loadOpen && (
            <div className="panel absolute left-0 top-full z-30 w-[250px] p-3">
              <div className="flex gap-1.5">
                {LOADS.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    // Safari does not focus a clicked button, which would close this panel first.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => set({ load: String(l.value) })}
                    className={`num flex-1 rounded-[3px] py-1 text-xs font-semibold transition-colors ${
                      trip.load !== '' && Number(trip.load) === l.value ? 'bg-ink text-panel' : 'bg-input text-ink-2 hover:bg-hover hover:text-ink'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-snug text-ink-2" aria-live="polite">
                {loadHint(trip.load)}
              </p>
            </div>
          )}
        </div>

        <div className="cell w-[108px] shrink-0">
          <label className="cell-label" htmlFor="interval">
            Check every
          </label>
          <select id="interval" className="cell-input num -ml-1" value={trip.interval} onChange={(e) => set({ interval: Number(e.target.value) as Trip['interval'] })}>
            {[10, 25, 50].map((v) => (
              <option key={v} value={v}>
                {v} miles
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={loading || !toRequest(trip)}
          className="flex w-[148px] shrink-0 items-center justify-center gap-2 bg-accent text-[14px] font-bold text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loading && <Loader2 size={15} className="animate-spin" />}
          {loading ? 'Comparing…' : 'Compare routes'}
        </button>
      </form>

      <div className="ml-auto flex h-[52px] items-center gap-0.5 px-2">
        <HealthMenu health={health} error={healthError} />
        <IconButton label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </IconButton>
        <IconButton label="How routes are scored" onClick={onHelp}>
          <HelpCircle size={16} />
        </IconButton>
      </div>
    </header>
  );
}
