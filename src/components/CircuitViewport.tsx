import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraPreset,
  CircuitParams,
  CircuitReadings,
  DamageState,
} from '../circuit/physics';
import {
  buildCircuitScene,
  ComponentId,
  PCB_TOP_Y,
} from '../circuit/buildCircuitScene';
import { FaultEffectsSystem } from '../circuit/particles';

interface CircuitViewportProps {
  params: CircuitParams;
  readings: CircuitReadings;
  damage: DamageState;
  cameraPreset: CameraPreset;
  presetTrigger: number;
  showLabels: boolean;
  showCurrentFlow: boolean;
  sparkSignal: { origin: 'fuse' | 'transformer' | 'bridge' | 'cap1' | 'regulator' | 'bulb'; seq: number } | null;
  onSelectComponent: (id: ComponentId) => void;
}

const PRESET_VIEWS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [0.2, 8.6, 13.8], target: [0.3, 0.9, 0.1] },
  schematic: { pos: [0.25, 16.5, 2.2], target: [0.25, 0.4, 0.0] },
  primary: { pos: [-6.8, 5.2, 7.6], target: [-4.1, 0.9, -0.3] },
  regulator: { pos: [3.2, 4.9, 7.0], target: [3.5, 1.0, -0.2] },
  bulb: { pos: [9.8, 4.5, 6.2], target: [7.0, 1.4, 0.0] },
};

const _projVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function getComponentLabel(id: ComponentId, params: CircuitParams): { title: string; sub: string } {
  switch (id) {
    case 'ac':
      return { title: `${params.acVoltageRms} V AC`, sub: `${params.acFrequency} Hz` };
    case 'fuse':
      return { title: `Fuse ${params.fuseRatingA.toFixed(2).replace(/\.00$/, '')} A`, sub: 'Primary' };
    case 'transformer':
      return { title: `230 : ${params.transformerSecVrms} V`, sub: 'Transformer' };
    case 'bridge':
      return { title: 'Bridge', sub: '4× 1N4007' };
    case 'c1':
      return { title: `${params.filterCapUf} µF`, sub: 'C1 filter' };
    case 'regulator':
      return { title: `LM78${String(Math.round(params.regulatorVout)).padStart(2, '0')}`, sub: `+${params.regulatorVout} V reg` };
    case 'c2':
      return { title: `${params.outputCapUf} µF`, sub: 'C2 output' };
    case 'c3':
      return { title: `${params.decouplingCapUf} µF`, sub: 'C3 decouple' };
    case 'bulb':
      return { title: `${params.bulbRatedV} V bulb`, sub: `${params.bulbRatedW} W load` };
  }
}

