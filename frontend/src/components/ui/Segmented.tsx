import type { ReactNode } from 'react';

interface Option<T> {
  value: T;
  label: ReactNode;
}

interface Props<T> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  stretch?: boolean;
}

/** Pill-shaped segmented control (radio group semantics). */
export default function Segmented<T extends string | number>({ options, value, onChange, ariaLabel, size = 'md', stretch }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`flex gap-1 rounded-full border border-line bg-input p-1 ${stretch ? 'w-full' : 'w-fit'}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`num flex items-center justify-center gap-1.5 rounded-full font-semibold transition ${stretch ? 'flex-auto' : ''} ${
              size === 'sm' ? 'whitespace-nowrap px-2.5 py-1 text-xs' : 'px-4 py-1.5 text-sm'
            } ${active ? 'bg-panel text-ink shadow-sm ring-1 ring-black/5' : 'text-ink-2 hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
