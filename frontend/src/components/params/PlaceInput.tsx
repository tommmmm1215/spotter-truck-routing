import { Loader2, MapPin } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useDebounced } from '../../hooks/useDebounced';
import { api } from '../../lib/api';
import { fmtCoord } from '../../lib/format';
import type { Place } from '../../types';

export interface PlaceValue {
  text: string;
  place: Place | null;
}

interface Props {
  badge: 'A' | 'B';
  label: string;
  value: PlaceValue;
  onChange: (value: PlaceValue) => void;
  placeholder: string;
  /** Optional control shown at the right end of the label row. */
  action?: ReactNode;
}

const LATLON = /^\s*-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?\s*$/;

/** Text input with debounced place autocomplete. Accepts free text or "lat, lon". */
export default function PlaceInput({ badge, label, value, onChange, placeholder, action }: Props) {
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useDebounced(value.place ? '' : value.text, 300);
  const listId = useId();
  const wrapper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (query.trim().length < 3 || LATLON.test(query)) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api
      .geocode(query, ctrl.signal)
      .then((r) => {
        setResults(r);
        setActive(0);
        setOpen(true);
      })
      .catch((e: Error) => e.name !== 'AbortError' && setError('Place search unavailable'))
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [query]);

  useEffect(() => {
    const close = (e: MouseEvent) => !wrapper.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const choose = (place: Place) => {
    onChange({ text: place.label, place });
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || !results.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  // A resolved place needs no hint (its coordinates are in the tooltip); free text gets one.
  const hint = value.place
    ? null
    : LATLON.test(value.text)
      ? 'Coordinates'
      : error ?? (value.text ? 'Pick a suggestion or analyze to geocode the text' : 'City, address, or "lat, lon"');

  return (
    <div ref={wrapper} className="relative">
      <div className="mb-1 flex h-5 items-center justify-between">
        <label className="label !mb-0" htmlFor={`${listId}-input`}>
          {label}
        </label>
        {action}
      </div>
      <div className="relative">
        <span
          className="absolute left-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[4px] pt-0.5 text-[11px] font-black text-white"
          style={{ background: badge === 'A' ? 'var(--sign)' : '#17191C', boxShadow: `inset 0 0 0 1.5px ${badge === 'A' ? 'var(--sign)' : '#17191C'}, inset 0 0 0 2.5px #fff` }}
        >
          {badge}
        </span>
        <input
          id={`${listId}-input`}
          className="field pl-11 pr-9"
          value={value.text}
          placeholder={placeholder}
          title={value.place ? `${value.place.label} (${fmtCoord(value.place.lat, value.place.lon)})` : undefined}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => onChange({ text: e.target.value, place: null })}
          onFocus={() => results.length && !value.place && setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {loading && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-ink-3" />}
      </div>
      {hint && <div className="num mt-1 truncate pl-1 text-[11px] text-ink-3">{hint}</div>}

      {open && results.length > 0 && (
        <ul id={listId} role="listbox" className="panel scroll-thin absolute left-0 right-0 top-full mt-1 z-30 max-h-64 overflow-auto p-1">
          {results.map((r, i) => (
            <li
              key={`${r.label}-${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(r);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-sm ${i === active ? 'bg-hover' : ''}`}
            >
              <MapPin size={14} className="mt-0.5 shrink-0 text-ink-3" />
              <span className="min-w-0">
                <span className="block truncate">{r.label}</span>
                <span className="num block text-[11px] text-ink-3">{fmtCoord(r.lat, r.lon)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
