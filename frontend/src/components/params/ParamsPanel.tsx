import { ArrowLeft, ArrowRight, ArrowUpDown, Info, Loader2 } from 'lucide-react';
import { memo, useState, type FormEvent } from 'react';
import { localInputToIso, localTzLabel, toLocalInput, tzShort } from '../../lib/format';
import type { AnalyzeRequest, Place } from '../../types';
import Segmented from '../ui/Segmented';
import PlaceInput, { type PlaceValue } from './PlaceInput';
import Sep from '../ui/Sep';

const PRESETS: { label: string; origin: Place; destination: Place }[] = [
  {
    label: 'CHI → DEN',
    origin: { label: 'Chicago, Illinois, US', lat: 41.8781, lon: -87.6298 },
    destination: { label: 'Denver, Colorado, US', lat: 39.7392, lon: -104.9903 },
  },
  {
    label: 'DAL → ATL',
    origin: { label: 'Dallas, Texas, US', lat: 32.7767, lon: -96.797 },
    destination: { label: 'Atlanta, Georgia, US', lat: 33.749, lon: -84.388 },
  },
  {
    label: 'SEA → SLC',
    origin: { label: 'Seattle, Washington, US', lat: 47.6062, lon: -122.3321 },
    destination: { label: 'Salt Lake City, Utah, US', lat: 40.7608, lon: -111.891 },
  },
];

const LOAD_CHIPS = [
  { label: 'Empty', value: 0 },
  { label: '32k', value: 32_000 },
  { label: '45k', value: 45_000 },
];

function loadHint(lb: number): { text: string; active: boolean } {
  if (lb > 40_000) return { text: 'Over 40k lb: wind 35–44 mph → Severe, 45–54 mph → No Travel', active: true };
  if (lb > 30_000) return { text: 'Over 30k lb: wind 45–54 mph → No Travel', active: true };
  return { text: 'Load rules apply above 30,000 lb', active: false };
}

const nextHour = () => {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return toLocalInput(d);
};

interface Props {
  loading: boolean;
  error: string | null;
  onAnalyze: (req: AnalyzeRequest) => void;
  /** Present once there are results to go back to. */
  onBack?: () => void;
}

