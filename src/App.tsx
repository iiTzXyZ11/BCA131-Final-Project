import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  calculateCircuit,
  CameraPreset,
  CircuitParams,
  DamageState,
  DEFAULT_PARAMS,
  INITIAL_DAMAGE,
} from './circuit/physics';
import { ComponentId } from './circuit/buildCircuitScene';
import { LabSound } from './circuit/sound';
import { CircuitViewport } from './components/CircuitViewport';
import { ControlDock, DockTab } from './components/ControlDock';
import { ValuesWindow } from './components/ValuesWindow';

type SparkOrigin = 'fuse' | 'transformer' | 'bridge' | 'cap1' | 'regulator' | 'bulb';

export function App() {
  const [params, setParams] = useState<CircuitParams>(DEFAULT_PARAMS);
  const [damage, setDamage] = useState<DamageState>(INITIAL_DAMAGE);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('readings');
  const [valuesOpen, setValuesOpen] = useState(true);
  const [valuesCollapsed, setValuesCollapsed] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showCurrentFlow, setShowCurrentFlow] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [sparkSignal, setSparkSignal] = useState<{ origin: SparkOrigin; seq: number } | null>(null);

  const soundRef = useRef<LabSound | null>(null);
  const sparkSeqRef = useRef(0);

  const triggerSparks = useCallback((origin: SparkOrigin, heavy = false) => {
    sparkSeqRef.current += 1;
    setSparkSignal({ origin, seq: sparkSeqRef.current });
    soundRef.current?.playPop(heavy);
  }, []);

  // Initialize optional Web Audio synthesizer
  useEffect(() => {
    const sound = new LabSound();
    soundRef.current = sound;
    return () => {
      sound.dispose();
      soundRef.current = null;
    };
  }, []);

  const readings = useMemo(() => calculateCircuit(params, damage), [params, damage]);

  // Update transformer hum sound
  useEffect(() => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.setEnabled(soundEnabled);
    const active = params.powerOn && !damage.fuseBlown && params.fault !== 'fuse_open';
    const stress =
      params.fault === 'transformer_short'
        ? 1
        : params.fault === 'short_load' || params.fault === 'cap_reversed'
          ? 0.8
          : Math.min(0.6, readings.primaryCurrentA * 2);
    sound.updateHum(params.acFrequency, active, stress);
  }, [soundEnabled, params.powerOn, params.acFrequency, params.fault, damage.fuseBlown, readings.primaryCurrentA]);

  // Bulb overvoltage burnout latch (after dramatic brief white-hot flash)
  useEffect(() => {
    if (!readings.willBurnBulb || damage.bulbBurned) return;
    const timer = window.setTimeout(() => {
      setDamage((prev) => (prev.bulbBurned ? prev : { ...prev, bulbBurned: true }));
      triggerSparks('bulb', true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [readings.willBurnBulb, damage.bulbBurned, triggerSparks]);

  // Fuse overcurrent blowout latch (except for transformer_short & cap_reversed where users want to watch smoke/fire!)
  useEffect(() => {
    if (
      !readings.willBlowFuse ||
      damage.fuseBlown ||
      params.fault === 'transformer_short' ||
      params.fault === 'cap_reversed' ||
      params.fault === 'short_load'
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDamage((prev) => (prev.fuseBlown ? prev : { ...prev, fuseBlown: true }));
      triggerSparks('fuse', false);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [readings.willBlowFuse, damage.fuseBlown, params.fault, triggerSparks]);

  // Keyboard shortcut H to collapse/expand bottom dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdateParam = useCallback(
    <K extends keyof CircuitParams>(key: K, value: CircuitParams[K]) => {
      setParams((prev) => ({ ...prev, [key]: value }));

      // When toggling a fault mode, fire instant visual drama or reset cleanly on 'none'
      if (key === 'fault') {
        const nextFault = value as CircuitParams['fault'];
        if (nextFault === 'none') {
          setDamage(INITIAL_DAMAGE);
        } else if (nextFault === 'fuse_open') {
          setDamage({ ...INITIAL_DAMAGE, fuseBlown: true });
          triggerSparks('fuse', false);
        } else if (nextFault === 'cap_reversed') {
          setDamage({ ...INITIAL_DAMAGE, capBurst: true });
          triggerSparks('cap1', true);
        } else if (nextFault === 'transformer_short') {
          setDamage({ ...INITIAL_DAMAGE, transformerDamaged: true });
          triggerSparks('transformer', true);
        } else if (nextFault === 'short_load') {
          setDamage(INITIAL_DAMAGE);
          triggerSparks('regulator', false);
        } else if (nextFault === 'reg_short') {
          setDamage({ ...INITIAL_DAMAGE, regulatorDamaged: true });
        } else {
          setDamage(INITIAL_DAMAGE);
        }
      }
    },
    [triggerSparks]
  );

  const handleResetCircuit = useCallback(() => {
    setParams(DEFAULT_PARAMS);
    setDamage(INITIAL_DAMAGE);
  }, []);

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setPresetTrigger((n) => n + 1);
  }, []);

  const handleSelectTab = useCallback((tab: DockTab) => {
    setActiveTab(tab);
    setDockExpanded(true);
  }, []);

  const handleSelectComponent = useCallback((id: ComponentId) => {
    if (id === 'ac' || id === 'fuse' || id === 'transformer') {
      handleSelectPreset('primary');
    } else if (id === 'bulb') {
      handleSelectPreset('bulb');
    } else if (id === 'regulator' || id === 'c1' || id === 'c2' || id === 'c3') {
      handleSelectPreset('regulator');
    } else {
      handleSelectPreset('overview');
    }
    setValuesOpen(true);
    setValuesCollapsed(false);
  }, [handleSelectPreset]);

  const handleToggleValuesWindow = useCallback(() => {
    setValuesOpen((prev) => {
      if (!prev) {
        setValuesCollapsed(false);
        return true;
      }
      return false;
    });
  }, []);

  const statusTextColor =
    readings.overallState === 'fault' || readings.overallState === 'damaged'
      ? 'text-red-300'
      : readings.overallState === 'warning'
        ? 'text-amber-300'
        : readings.overallState === 'off'
          ? 'text-slate-400'
          : 'text-emerald-300';

  const needsReset =
    params.fault !== 'none' ||
    damage.bulbBurned ||
    damage.fuseBlown ||
    damage.capBurst ||
    damage.transformerDamaged ||
    damage.regulatorDamaged;

  return (
    <main className="relative w-full h-[100dvh] overflow-hidden bg-[#11161d] text-slate-100">
      {/* Full-screen 3D Circuit Viewport */}
      <CircuitViewport
        params={params}
        readings={readings}
        damage={damage}
        cameraPreset={cameraPreset}
        presetTrigger={presetTrigger}
        showLabels={showLabels}
        showCurrentFlow={showCurrentFlow}
        sparkSignal={sparkSignal}
        onSelectComponent={handleSelectComponent}
      />

      {/* Minimal Top Bar — Compact height for phone ergonomics, zero pulsing dots */}
      <header className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-5 h-12 bg-[#0f151d]/90 border-b border-slate-800/80">
        <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          Power Supply 3D
        </h1>

        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div
            className={`text-xs sm:text-sm font-mono font-medium tabular-nums truncate ${statusTextColor}`}
          >
            {readings.headline}
          </div>

          {needsReset && (
            <button
              type="button"
              onClick={handleResetCircuit}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </header>

      {/* Subtle rotate hint visible briefly / bottom-left above dock on desktop only */}
      {!dockExpanded && (
        <div className="pointer-events-none fixed bottom-16 left-0 right-0 z-10 flex justify-center px-3">
          <div className="text-[11px] text-slate-300/85 bg-[#0f151d]/75 px-2.5 py-1 rounded border border-slate-700/50 whitespace-nowrap">
            Drag to rotate · Pinch or scroll to zoom · Tap labels to inspect
          </div>
        </div>
      )}

      {/* Floating Collapsible & Movable Values Window */}
      <ValuesWindow
        open={valuesOpen}
        collapsed={valuesCollapsed}
        params={params}
        onToggleCollapse={() => setValuesCollapsed((prev) => !prev)}
        onClose={() => setValuesOpen(false)}
        onUpdateParam={handleUpdateParam}
      />

      {/* Single Collapsible Bottom Control Dock (Zero side cards over 3D scene) */}
      <ControlDock
        expanded={dockExpanded}
        activeTab={activeTab}
        valuesOpen={valuesOpen}
        params={params}
        readings={readings}
        damage={damage}
        showLabels={showLabels}
        showCurrentFlow={showCurrentFlow}
        soundEnabled={soundEnabled}
        onToggleExpanded={() => setDockExpanded((prev) => !prev)}
        onSelectTab={handleSelectTab}
        onToggleValuesWindow={handleToggleValuesWindow}
        onResetCircuit={handleResetCircuit}
        onSelectPreset={handleSelectPreset}
        onUpdateFault={(fault) => handleUpdateParam('fault', fault)}
        onToggleLabels={() => setShowLabels((prev) => !prev)}
        onToggleCurrentFlow={() => setShowCurrentFlow((prev) => !prev)}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
      />
    </main>
  );
}

export default App;
