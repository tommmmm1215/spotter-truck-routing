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

const iconBtn = 'flex h-8 w-8 items-center justify-center rounded-md border transition';

/** Mark: a dashed route from A to B on a guide-sign blank (green field, white inset border). */
function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className="shrink-0" aria-hidden>
      <rect width="32" height="32" rx="6" fill="#0B6B3A" />
      <rect x="2" y="2" width="28" height="28" rx="4.5" fill="none" stroke="#fff" strokeWidth="1.6" />
      <path d="M9.5 22.5c0-4.6 3.4-5.6 6.5-6.5s6.5-1.9 6.5-6.5" fill="none" stroke="#F5B700" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 4.2" />
      <circle cx="9.5" cy="22.5" r="2.7" fill="#fff" />
      <circle cx="22.5" cy="9.5" r="2.7" fill="#fff" />
    </svg>
  );
}

/** The app bar is a guide sign: green field, white lettering, a white keyline along the bottom. */
export default function Navbar({ tab, onTab, checkpointCount, theme, onTheme, mapOnly, onToggleMapOnly, onHelp, health, healthError }: Props) {
  return (
    <header
      className="sign-shimmer relative z-20 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 bg-sign px-4 text-white"
      style={{ boxShadow: 'inset 0 -3px 0 var(--sign), inset 0 -4.5px 0 rgba(255,255,255,0.85)', ['--focus' as string]: '#fff' }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Mark />
        <div className="min-w-0 leading-none">
          <div className="truncate pt-0.5 text-[15px] font-black uppercase tracking-[0.05em]">Spotter Routing</div>
          <div className="mt-1 truncate text-[11px] font-semibold text-white/85">Weather-aware truck routing</div>
        </div>
      </div>

      <nav className="flex h-full items-stretch gap-6" aria-label="Views">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`relative flex items-center gap-2 pt-0.5 text-[13px] font-extrabold uppercase tracking-[0.05em] transition ${
              tab === t.id ? 'text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            {t.label}
            {t.id === 'checkpoints' && checkpointCount > 0 && (
              <span className="num rounded-[3px] bg-white px-1.5 pb-px pt-0.5 text-[10px] font-black text-sign">{checkpointCount}</span>
            )}
            {tab === t.id && <span className="tab-indicator absolute inset-x-0 bottom-[7px] h-[3px] rounded-[1px] bg-accent" />}
          </button>
        ))}
      </nav>

      <div className="flex items-center justify-end gap-2">
        <HealthMenu health={health} error={healthError} />
        <div role="radiogroup" aria-label="Theme" className="flex rounded-md border border-white/30 p-0.5">
          {(['light', 'dark'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={theme === t}
              aria-label={t === 'light' ? 'Light theme' : 'Dark theme'}
              title={t === 'light' ? 'Light' : 'Dark'}
              onClick={() => onTheme(t)}
              className={`flex h-7 w-8 items-center justify-center rounded-[4px] transition ${theme === t ? 'bg-white text-sign' : 'text-white/80 hover:text-white'}`}
            >
              {t === 'light' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onToggleMapOnly}
          aria-pressed={mapOnly}
          className={`${iconBtn} ${mapOnly ? 'border-white bg-white text-sign' : 'border-white/30 text-white/85 hover:bg-white/10 hover:text-white'}`}
          aria-label={mapOnly ? 'Show sidebar' : 'Map view: hide sidebar'}
          title={mapOnly ? 'Show sidebar' : 'Map view'}
        >
          {mapOnly ? <PanelLeft size={15} /> : <MapIcon size={15} />}
        </button>
        <button type="button" onClick={onHelp} className={`${iconBtn} border-white/30 text-white/85 hover:bg-white/10 hover:text-white`} aria-label="Help" title="Help">
          <HelpCircle size={15} />
        </button>
      </div>
    </header>
  );
}
