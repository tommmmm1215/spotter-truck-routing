import { Loader2, MapPin } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useDebounced } from '../../hooks/useDebounced';
import { api } from '../../lib/api';
import { fmtCoord } from '../../lib/format';
import { asValue, type Example, type PlaceValue } from '../../lib/trip';
import type { Place } from '../../types';

interface Props {
  label: string;
  value: PlaceValue;
  onChange: (value: PlaceValue) => void;
  placeholder: string;
  /** Extra room on the left for the swap button that overlaps the cell. */
  indent?: boolean;
  /** Ready-made trips offered while the field still holds a resolved place. */
  examples?: Example[];
  onExample?: (example: Example) => void;
}

const LATLON = /^\s*-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?\s*$/;

/** Trip-bar cell with debounced place autocomplete. Accepts free text or "lat, lon". */
export default function PlaceInput({ label, value, onChange, placeholder, indent, examples, onExample }: Props) {
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useDebounced(value.place ? '' : value.text, 300);
  const listId = useId();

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
      .catch((e: Error) => e.name !== 'AbortError' && setError('place search unavailable'))
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [query]);

  const listOpen = open && !value.place && results.length > 0;
  const examplesOpen = open && !!value.place && !!examples;

  const choose = (place: Place) => {
    onChange(asValue(place));
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') setOpen(false);
    if (!listOpen) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    }
  };

  // Shown beside the label; a resolved place needs none (its coordinates are in the tooltip).
  const hint = value.place ? null : LATLON.test(value.text) ? 'coordinates' : (error ?? (value.text ? null : 'city, address or "lat, lon"'));

  return (
    <div className={`cell relative flex-1 ${indent ? '!pl-7' : '!pr-6'}`} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label className="cell-label" htmlFor={`${listId}-input`}>
        {label}
        {hint && `, ${hint}`}
      </label>
      <div className="relative">
        <input
          id={`${listId}-input`}
          className="cell-input"
          value={value.text}
          placeholder={placeholder}
          title={value.place ? `${value.place.label} (${fmtCoord(value.place.lat, value.place.lon)})` : undefined}
          autoComplete="off"
          role="combobox"
          aria-expanded={listOpen}
          aria-controls={listId}
          aria-activedescendant={listOpen ? `${listId}-${active}` : undefined}
          onChange={(e) => onChange({ text: e.target.value, place: null })}
          onFocus={(e) => {
            e.target.select();
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        {loading && <Loader2 size={14} className="absolute right-0 top-1/2 -translate-y-1/2 animate-spin text-ink-3" />}
      </div>

      {listOpen && (
        <ul id={listId} role="listbox" className="panel scroll-thin absolute left-0 top-full z-30 max-h-64 w-[300px] overflow-auto p-1">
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
              className={`flex cursor-pointer items-start gap-2 rounded-[3px] px-2.5 py-1.5 text-[13px] ${i === active ? 'bg-hover' : ''}`}
            >
              <MapPin size={14} className="mt-0.5 shrink-0 text-ink-3" />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.label}</span>
                <span className="num block text-[11px] text-ink-3">{fmtCoord(r.lat, r.lon)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {examplesOpen && (
        <div className="panel absolute left-0 top-full z-30 w-[260px] p-1">
          <div className="px-2.5 pb-1 pt-1.5 text-[11px] text-ink-3">Type a place, or run an example</div>
          {examples.map((ex) => (
            <button
              key={ex.name}
              type="button"
              className="block w-full rounded-[3px] px-2.5 py-1.5 text-left text-[13px] font-semibold hover:bg-hover"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                (document.activeElement as HTMLElement | null)?.blur();
                setOpen(false);
                onExample?.(ex);
              }}
            >
              {ex.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
