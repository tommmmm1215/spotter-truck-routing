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

/** Segmented control (radio group semantics); the active option is inverted like sign lettering. */
export default function Segmented<T extends string | number>({ options, value, onChange, ariaLabel, size = 'md', stretch }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`flex gap-0.5 rounded-md border border-line bg-input p-0.5 ${stretch ? 'w-full' : 'w-fit'}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`num flex items-center justify-center gap-1.5 rounded-[5px] font-bold transition ${stretch ? 'flex-auto' : ''} ${
              size === 'sm' ? 'whitespace-nowrap px-2.5 pb-[3px] pt-[5px] text-xs' : 'px-4 pb-1.5 pt-2 text-sm'
            } ${active ? 'bg-ink text-panel' : 'text-ink-2 hover:bg-hover hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