export const CircuitViewport: React.FC<CircuitViewportProps> = ({
  params,
  readings,
  damage,
  cameraPreset,
  presetTrigger,
  showLabels,
  showCurrentFlow,
  sparkSignal,
  onSelectComponent,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Partial<Record<ComponentId, HTMLButtonElement | null>>>({});
  const [contextLost, setContextLost] = useState(false);

  // Store latest reactive values in refs so WebGL scene never tears down on UI updates
  const paramsRef = useRef(params);
  const readingsRef = useRef(readings);
  const damageRef = useRef(damage);
  const showLabelsRef = useRef(showLabels);
  const showCurrentFlowRef = useRef(showCurrentFlow);
  const pendingTransitionRef = useRef(false);
  const desiredPresetRef = useRef<CameraPreset>(cameraPreset);
  const effectsRef = useRef<FaultEffectsSystem | null>(null);
  const smokeOriginsRef = useRef<Record<'fuse' | 'transformer' | 'bridge' | 'cap1' | 'regulator' | 'bulb', THREE.Vector3> | null>(null);

  paramsRef.current = params;
  readingsRef.current = readings;
  damageRef.current = damage;
  showLabelsRef.current = showLabels;
  showCurrentFlowRef.current = showCurrentFlow;

  // Trigger damped camera glide when preset button is clicked
  useEffect(() => {
    if (presetTrigger === 0) return;
    desiredPresetRef.current = cameraPreset;
    pendingTransitionRef.current = true;
  }, [cameraPreset, presetTrigger]);

  // Burst sparks when parent signals a newly blown/damaged component
  useEffect(() => {
    if (!sparkSignal || !effectsRef.current || !smokeOriginsRef.current) return;
    const origin = smokeOriginsRef.current[sparkSignal.origin];
    if (origin) {
      effectsRef.current.burstSparks(origin, 26);
    }
  }, [sparkSignal]);

  // Clear particles when damage & fault are completely reset
  useEffect(() => {
    if (
      params.fault === 'none' &&
      !damage.bulbBurned &&
      !damage.fuseBlown &&
      !damage.capBurst &&
      !damage.transformerDamaged &&
      readings.smokeIntensity === 0
    ) {
      effectsRef.current?.clearAll();
    }
  }, [params.fault, damage, readings.smokeIntensity]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL via renderer string (never UA)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x11161d);
    scene.fog = new THREE.FogExp2(0x11161d, 0.022);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const isNarrow = width < 700;

    const camera = new THREE.PerspectiveCamera(isNarrow ? 50 : 40, width / height, 0.1, 120);
    // Pull back slightly on portrait phones so the full board width frames cleanly
    const initialDistScale = isNarrow ? 1.55 : 1.0;
    camera.position.set(
      PRESET_VIEWS.overview.pos[0],
      PRESET_VIEWS.overview.pos[1] * (isNarrow ? 1.28 : 1.0),
      PRESET_VIEWS.overview.pos[2] * initialDistScale
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    // Studio environment map (on every device)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Balanced 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xc8dcf5, 0x262d38, 0.85);
    hemi.position.set(0, 22, 0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.05);
    keyLight.position.set(10, 15, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4f8, 0.9);
    rimLight.position.set(-11, 8, -10);
    scene.add(rimLight);

    // OrbitControls tuned for silky phone + desktop manipulation
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...PRESET_VIEWS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4.2;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.screenSpacePanning = false;
    controls.update();

    const cancelTransition = () => {
      pendingTransitionRef.current = false;
    };
    controls.addEventListener('start', cancelTransition);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rig = buildCircuitScene(isSoftwareGl, maxAniso, paramsRef.current);
    scene.add(rig.root);
    smokeOriginsRef.current = rig.smokeOrigins;

    const effects = new FaultEffectsSystem();
    scene.add(effects.group);
    effectsRef.current = effects;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize observer handles mobile rotation & browser chrome changes
    const handleResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const narrow = w < 700;
      camera.fov = narrow ? 50 : 40;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Software WebGL safe pacing via fenceSync
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const updateLabels = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      const visible = showLabelsRef.current;

      for (const anchor of rig.anchors) {
        const el = labelElsRef.current[anchor.id];
        if (!el) continue;
        if (!visible) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        _projVec.copy(anchor.pos).project(camera);
        if (_projVec.z < -1 || _projVec.z > 1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;

        if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Smooth damped camera preset transitions
      if (pendingTransitionRef.current) {
        const preset = PRESET_VIEWS[desiredPresetRef.current];
        const narrow = container.clientWidth < 700;
        const distMult = narrow && desiredPresetRef.current === 'overview' ? 1.5 : 1.0;
        _targetCamPos.set(preset.pos[0], preset.pos[1] * (narrow && desiredPresetRef.current === 'overview' ? 1.25 : 1), preset.pos[2] * distMult);
        _targetLook.set(preset.target[0], preset.target[1], preset.target[2]);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 5.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 5.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 5.5, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 5.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 5.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 5.5, dt);

        if (
          camera.position.distanceTo(_targetCamPos) < 0.04 &&
          controls.target.distanceTo(_targetLook) < 0.04
        ) {
          pendingTransitionRef.current = false;
        }
      }

      controls.update();

      const curParams = paramsRef.current;
      const curReadings = readingsRef.current;
      const curDamage = damageRef.current;

      rig.updateDynamicTextures(curParams, maxAniso);
      rig.updateSimulationVisuals(
        dt,
        elapsed,
        curParams,
        curReadings,
        showCurrentFlowRef.current,
        curDamage
      );

      const smokeOrigin =
        curReadings.smokeTarget !== 'none'
          ? rig.smokeOrigins[curReadings.smokeTarget]
          : null;
      effects.update(
        dt,
        elapsed,
        smokeOrigin,
        curReadings.smokeIntensity,
        curReadings.fireIntensity
      );

      renderer.render(scene, camera);
      updateLabels();

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    // Kick off first render
    void PCB_TOP_Y;
    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelTransition);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      rig.dispose();
      effects.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const ids: ComponentId[] = [
    'ac',
    'fuse',
    'transformer',
    'bridge',
    'c1',
    'regulator',
    'c2',
    'c3',
    'bulb',
  ];

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#11161d]">
      {/* Dedicated WebGL canvas container (zero sibling React churn inside) */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Semantic HTML projected 3D labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {ids.map((id) => {
          const info = getComponentLabel(id, params);
          const isFaulted =
            (id === 'fuse' && (damage.fuseBlown || params.fault === 'fuse_open')) ||
            (id === 'transformer' && params.fault === 'transformer_short') ||
            (id === 'bridge' && params.fault === 'diode_open') ||
            (id === 'c1' && (params.fault === 'cap_reversed' || damage.capBurst)) ||
            (id === 'regulator' && (params.fault === 'reg_short' || readings.regulatorOverheat)) ||
            (id === 'bulb' && (damage.bulbBurned || params.fault === 'short_load' || readings.willBurnBulb));

          return (
            <button
              key={id}
              ref={(el) => {
                labelElsRef.current[id] = el;
              }}
              type="button"
              onClick={() => onSelectComponent(id)}
              style={{
                opacity: showLabels ? 1 : 0,
                transform: 'translate3d(-999px, -999px, 0)',
                transition: 'opacity 160ms ease',
              }}
              className={`absolute top-0 left-0 px-2 py-1 rounded text-left border text-[11px] leading-tight whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                isFaulted
                  ? 'bg-[#361313]/95 border-red-400/80 text-red-100'
                  : 'bg-[#0f1620]/90 border-slate-500/45 text-slate-100 hover:border-amber-400/80'
              }`}
              title={`Inspect ${info.title}`}
            >
              <span className="block font-semibold font-mono tabular-nums tracking-tight">
                {info.title}
              </span>
              <span className="block text-[10px] text-slate-300">{info.sub}</span>
            </button>
          );
        })}
      </div>

      {/* WebGL fallback notice if context lost */}
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#11161d] p-6 text-center">
          <div className="max-w-sm border border-slate-700 bg-slate-900 rounded-xl p-5">
            <h2 className="text-base font-semibold text-white">3D view paused</h2>
            <p className="mt-2 text-sm text-slate-300">
              Graphics context was interrupted. Reload the page to restore the 3D circuit bench.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
