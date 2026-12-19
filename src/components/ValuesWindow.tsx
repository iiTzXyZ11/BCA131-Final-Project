import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Power,
  X,
} from 'lucide-react';
import { CircuitParams } from '../circuit/physics';

interface ValuesWindowProps {
  open: boolean;
  collapsed: boolean;
  params: CircuitParams;
  onToggleCollapse: () => void;
  onClose: () => void;
  onUpdateParam: <K extends keyof CircuitParams>(key: K, value: CircuitParams[K]) => void;
}

const REG_PRESETS = [5, 9, 12, 15, 18];
const TOP_SAFE = 56; // Below 48px fixed header + 8px gap
const EDGE_MARGIN = 8;

export const ValuesWindow: React.FC<ValuesWindowProps> = ({
  open,
  collapsed,
  params,
  onToggleCollapse,
  onClose,
  onUpdateParam,
}) => {
  const windowRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: 12,
    y: 60,
  }));
  const [dragging, setDragging] = useState(false);

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const clampPosition = useCallback((x: number, y: number) => {
    const el = windowRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = el ? el.offsetWidth : Math.min(340, vw - 16);
    const height = el ? el.offsetHeight : 48;

    const maxX = Math.max(EDGE_MARGIN, vw - width - EDGE_MARGIN);
    // Keep at least the header bar comfortably above the bottom dock strip
    const maxY = Math.max(TOP_SAFE, vh - Math.min(height, vh - 120) - 62);

    return {
      x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
      y: Math.min(Math.max(TOP_SAFE, y), maxY),
    };
  }, []);

  // Re-clamp when viewport resizes, rotates, or window expands/collapses
  useEffect(() => {
    if (!open) return;
    const reClamp = () => {
      setPos((prev) => clampPosition(prev.x, prev.y));
    };
    // Defer one frame so newly expanded height is measured accurately
    const id = requestAnimationFrame(reClamp);
    window.addEventListener('resize', reClamp);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', reClamp);
    };
  }, [open, collapsed, clampPosition]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore drags initiated from header action buttons
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
    };
    setDragging(true);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const nextX = drag.originX + (e.clientX - drag.startX);
    const nextY = drag.originY + (e.clientY - drag.startY);
    setPos(clampPosition(nextX, nextY));
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    dragStateRef.current = null;
    setDragging(false);
  };

  if (!open) return null;

  return (
    <section
      ref={windowRef}
      aria-label="Component values window"
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
      }}
      className={`fixed top-0 left-0 z-30 flex flex-col rounded-xl bg-[#0f151d]/95 border border-slate-700/90 shadow-2xl overflow-hidden ${
        collapsed
          ? 'w-[min(220px,calc(100vw-16px))]'
          : 'w-[min(340px,calc(100vw-16px))] max-h-[min(62dvh,540px)]'
      } ${dragging ? 'ring-1 ring-amber-400/70' : ''}`}
    >
      {/* Draggable Title Bar (supports mouse + touch drag) */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        style={{ touchAction: 'none' }}
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 border-b select-none ${
          collapsed ? 'border-transparent' : 'border-slate-800'
        } ${dragging ? 'cursor-grabbing bg-slate-800/90' : 'cursor-grab bg-slate-900/90'}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap truncate">
            Values
          </h2>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand values window' : 'Collapse values window'}
            aria-expanded={!collapsed}
            className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-300 hover:bg-slate-700/80 hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {collapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close values window"
            className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-300 hover:bg-slate-700/80 hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Scrollable Body */}
      {!collapsed && (
        <div className="overflow-y-auto overflow-x-hidden lab-scroll p-3 space-y-3.5">
          {/* Quick mains switch + frequency */}
          <div className="grid grid-cols-2 gap-2.5 pb-3 border-b border-slate-800">
            <div className="flex flex-col gap-1">
              <label htmlFor="win-mains-power-toggle" className="text-xs font-medium text-slate-300">
                Mains switch
              </label>
              <button
                id="win-mains-power-toggle"
                type="button"
                onClick={() => onUpdateParam('powerOn', !params.powerOn)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  params.powerOn
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {params.powerOn ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="win-ac-freq-select" className="text-xs font-medium text-slate-300">
                AC frequency
              </label>
              <select
                id="win-ac-freq-select"
                value={params.acFrequency}
                onChange={(e) => onUpdateParam('acFrequency', Number(e.target.value) as 50 | 60)}
                className="min-h-[38px] px-2.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-100 font-mono focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <option value={50}>50 Hz</option>
                <option value={60}>60 Hz</option>
              </select>
            </div>
          </div>

          {/* Labeled component value sliders */}
          <div className="space-y-3">
            <WindowSlider
              id="win-ac-voltage"
              label="AC supply voltage"
              value={params.acVoltageRms}
              display={`${params.acVoltageRms} V`}
              min={100}
              max={280}
              step={1}
              onChange={(v) => onUpdateParam('acVoltageRms', v)}
            />
            <WindowSlider
              id="win-fuse-rating"
              label="Fuse rating"
              value={params.fuseRatingA}
              display={`${params.fuseRatingA.toFixed(2)} A`}
              min={0.1}
              max={3.0}
              step={0.05}
              onChange={(v) => onUpdateParam('fuseRatingA', v)}
            />
            <WindowSlider
              id="win-tx-secondary"
              label="Transformer secondary"
              value={params.transformerSecVrms}
              display={`${params.transformerSecVrms.toFixed(1)} V`}
              min={6}
              max={30}
              step={0.5}
              onChange={(v) => onUpdateParam('transformerSecVrms', v)}
            />
            <WindowSlider
              id="win-diode-drop"
              label="Diode drop (1N4007)"
              value={params.diodeDropV}
              display={`${params.diodeDropV.toFixed(2)} V`}
              min={0.3}
              max={1.2}
              step={0.05}
              onChange={(v) => onUpdateParam('diodeDropV', v)}
            />
            <WindowSlider
              id="win-filter-cap"
              label="Filter capacitor C1"
              value={params.filterCapUf}
              display={`${params.filterCapUf} µF`}
              min={100}
              max={6800}
              step={100}
              onChange={(v) => onUpdateParam('filterCapUf', v)}
            />

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="win-reg-vout" className="text-xs font-medium text-slate-200">
                  Regulator (LM78xx)
                </label>
                <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                  {params.regulatorVout} V
                </span>
              </div>
              <input
                id="win-reg-vout"
                type="range"
                min={5}
                max={24}
                step={1}
                value={params.regulatorVout}
                onChange={(e) => onUpdateParam('regulatorVout', Number(e.target.value))}
                className="lab-slider"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {REG_PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onUpdateParam('regulatorVout', v)}
                    className={`min-h-[30px] px-2 rounded text-[11px] font-mono cursor-pointer ${
                      params.regulatorVout === v
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    78{String(v).padStart(2, '0')}
                  </button>
                ))}
              </div>
            </div>

            <WindowSlider
              id="win-output-cap"
              label="Output capacitor C2"
              value={params.outputCapUf}
              display={`${params.outputCapUf} µF`}
              min={1}
              max={100}
              step={1}
              onChange={(v) => onUpdateParam('outputCapUf', v)}
            />
            <WindowSlider
              id="win-decouple-cap"
              label="Decoupling cap C3"
              value={params.decouplingCapUf}
              display={`${params.decouplingCapUf.toFixed(2)} µF`}
              min={0.01}
              max={1.0}
              step={0.01}
              onChange={(v) => onUpdateParam('decouplingCapUf', v)}
            />
            <WindowSlider
              id="win-bulb-rated-v"
              label="Bulb rated voltage"
              value={params.bulbRatedV}
              display={`${params.bulbRatedV.toFixed(1)} V`}
              min={5}
              max={24}
              step={0.5}
              onChange={(v) => onUpdateParam('bulbRatedV', v)}
            />
            <WindowSlider
              id="win-bulb-rated-w"
              label="Bulb rated power"
              value={params.bulbRatedW}
              display={`${params.bulbRatedW.toFixed(1)} W`}
              min={1}
              max={24}
              step={0.5}
              onChange={(v) => onUpdateParam('bulbRatedW', v)}
            />
          </div>
        </div>
      )}
    </section>
  );
};

interface WindowSliderProps {
  id: string;
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

const WindowSlider: React.FC<WindowSliderProps> = ({
  id,
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}) => (
  <div className="space-y-0.5 min-w-0">
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className="text-xs font-medium text-slate-200 truncate">
        {label}
      </label>
      <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums shrink-0">
        {display}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="lab-slider"
    />
  </div>
);
