import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Flame,
  Gauge,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Waves,
  Tag,
} from 'lucide-react';
import {
  CameraPreset,
  CircuitParams,
  CircuitReadings,
  DamageState,
  FAULT_INFO,
  FaultMode,
} from '../circuit/physics';

export type DockTab = 'readings' | 'faults' | 'view';

interface ControlDockProps {
  expanded: boolean;
  activeTab: DockTab;
  valuesOpen: boolean;
  params: CircuitParams;
  readings: CircuitReadings;
  damage: DamageState;
  showLabels: boolean;
  showCurrentFlow: boolean;
  soundEnabled: boolean;
  onToggleExpanded: () => void;
  onSelectTab: (tab: DockTab) => void;
  onToggleValuesWindow: () => void;
  onResetCircuit: () => void;
  onSelectPreset: (preset: CameraPreset) => void;
  onUpdateFault: (fault: FaultMode) => void;
  onToggleLabels: () => void;
  onToggleCurrentFlow: () => void;
  onToggleSound: () => void;
}

const FAULT_ORDER: FaultMode[] = [
  'none',
  'fuse_open',
  'short_load',
  'reg_short',
  'cap_reversed',
  'diode_open',
  'transformer_short',
];

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'schematic', label: 'Top view' },
  { id: 'primary', label: 'AC & Fuse' },
  { id: 'regulator', label: 'LM7812 & Caps' },
  { id: 'bulb', label: 'Bulb load' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  expanded,
  activeTab,
  valuesOpen,
  params,
  readings,
  damage,
  showLabels,
  showCurrentFlow,
  soundEnabled,
  onToggleExpanded,
  onSelectTab,
  onToggleValuesWindow,
  onResetCircuit,
  onSelectPreset,
  onUpdateFault,
  onToggleLabels,
  onToggleCurrentFlow,
  onToggleSound,
}) => {
  const hasDamage =
    damage.bulbBurned ||
    damage.fuseBlown ||
    damage.capBurst ||
    damage.regulatorDamaged ||
    damage.transformerDamaged;

  const tabs: Array<{ id: DockTab; label: string; icon: React.ReactNode }> = [
    { id: 'readings', label: 'Readings', icon: <Gauge className="w-4 h-4 shrink-0" /> },
    { id: 'faults', label: 'Faults', icon: <Flame className="w-4 h-4 shrink-0" /> },
    { id: 'view', label: 'View', icon: <Eye className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 flex flex-col items-center pointer-events-none px-0 sm:px-3 sm:pb-3">
      <div className="w-full max-w-[940px] pointer-events-auto bg-[#0f151d]/95 border-t sm:border border-slate-700/80 sm:rounded-xl shadow-2xl overflow-hidden">
        {/* Compact Tab Strip + Expand Toggle (always accessible, zero viewport clutter) */}
        <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-b border-slate-800/90">
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
            {tabs.map((tab) => {
              const active = expanded && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (expanded && activeTab === tab.id) {
                      onToggleExpanded();
                    } else {
                      onSelectTab(tab.id);
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-200 hover:bg-slate-800/90'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.id === 'faults' && params.fault !== 'none' && (
                    <span className="text-[11px] font-semibold opacity-90">
                      (On)
                    </span>
                  )}
                </button>
              );
            })}

            <span className="h-5 w-px bg-slate-700/80 mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleValuesWindow}
              aria-pressed={valuesOpen}
              className={`flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                valuesOpen
                  ? 'bg-slate-700/90 text-amber-300 border border-amber-400/50'
                  : 'text-slate-200 hover:bg-slate-800/90 border border-transparent'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Values</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label={expanded ? 'Hide controls' : 'Show controls'}
            aria-expanded={expanded}
            className="flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <span className="hidden sm:inline">{expanded ? 'Hide' : 'Open'}</span>
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>

        {/* Expandable Body Drawer */}
        {expanded && (
          <div className="max-h-[46dvh] sm:max-h-[340px] overflow-y-auto overflow-x-hidden lab-scroll p-3 sm:p-4">
            {/* TAB 1: HAND-CALCULATED READINGS */}
            {activeTab === 'readings' && (
              <div className="space-y-3">
                {/* Quick summary row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <SummaryMetric
                    label="Output voltage"
                    value={`${readings.outputAvgV.toFixed(2)} V`}
                    sub={readings.isRegulating ? 'Regulated DC' : readings.bulbTempState === 'burned' ? 'Open load' : 'Unregulated'}
                    tone={
                      readings.outputAvgV > params.bulbRatedV * 1.25
                        ? 'danger'
                        : readings.outputAvgV < params.bulbRatedV * 0.72 && params.powerOn
                          ? 'warn'
                          : 'normal'
                    }
                  />
                  <SummaryMetric
                    label="Load current"
                    value={`${readings.loadCurrentA.toFixed(3)} A`}
                    sub={`RL = ${readings.loadResistanceOhm.toFixed(1)} Ω`}
                    tone={params.fault === 'short_load' ? 'danger' : 'normal'}
                  />
                  <SummaryMetric
                    label="C1 ripple (pp)"
                    value={`${readings.rippleVpp.toFixed(2)} V`}
                    sub={`fr = ${readings.rippleFreqHz} Hz`}
                    tone={readings.rippleVpp > 4.5 ? 'warn' : 'normal'}
                  />
                  <SummaryMetric
                    label="LM7812 loss"
                    value={`${readings.regulatorPowerW.toFixed(2)} W`}
                    sub={`Ip = ${readings.primaryCurrentA.toFixed(3)} A`}
                    tone={readings.regulatorOverheat ? 'danger' : 'normal'}
                  />
                </div>

                {(hasDamage || params.fault !== 'none') && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-red-400/40 bg-red-950/40 text-xs sm:text-sm text-red-100">
                    <span>{readings.detail}</span>
                    <button
                      type="button"
                      onClick={onResetCircuit}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-md bg-red-500 text-white font-semibold hover:bg-red-400 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Replace parts
                    </button>
                  </div>
                )}

                {/* Step-by-step hand calculation list */}
                <div className="border border-slate-800 rounded-lg divide-y divide-slate-800/80 overflow-hidden">
                  {readings.steps.map((step) => (
                    <div
                      key={step.id}
                      className="grid grid-cols-1 sm:grid-cols-[1.2fr_1.4fr_auto] gap-x-3 gap-y-0.5 px-3 py-2 text-xs items-baseline"
                    >
                      <div className="font-medium text-slate-200">{step.label}</div>
                      <div className="font-mono text-slate-400 break-words">
                        <span>{step.formula}</span>
                        <span className="text-slate-500"> · </span>
                        <span className="text-slate-300">{step.substitution}</span>
                        {step.note && (
                          <span className="block text-[11px] text-amber-300/90 mt-0.5">
                            {step.note}
                          </span>
                        )}
                      </div>
                      <div
                        className={`font-mono font-semibold tabular-nums sm:text-right ${
                          step.status === 'danger'
                            ? 'text-red-400'
                            : step.status === 'warn'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {step.result}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: SWITCHABLE FAULTS */}
            {activeTab === 'faults' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {FAULT_ORDER.map((faultKey) => {
                    const info = FAULT_INFO[faultKey];
                    const active = params.fault === faultKey;
                    const isNormal = faultKey === 'none';
                    return (
                      <button
                        key={faultKey}
                        type="button"
                        onClick={() => onUpdateFault(faultKey)}
                        className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                          active
                            ? isNormal
                              ? 'bg-emerald-600/90 border-emerald-400 text-white'
                              : 'bg-red-600/90 border-red-300 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-slate-500'
                        }`}
                      >
                        {info.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      {FAULT_INFO[params.fault].label}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {FAULT_INFO[params.fault].description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onResetCircuit}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-slate-800 border border-slate-700 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reset & replace parts
                  </button>
                </div>
              </div>
            )}

            {/* TAB 4: CAMERA PRESETS & DISPLAY OPTIONS */}
            {activeTab === 'view' && (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">
                    Camera angle (or drag to rotate, pinch to zoom)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {CAMERA_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectPreset(p.id)}
                        className="min-h-[42px] px-3 rounded-lg bg-slate-800 border border-slate-700 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 hover:border-amber-400/60 whitespace-nowrap cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={onToggleLabels}
                    aria-pressed={showLabels}
                    className={`flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg border text-sm font-medium cursor-pointer ${
                      showLabels
                        ? 'bg-amber-500/15 border-amber-400/70 text-amber-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    <Tag className="w-4 h-4" />
                    Labels: {showLabels ? 'On' : 'Off'}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleCurrentFlow}
                    aria-pressed={showCurrentFlow}
                    className={`flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg border text-sm font-medium cursor-pointer ${
                      showCurrentFlow
                        ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    <Waves className="w-4 h-4" />
                    Current flow: {showCurrentFlow ? 'On' : 'Off'}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleSound}
                    aria-pressed={soundEnabled}
                    className={`flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg border text-sm font-medium cursor-pointer ${
                      soundEnabled
                        ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                    Audio hum: {soundEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface SummaryMetricProps {
  label: string;
  value: string;
  sub: string;
  tone: 'normal' | 'warn' | 'danger';
}

const SummaryMetric: React.FC<SummaryMetricProps> = ({ label, value, sub, tone }) => (
  <div className="px-2.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800 min-w-0">
    <div className="text-[11px] text-slate-400 truncate">{label}</div>
    <div
      className={`text-sm sm:text-base font-mono font-semibold tabular-nums mt-0.5 ${
        tone === 'danger'
          ? 'text-red-400'
          : tone === 'warn'
            ? 'text-amber-300'
            : 'text-slate-100'
      }`}
    >
      {value}
    </div>
    <div className="text-[11px] text-slate-400 truncate">{sub}</div>
  </div>
);