function ParamsPanel({ loading, error, onAnalyze, onBack }: Props) {
  const [origin, setOrigin] = useState<PlaceValue>({ text: PRESETS[0].origin.label, place: PRESETS[0].origin });
  const [destination, setDestination] = useState<PlaceValue>({ text: PRESETS[0].destination.label, place: PRESETS[0].destination });
  const [departure, setDeparture] = useState(nextHour);
  const [load, setLoad] = useState('32000');
  const [interval, setCheckpointInterval] = useState<10 | 25 | 50>(25);

  const loadLb = Number(load);
  const loadValid = load.trim() !== '' && Number.isFinite(loadLb) && loadLb >= 0 && loadLb <= 200_000;
  const hint = loadHint(loadValid ? loadLb : 0);
  const canSubmit = !loading && origin.text.trim() && destination.text.trim() && departure && loadValid;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onAnalyze({
      origin: origin.place ?? origin.text.trim(),
      destination: destination.place ?? destination.text.trim(),
      departure_time: localInputToIso(departure),
      load_weight_lb: loadLb,
      checkpoint_interval_miles: interval,
    });
  };

  return (
    <form onSubmit={submit} className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pb-2 pt-3">
        <h2 className="sign-label">Route Parameters</h2>
        {onBack && (
          <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs font-bold text-ink-2 hover:text-ink hover:underline">
            <ArrowLeft size={12} /> Results
          </button>
        )}
      </div>

      <div className="scroll-thin stagger-in flex-1 space-y-2.5 overflow-y-auto px-3 pb-3">
        <div className="space-y-2.5">
          <PlaceInput badge="A" label="Origin" value={origin} onChange={setOrigin} placeholder="Chicago, IL" />
          <PlaceInput
            badge="B"
            label="Destination"
            value={destination}
            onChange={setDestination}
            placeholder="Denver, CO"
            action={
              <button
                type="button"
                onClick={() => {
                  setOrigin(destination);
                  setDestination(origin);
                }}
                className="-my-1 flex h-6 w-6 items-center justify-center rounded-[4px] border border-line text-ink-2 transition hover:border-ink hover:text-ink"
                aria-label="Swap origin and destination"
                title="Swap origin and destination"
              >
                <ArrowUpDown size={12} />
              </button>
            }
          />
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-md bg-input p-1.5" style={{ boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.12)' }}>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setOrigin({ text: p.origin.label, place: p.origin });
                setDestination({ text: p.destination.label, place: p.destination });
              }}
              className="sign-preset rounded-[4px] bg-sign px-2.5 pb-[3px] pt-[5px] text-[11px] font-extrabold uppercase tracking-[0.05em] text-white transition hover:bg-sign-deep"
              style={{ boxShadow: 'inset 0 0 0 1.5px var(--sign), inset 0 0 0 2.5px rgba(255,255,255,0.9)' }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <label className="label" htmlFor="departure">
              Departure{' '}
              <span className="font-normal text-ink-3" title={localTzLabel(departure ? new Date(departure) : new Date())}>
                <Sep />
                {tzShort(departure ? new Date(departure) : new Date())}
              </span>
            </label>
            <button type="button" className="text-[11px] font-bold text-accent-text underline-offset-2 hover:underline" onClick={() => setDeparture(toLocalInput(new Date()))}>
              Now
            </button>
          </div>
          <input id="departure" type="datetime-local" className="field num" value={departure} onChange={(e) => setDeparture(e.target.value)} required />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label !mb-0" htmlFor="load">
              Load weight
            </label>
            <div className="flex gap-1">
              {LOAD_CHIPS.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => setLoad(String(c.value))}
                  className={`rounded-[3px] border-[1.5px] px-2 pb-px pt-[3px] text-[11px] font-extrabold uppercase transition ${
                    loadLb === c.value ? 'border-ink bg-ink text-panel' : 'border-ink/70 bg-panel text-ink hover:border-ink'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div className="relative">
            <input
              id="load"
              type="number"
              inputMode="numeric"
              min={0}
              max={200000}
              step="any"
              className="field num pr-10"
              value={load}
              onChange={(e) => setLoad(e.target.value)}
              aria-invalid={!loadValid}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-3">lb</span>
          </div>
          <div
            className={`mt-1.5 flex items-center gap-1.5 rounded-[4px] px-2 pb-1 pt-1.5 text-[11px] font-semibold leading-snug ${hint.active ? 'bg-accent text-accent-ink' : 'text-ink-3'}`}
            aria-live="polite"
          >
            <Info size={12} className="shrink-0" />
            {loadValid ? hint.text : 'Enter a weight between 0 and 200,000 lb.'}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="label !mb-0 whitespace-nowrap">Sample every</span>
          <Segmented
            ariaLabel="Checkpoint interval"
            size="sm"
            value={interval}
            onChange={setCheckpointInterval}
            options={[10, 25, 50].map((v) => ({ value: v as 10 | 25 | 50, label: `${v} mi` }))}
          />
        </div>

        {error && (
          <div role="alert" className="rounded-md border-[1.5px] px-3 py-2 text-xs font-semibold" style={{ borderColor: 'var(--tier-3)', color: 'var(--tier-3-text)' }}>
            {error}
          </div>
        )}
      </div>

      <div className="cta-tray px-3 py-2.5">
        <button
          type="submit"
          disabled={!canSubmit}
          className={`flex w-full items-center justify-center gap-2 rounded-md border-2 border-[#17191C] bg-accent pb-2 pt-2.5 text-sm font-black uppercase tracking-[0.06em] text-accent-ink transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60${loading ? ' cta-loading' : ''}`}
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Scanning corridors…
            </>
          ) : (
            <>
              Analyze 3 Routes <ArrowRight size={16} />
            </>
          )}
        </button>
      </div>
    </form>
  );
}

export default memo(ParamsPanel);
