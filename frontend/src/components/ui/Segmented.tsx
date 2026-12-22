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

/** Segmented control (radio group semantics); the active option is underlined in road yellow. */
export default function Segmented<T extends string | number>({ options, value, onChange, ariaLabel, size = 'md', stretch }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`flex gap-3 ${stretch ? 'w-full' : 'w-fit'}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`num flex items-center justify-center gap-1.5 border-b-[3px] font-semibold transition-colors ${stretch ? 'flex-auto' : ''} ${
              size === 'sm' ? 'whitespace-nowrap pb-0.5 pt-[5px] text-[13px]' : 'px-4 pb-1.5 pt-2 text-sm'
            } ${active ? 'border-accent text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
