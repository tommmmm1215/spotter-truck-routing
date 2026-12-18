import { HelpCircle, Map as MapIcon, Moon, PanelLeft, Sun } from 'lucide-react';
import type { Health, Theme } from '../../types';
import HealthMenu from './HealthMenu';

export type Tab = 'dispatch' | 'checkpoints';

interface Props {
  tab: Tab;
  onTab: (tab: Tab) => void;
  checkpointCount: number;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  mapOnly: boolean;
  onToggleMapOnly: () => void;
  onHelp: () => void;
  health: Health | null;
  healthError: string | null;
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'dispatch', label: 'Corridor Dispatch' },
  { id: 'checkpoints', label: 'Weather Checkpoints' },
];

const iconBtn = 'flex h-8 w-8 items-center justify-center rounded-full border transition';

export default function Navbar({ tab, onTab, checkpointCount, theme, onTheme, mapOnly, onToggleMapOnly, onHelp, health, healthError }: Props) {
  return (
    <header className="relative z-20 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-line bg-panel px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        {/* Mark: a route from A to B bending around weather. */}
        <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden>
          <rect width="32" height="32" rx="9" fill="#E85535" />
          <path d="M9.5 22.5c0-4.6 3.4-5.6 6.5-6.5s6.5-1.9 6.5-6.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="9.5" cy="22.5" r="2.7" fill="#fff" />
          <circle cx="22.5" cy="9.5" r="2.7" fill="#fff" />
        </svg>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-extrabold tracking-tight">Spotter Routing</div>
          <div className="truncate text-[11px] text-ink-2">Weather-aware truck routing</div>
        </div>
      </div>

      <nav className="flex h-full items-stretch gap-6" aria-label="Views">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`relative flex items-center gap-2 text-sm font-semibold transition ${tab === t.id ? 'text-ink' : 'text-ink-2 hover:text-ink'}`}
          >
            {t.label}
            {t.id === 'checkpoints' && checkpointCount > 0 && (
              <span className="num rounded-full bg-input px-1.5 py-0.5 text-[10px] font-bold text-ink-2">{checkpointCount}</span>
            )}
            {tab === t.id && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-coral" />}
          </button>
        ))}
      </nav>

      <div className="flex items-center justify-end gap-2">
        <HealthMenu health={health} error={healthError} />
        <div role="radiogroup" aria-label="Theme" className="flex rounded-full border border-line bg-input p-0.5">
          {(['light', 'dark'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={theme === t}
              aria-label={t === 'light' ? 'Light theme' : 'Dark theme'}
              title={t === 'light' ? 'Light' : 'Dark'}
              onClick={() => onTheme(t)}
              className={`flex h-7 w-8 items-center justify-center rounded-full transition ${theme === t ? 'bg-panel text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}
            >
              {t === 'light' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onToggleMapOnly}
          aria-pressed={mapOnly}
          className={`${iconBtn} ${mapOnly ? 'border-coral bg-coral-soft text-coral-text' : 'border-line text-ink-2 hover:text-ink'}`}
          aria-label={mapOnly ? 'Show sidebar' : 'Map view: hide sidebar'}
          title={mapOnly ? 'Show sidebar' : 'Map view'}
        >
          {mapOnly ? <PanelLeft size={15} /> : <MapIcon size={15} />}
        </button>
        <button type="button" onClick={onHelp} className={`${iconBtn} border-line text-ink-2 hover:text-ink`} aria-label="Help" title="Help">
          <HelpCircle size={15} />
        </button>
      </div>
    </header>
  );
}
