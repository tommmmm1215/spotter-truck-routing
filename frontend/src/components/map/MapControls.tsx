import { Layers, Maximize2, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { LayerToggles } from './MapView';

interface Props {
  style: CSSProperties;
  layers: LayerToggles;
  onLayersChange: (next: LayerToggles) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  canFit: boolean;
}

const LAYER_LABELS: { key: keyof LayerToggles; label: string }[] = [
  { key: 'heatmap', label: 'Weather heatmap' },
  { key: 'checkpoints', label: 'Checkpoints' },
  { key: 'alternatives', label: 'Alternative routes' },
];

function Btn({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-expanded={pressed}
      title={label}
      className={`flex h-9 w-9 items-center justify-center transition hover:bg-hover hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-coral disabled:opacity-40 ${
        pressed ? 'text-coral-text' : 'text-ink-2'
      }`}
    >
      {children}
    </button>
  );
}

/** One vertical icon toolbar; the layer menu opens to its left. */
export default function MapControls({ style, layers, onLayersChange, onZoomIn, onZoomOut, onFit, canFit }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="absolute z-10" style={style} ref={ref}>
      <div className="panel flex flex-col divide-y divide-[var(--panel-border)] overflow-hidden !rounded-xl">
        <Btn label="Zoom in" onClick={onZoomIn}>
          <Plus size={16} />
        </Btn>
        <Btn label="Zoom out" onClick={onZoomOut}>
          <Minus size={16} />
        </Btn>
        <Btn label="Fit all routes" onClick={onFit} disabled={!canFit}>
          <Maximize2 size={15} />
        </Btn>
        <Btn label="Map layers" onClick={() => setOpen((o) => !o)} pressed={open}>
          <Layers size={15} />
        </Btn>
      </div>
      {open && (
        <div className="panel absolute right-11 top-[108px] w-52 p-1.5">
          {LAYER_LABELS.map(({ key, label }) => (
            <label key={key} className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[13px] hover:bg-hover">
              <span>{label}</span>
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#E85535]"
                checked={layers[key]}
                onChange={(e) => onLayersChange({ ...layers, [key]: e.target.checked })}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
