import * as THREE from 'three';
import {
  createAcSourceTexture,
  createBenchSurfaceTexture,
  createCapacitorSleeveTexture,
  createCeramicDiscTexture,
  createContactShadowTexture,
  createLaminatedSteelTexture,
  createPcbTexture,
  createRegulatorFaceTexture,
  createSoftParticleTexture,
  createTransformerLabelTexture,
} from './textures';
import { CircuitParams, CircuitReadings } from './physics';

export const PCB_TOP_Y = 0.42;

export type ComponentId =
  | 'ac'
  | 'fuse'
  | 'transformer'
  | 'bridge'
  | 'c1'
  | 'regulator'
  | 'c2'
  | 'c3'
  | 'bulb';

export interface LabelAnchor {
  id: ComponentId;
  pos: THREE.Vector3;
}

export interface CircuitRig {
  root: THREE.Group;
  anchors: LabelAnchor[];
  smokeOrigins: Record<'fuse' | 'transformer' | 'bridge' | 'cap1' | 'regulator' | 'bulb', THREE.Vector3>;
  bulbPointLight: THREE.PointLight;
  firePointLight: THREE.PointLight;
  updateDynamicTextures: (params: CircuitParams, anisotropy: number) => void;
  updateSimulationVisuals: (
    dt: number,
    elapsed: number,
    params: CircuitParams,
    readings: CircuitReadings,
    showCurrentFlow: boolean,
    damage: {
      bulbBurned: boolean;
      fuseBlown: boolean;
      capBurst: boolean;
      transformerDamaged: boolean;
    }
  ) => void;
  dispose: () => void;
}

// Module-level scratch objects (zero GC in loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vA = new THREE.Vector3();

interface FlowPath {
  points: THREE.Vector3[];
  lengths: number[];
  totalLength: number;
  count: number;
  kind: 'primary' | 'secondary' | 'unreg' | 'reg' | 'gnd';
}

function buildFlowPath(coords: Array<[number, number]>, count: number, kind: FlowPath['kind']): FlowPath {
  const y = PCB_TOP_Y + 0.045;
  const points = coords.map(([x, z]) => new THREE.Vector3(x, y, z));
  const lengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += points[i].distanceTo(points[i - 1]);
    lengths.push(total);
  }
  return { points, lengths, totalLength: total, count, kind };
}

function samplePath(path: FlowPath, tNorm: number, out: THREE.Vector3): void {
  const t = ((tNorm % 1) + 1) % 1;
  const target = t * path.totalLength;
  for (let i = 1; i < path.lengths.length; i++) {
    if (target <= path.lengths[i] || i === path.lengths.length - 1) {
      const segLen = Math.max(0.0001, path.lengths[i] - path.lengths[i - 1]);
      const local = (target - path.lengths[i - 1]) / segLen;
      out.lerpVectors(path.points[i - 1], path.points[i], local);
      return;
    }
  }
}

export function buildCircuitScene(
  isSoftwareGl: boolean,
  anisotropy: number,
  initialParams: CircuitParams
): CircuitRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared PBR material palette (varied roughness & metalness)
  const metalLeadMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd9e0e8, metalness: 0.92, roughness: 0.22 })
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd6a648, metalness: 0.9, roughness: 0.26 })
  );
  const copperMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc96f32, metalness: 0.88, roughness: 0.28 })
  );
  const copperDarkMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb35b26, metalness: 0.86, roughness: 0.34 })
  );
  const blackPlasticMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e242c, metalness: 0.08, roughness: 0.62 })
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({ color: 0x15181e, metalness: 0.02, roughness: 0.88 })
  );
  const brushedAluMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcad3dc, metalness: 0.86, roughness: 0.28 })
  );

  // ============================================================================
  // 1. LAB BENCH, CONTACT SHADOW, AND EMERALD PCB
  // ============================================================================
  const benchTex = track(createBenchSurfaceTexture(anisotropy));
  const floorGeo = track(new THREE.PlaneGeometry(76, 56));
  const floorMat = track(
    new THREE.MeshStandardMaterial({ map: benchTex, roughness: 0.88, metalness: 0.05 })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  root.add(floor);

  // Soft contact shadow directly under PCB footprint
  const contactTex = track(createContactShadowTexture());
  const shadowGeo = track(new THREE.PlaneGeometry(19.6, 9.8));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  // Subtle dark slate anodized base plinth under standoffs
  const plinthGeo = track(new THREE.BoxGeometry(17.8, 0.08, 8.1));
  const plinthMat = track(
    new THREE.MeshStandardMaterial({ color: 0x202730, metalness: 0.55, roughness: 0.45 })
  );
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.04;
  plinth.receiveShadow = true;
  root.add(plinth);

  // Brass mounting standoffs & corner screws (4 corners)
  const standoffGeo = track(new THREE.CylinderGeometry(0.18, 0.21, 0.14, 6));
  const screwGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12));
  const cornerCoords: Array<[number, number]> = [
    [-7.9, -3.15],
    [7.9, -3.15],
    [-7.9, 3.15],
    [7.9, 3.15],
  ];
  cornerCoords.forEach(([x, z]) => {
    const so = new THREE.Mesh(standoffGeo, brassMat);
    so.position.set(x, 0.13, z);
    so.castShadow = true;
    root.add(so);

    const screw = new THREE.Mesh(screwGeo, metalLeadMat);
    screw.position.set(x, PCB_TOP_Y + 0.03, z);
    screw.castShadow = true;
    root.add(screw);
  });

  // Main PCB board
  const pcbTopTex = track(createPcbTexture(anisotropy));
  const pcbEdgeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x16382b, roughness: 0.65, metalness: 0.05 })
  );
  const pcbTopMat = track(
    new THREE.MeshStandardMaterial({ map: pcbTopTex, roughness: 0.44, metalness: 0.18 })
  );
  const pcbGeo = track(new THREE.BoxGeometry(16.8, 0.24, 7.2));
  const pcb = new THREE.Mesh(pcbGeo, [
    pcbEdgeMat,
    pcbEdgeMat,
    pcbTopMat,
    pcbEdgeMat,
    pcbEdgeMat,
    pcbEdgeMat,
  ]);
  pcb.position.y = PCB_TOP_Y - 0.12;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  root.add(pcb);

  // Subtle raised 3D copper rail busbars on primary/DC rails for tactile depth
  const makeBusWire = (coords: Array<[number, number]>, radius: number, mat: THREE.Material) => {
    const pts = coords.map(([x, z]) => new THREE.Vector3(x, PCB_TOP_Y + radius * 0.65, z));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
    const geo = track(new THREE.TubeGeometry(curve, Math.max(8, coords.length * 8), radius, 8, false));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    root.add(mesh);
  };
  makeBusWire([[-6.3, -1.6], [-5.1, -1.6], [-4.9, -1.8]], 0.038, copperMat);
  makeBusWire([[-3.5, -1.8], [-3.15, -1.8], [-3.0, -1.35]], 0.038, copperMat);
  makeBusWire([[-6.3, 1.6], [-3.15, 1.6], [-3.0, 1.35]], 0.038, metalLeadMat);
  makeBusWire([[0.85, -1.35], [3.35, -1.35], [3.35, -0.55]], 0.04, copperMat);
  makeBusWire([[4.25, -0.55], [4.25, -1.35], [7.25, -1.35], [7.25, -0.55]], 0.04, brassMat);
  makeBusWire([[0.85, 1.35], [7.25, 1.35], [7.25, 0.55]], 0.042, metalLeadMat);

  // ============================================================================
  // 2. AC MAINS SOURCE BLOCK (230 V AC)
  // ============================================================================
  const acGroup = new THREE.Group();
  acGroup.position.set(-6.3, PCB_TOP_Y, 0);

  let acFaceTex = createAcSourceTexture(initialParams.acVoltageRms, initialParams.acFrequency, initialParams.powerOn, anisotropy);
  const acBodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.55, metalness: 0.15 })
  );
  const acFaceMat = track(
    new THREE.MeshStandardMaterial({ map: acFaceTex, roughness: 0.35, metalness: 0.12, emissive: 0x221504, emissiveIntensity: 0.35 })
  );

  const acHousing = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 1.32, 2.25)), acBodyMat);
  acHousing.position.y = 0.66;
  acHousing.castShadow = true;
  acHousing.receiveShadow = true;
  acGroup.add(acHousing);

  // Front angled display plate
  const acPlate = new THREE.Mesh(track(new THREE.PlaneGeometry(1.62, 1.02)), acFaceMat);
  acPlate.position.set(0, 0.72, 1.132);
  acGroup.add(acPlate);

  // Two brass binding post terminals exiting right face into PCB pads
  [-1.6, 1.6].forEach((tz, idx) => {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.16, 0.42, 16)), brassMat);
    post.position.set(0, 0.21, tz);
    post.castShadow = true;
    acGroup.add(post);

    const wireColor = idx === 0 ? 0x8b4513 : 0x2563eb; // Brown live, Blue neutral
    const wireMat = track(new THREE.MeshStandardMaterial({ color: wireColor, roughness: 0.55, metalness: 0.05 }));
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.52, idx === 0 ? -1.05 : 1.05),
      new THREE.Vector3(0, 0.58, idx === 0 ? -1.35 : 1.35),
      new THREE.Vector3(0, 0.34, tz),
    ]);
    const wire = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 14, 0.065, 8, false)), wireMat);
    wire.castShadow = true;
    acGroup.add(wire);
  });

  // Tiny top rocker switch visual reflecting powerOn
  const acSwitchBezel = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.16, 0.44)), blackPlasticMat);
  acSwitchBezel.position.set(0, 1.38, -0.35);
  acGroup.add(acSwitchBezel);
  const acSwitchMat = track(new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.35, metalness: 0.1 }));
  const acSwitch = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.2, 0.3)), acSwitchMat);
  acSwitch.position.set(0, 1.44, -0.35);
  acSwitch.rotation.z = initialParams.powerOn ? 0.18 : -0.18;
  acGroup.add(acSwitch);

  root.add(acGroup);

  // ============================================================================
  // 3. GLASS CARTRIDGE FUSE (Fuse 1 A)
  // ============================================================================
  const fuseGroup = new THREE.Group();
  fuseGroup.position.set(-4.2, PCB_TOP_Y, -1.8);

  // Fuse holder bases & U-clips
  [-0.7, 0.7].forEach((fx) => {
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.16, 0.52)), blackPlasticMat);
    base.position.set(fx, 0.08, 0);
    base.castShadow = true;
    fuseGroup.add(base);

    const clipL = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.38, 0.05)), metalLeadMat);
    clipL.position.set(fx, 0.3, -0.2);
    fuseGroup.add(clipL);

    const clipR = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.38, 0.05)), metalLeadMat);
    clipR.position.set(fx, 0.3, 0.2);
    fuseGroup.add(clipR);

    // Chrome end cap
    const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 20)), metalLeadMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(fx * 0.96, 0.38, 0);
    cap.castShadow = true;
    fuseGroup.add(cap);
  });

  // Glass tube (outer layer with safe software WebGL fallback)
  const fuseGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f2ff,
      roughness: 0.08,
      metalness: 0,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.95,
      ior: 1.5,
      thickness: 0.15,
      depthWrite: false,
      clearcoat: 1,
    })
  );
  const fuseGlass = new THREE.Mesh(track(new THREE.CylinderGeometry(0.185, 0.185, 1.12, 24)), fuseGlassMat);
  fuseGlass.rotation.z = Math.PI / 2;
  fuseGlass.position.set(0, 0.38, 0);
  fuseGlass.renderOrder = 3;
  fuseGroup.add(fuseGlass);

  // Internal fuse wire (splits into 2 drooping stubs when blown)
  const fuseWireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.9,
      roughness: 0.25,
      emissive: 0xff6b1a,
      emissiveIntensity: 0,
    })
  );
  const fuseWireIntact = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 1.06, 8)), fuseWireMat);
  fuseWireIntact.rotation.z = Math.PI / 2;
  fuseWireIntact.position.set(0, 0.38, 0);
  fuseGroup.add(fuseWireIntact);

  const fuseStubL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8)), rubberMat);
  fuseStubL.rotation.z = Math.PI / 2 - 0.32;
  fuseStubL.position.set(-0.36, 0.34, 0);
  fuseStubL.visible = false;
  fuseGroup.add(fuseStubL);

  const fuseStubR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8)), rubberMat);
  fuseStubR.rotation.z = Math.PI / 2 + 0.28;
  fuseStubR.position.set(0.36, 0.34, 0);
  fuseStubR.visible = false;
  fuseGroup.add(fuseStubR);

  root.add(fuseGroup);

  // ============================================================================
  // 4. STEP-DOWN TRANSFORMER (230 V : 15 V)
  // ============================================================================
  const txGroup = new THREE.Group();
  txGroup.position.set(-2.25, PCB_TOP_Y, 0);

  const steelTex = track(createLaminatedSteelTexture(anisotropy));
  const coreMat = track(
    new THREE.MeshStandardMaterial({
      map: steelTex,
      metalness: 0.72,
      roughness: 0.42,
      emissive: 0xff3c00,
      emissiveIntensity: 0,
    })
  );

  // Steel base mounting bracket feet
  const footGeo = track(new THREE.BoxGeometry(2.15, 0.14, 2.85));
  const foot = new THREE.Mesh(footGeo, brushedAluMat);
  foot.position.y = 0.07;
  foot.castShadow = true;
  foot.receiveShadow = true;
  txGroup.add(foot);

  // Central EI laminated iron core
  const coreCenter = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 2.1, 2.25)), coreMat);
  coreCenter.position.y = 1.12;
  coreCenter.castShadow = true;
  coreCenter.receiveShadow = true;
  txGroup.add(coreCenter);

  // Side outer steel frame bars + top yoke
  const coreTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.92, 0.34, 2.25)), coreMat);
  coreTop.position.y = 2.02;
  coreTop.castShadow = true;
  txGroup.add(coreTop);

  // Copper primary coil (left side, fine densely wound rings)
  const coilGeo = track(new THREE.BoxGeometry(0.66, 1.56, 2.52));
  const primaryCoilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc96b2e,
      metalness: 0.85,
      roughness: 0.28,
      emissive: 0xff3c00,
      emissiveIntensity: 0,
    })
  );
  const primaryCoil = new THREE.Mesh(coilGeo, primaryCoilMat);
  primaryCoil.position.set(-0.62, 1.06, 0);
  primaryCoil.castShadow = true;
  txGroup.add(primaryCoil);

  // Copper secondary coil (right side)
  const secondaryCoil = new THREE.Mesh(coilGeo, copperDarkMat);
  secondaryCoil.position.set(0.62, 1.06, 0);
  secondaryCoil.castShadow = true;
  txGroup.add(secondaryCoil);

  // Horizontal winding wire accent grooves (torus/rings stacked on both coils)
  const grooveMat = track(new THREE.MeshStandardMaterial({ color: 0xe08943, metalness: 0.9, roughness: 0.22 }));
  for (let i = 0; i < 6; i++) {
    const wy = 0.48 + i * 0.23;
    const bandP = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.055, 2.56)), grooveMat);
    bandP.position.set(-0.62, wy, 0);
    txGroup.add(bandP);
    const bandS = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.08, 2.56)), grooveMat);
    bandS.position.set(0.62, wy, 0);
    txGroup.add(bandS);
  }

  // Phenolic bobbin insulating dividers
  [-0.96, 0.96].forEach((bx) => {
    const flange = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.72, 2.66)), blackPlasticMat);
    flange.position.set(bx, 1.06, 0);
    txGroup.add(flange);
  });

  // 4 corner bolts holding the transformer bracket
  [[-0.86, -1.2], [0.86, -1.2], [-0.86, 1.2], [0.86, 1.2]].forEach(([bx, bz]) => {
    const bolt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 6)), brassMat);
    bolt.position.set(bx, 0.2, bz);
    txGroup.add(bolt);
  });

  // Transformer spec plate facing front (+Z)
  let txLabelTex = createTransformerLabelTexture(initialParams.acVoltageRms, initialParams.transformerSecVrms, anisotropy);
  const txLabelMat = track(new THREE.MeshStandardMaterial({ map: txLabelTex, roughness: 0.35, metalness: 0.2 }));
  const txPlate = new THREE.Mesh(track(new THREE.PlaneGeometry(1.48, 0.62)), txLabelMat);
  txPlate.position.set(0, 1.05, 1.335);
  txGroup.add(txPlate);

  // 4 terminal lead pins down into PCB pads
  [[-0.75, -1.35], [-0.75, 1.35], [0.7, -1.35], [0.7, 1.35]].forEach(([lx, lz]) => {
    const pin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 10)), metalLeadMat);
    pin.position.set(lx, 0.12, lz);
    txGroup.add(pin);
  });

  root.add(txGroup);

  // ============================================================================
  // 5. BRIDGE RECTIFIER (4× 1N4007 AXIAL SILICON DIODES)
  // ============================================================================
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(0, PCB_TOP_Y, 0);

  const diodeBodyMats: THREE.MeshStandardMaterial[] = [];
  // Diamond orientation connecting AC~ (-0.85, ±1.35) to DC (+0.85, ±1.35)
  const diodeConfigs: Array<{ x1: number; z1: number; x2: number; z2: number; cathodeEnd: 1 | 2 }> = [
    { x1: -0.78, z1: -1.25, x2: 0.78, z2: -1.25, cathodeEnd: 2 }, // D1: top ~ -> +
    { x1: -0.78, z1: 1.25, x2: 0.78, z2: -0.45, cathodeEnd: 2 },  // D2: bottom ~ -> +
    { x1: 0.78, z1: 1.25, x2: -0.78, z2: 0.45, cathodeEnd: 2 },   // D3: - -> bottom ~ (forward)
    { x1: 0.78, z1: 0.45, x2: -0.78, z2: -0.45, cathodeEnd: 2 },  // D4: - -> top ~
  ];

  // Clean 4 parallel-angled DO-41 1N4007 diodes inside the lavender bridge block
  const diodePositions: Array<{ x: number; z: number; rotY: number }> = [
    { x: 0, z: -1.05, rotY: 0 },
    { x: 0, z: -0.35, rotY: 0 },
    { x: 0, z: 0.35, rotY: Math.PI },
    { x: 0, z: 1.05, rotY: Math.PI },
  ];
  void diodeConfigs;

  diodePositions.forEach((cfg) => {
    const dGroup = new THREE.Group();
    dGroup.position.set(cfg.x, 0.34, cfg.z);
    dGroup.rotation.y = cfg.rotY;

    const dMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1e2229,
        roughness: 0.52,
        metalness: 0.08,
        emissive: 0xff5a1f,
        emissiveIntensity: 0,
      })
    );
    diodeBodyMats.push(dMat);

    const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 0.78, 16)), dMat);
    body.rotation.z = Math.PI / 2;
    body.castShadow = true;
    dGroup.add(body);

    // Silver cathode stripe ring
    const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.164, 0.164, 0.11, 16)), metalLeadMat);
    band.rotation.z = Math.PI / 2;
    band.position.x = 0.23;
    dGroup.add(band);

    // Horizontal axial leads + vertical legs down to PCB
    const hLead = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 1.56, 8)), metalLeadMat);
    hLead.rotation.z = Math.PI / 2;
    dGroup.add(hLead);

    [-0.78, 0.78].forEach((lx) => {
      const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.36, 8)), metalLeadMat);
      leg.position.set(lx, -0.18, 0);
      dGroup.add(leg);
    });

    bridgeGroup.add(dGroup);
  });

  // Subtle corner bridge terminal posts connecting diodes neatly
  [[-0.85, -1.35], [-0.85, 1.35], [0.85, -1.35], [0.85, 1.35]].forEach(([px, pz]) => {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 12)), brassMat);
    post.position.set(px, 0.08, pz);
    bridgeGroup.add(post);
  });

  // Side interconnect bus rails joining the 4 DO-41 diode legs into the bridge terminals
  [-0.78, 0.78].forEach((rx) => {
    const rail = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 2.7, 8)), metalLeadMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(rx, 0.09, 0);
    bridgeGroup.add(rail);
  });

  root.add(bridgeGroup);

  // ============================================================================
  // 6. FILTER CAPACITOR C1 (2200 µF Electrolytic)
  // ============================================================================
  const c1Group = new THREE.Group();
  c1Group.position.set(2.05, PCB_TOP_Y, 0);

  let c1Tex = createCapacitorSleeveTexture(`${initialParams.filterCapUf} µF`, '35 V', '#1d4ed8', '#e2e8f0', anisotropy);
  const c1SleeveMat = track(
    new THREE.MeshStandardMaterial({ map: c1Tex, roughness: 0.32, metalness: 0.15 })
  );
  const c1Scalable = new THREE.Group();

  const c1Bung = new THREE.Mesh(track(new THREE.CylinderGeometry(0.54, 0.54, 0.1, 28)), rubberMat);
  c1Bung.position.y = 0.09;
  c1Scalable.add(c1Bung);

  const c1Body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.56, 1.72, 32)), c1SleeveMat);
  c1Body.position.y = 0.96;
  c1Body.rotation.y = Math.PI * 0.15;
  c1Body.castShadow = true;
  c1Body.receiveShadow = true;
  c1Scalable.add(c1Body);

  // Aluminum pressure relief top cap (bulges upward during reversed polarity fault)
  const c1TopCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.51, 0.54, 0.08, 28)), brushedAluMat);
  c1TopCap.position.y = 1.83;
  c1Scalable.add(c1TopCap);

  // Cross vent score lines on aluminum top
  const ventLineMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.7 }));
  const ventA = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.02, 0.04)), ventLineMat);
  ventA.position.y = 1.875;
  c1Scalable.add(ventA);
  const ventB = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.02, 0.76)), ventLineMat);
  ventB.position.y = 1.875;
  c1Scalable.add(ventB);

  c1Group.add(c1Scalable);

  // Radial leads
  [-0.26, 0.26].forEach((lz) => {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 8)), metalLeadMat);
    leg.position.set(0, 0.04, lz);
    c1Group.add(leg);
  });

  root.add(c1Group);

  // ============================================================================
  // 7. LM7812 LINEAR VOLTAGE REGULATOR (TO-220 + Finned Extruded Heatsink)
  // ============================================================================
  const regGroup = new THREE.Group();
  regGroup.position.set(3.8, PCB_TOP_Y, -0.55);

  // 3 vertical TO-220 leads (IN, GND, OUT)
  [-0.45, 0, 0.45].forEach((lx) => {
    const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.52, 0.035)), metalLeadMat);
    leg.position.set(lx, 0.26, 0);
    leg.castShadow = true;
    regGroup.add(leg);
  });

  // TO-220 black epoxy body
  let regFaceTex = createRegulatorFaceTexture(`LM78${String(Math.round(initialParams.regulatorVout)).padStart(2, '0')}`, anisotropy);
  const regBodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d2229,
      roughness: 0.58,
      metalness: 0.08,
      emissive: 0xff3b00,
      emissiveIntensity: 0,
    })
  );
  const regFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: regFaceTex,
      roughness: 0.45,
      metalness: 0.06,
      emissive: 0xff2a00,
      emissiveIntensity: 0,
    })
  );

  const regBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 1.06, 0.4)), [
    regBodyMat, regBodyMat, regBodyMat, regBodyMat, regFaceMat, regBodyMat,
  ]);
  regBody.position.set(0, 1.02, 0.08);
  regBody.castShadow = true;
  regGroup.add(regBody);

  // Silver metal TO-220 mounting tab rising behind epoxy body
  const regTabMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd0d7e0,
      metalness: 0.9,
      roughness: 0.25,
      emissive: 0xff4500,
      emissiveIntensity: 0,
    })
  );
  const regTab = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 1.54, 0.08)), regTabMat);
  regTab.position.set(0, 1.28, -0.14);
  regTab.castShadow = true;
  regGroup.add(regTab);

  // Extruded finned brushed-aluminum heatsink bolted behind tab
  const hsShape = new THREE.Shape();
  const finCount = 6;
  const hsW = 1.68;
  const baseThick = 0.16;
  const finH = 0.58;
  hsShape.moveTo(-hsW / 2, 0);
  hsShape.lineTo(hsW / 2, 0);
  hsShape.lineTo(hsW / 2, baseThick + finH);
  const pitch = hsW / finCount;
  for (let i = finCount - 1; i >= 0; i--) {
    const xRight = -hsW / 2 + (i + 1) * pitch;
    const xLeft = -hsW / 2 + i * pitch;
    const finW = pitch * 0.34;
    hsShape.lineTo(xRight - finW, baseThick + finH);
    hsShape.lineTo(xRight - finW, baseThick);
    hsShape.lineTo(xLeft + finW, baseThick);
    if (i > 0) {
      hsShape.lineTo(xLeft + finW, baseThick + finH);
    }
  }
  hsShape.closePath();

  const hsGeo = track(
    new THREE.ExtrudeGeometry(hsShape, { depth: 1.92, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2 })
  );
  const hsMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb7c2cf,
      metalness: 0.84,
      roughness: 0.3,
      emissive: 0xff3b00,
      emissiveIntensity: 0,
    })
  );
  const heatsink = new THREE.Mesh(hsGeo, hsMat);
  // Rx(-90°): maps extrusion depth (+Z) straight up (+Y) and fins (+Y) cleanly backward (-Z)
  heatsink.rotation.x = -Math.PI / 2;
  heatsink.position.set(0, 0.42, -0.19);
  heatsink.castShadow = true;
  heatsink.receiveShadow = true;
  regGroup.add(heatsink);

  // Mounting bolt head on front tab
  const boltHead = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 6)), metalLeadMat);
  boltHead.rotation.x = Math.PI / 2;
  boltHead.position.set(0, 1.84, -0.07);
  regGroup.add(boltHead);

  root.add(regGroup);

  // ============================================================================
  // 8. OUTPUT ELECTROLYTIC CAPACITOR C2 (10 µF)
  // ============================================================================
  const c2Group = new THREE.Group();
  c2Group.position.set(5.2, PCB_TOP_Y, 0);

  let c2Tex = createCapacitorSleeveTexture(`${initialParams.outputCapUf} µF`, '25 V', '#0f766e', '#e2e8f0', anisotropy);
  const c2SleeveMat = track(
    new THREE.MeshStandardMaterial({ map: c2Tex, roughness: 0.32, metalness: 0.15 })
  );
  const c2Scalable = new THREE.Group();

  const c2Body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.34, 0.96, 26)), c2SleeveMat);
  c2Body.position.y = 0.56;
  c2Body.rotation.y = Math.PI * 0.15;
  c2Body.castShadow = true;
  c2Body.receiveShadow = true;
  c2Scalable.add(c2Body);

  const c2Top = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.33, 0.05, 24)), brushedAluMat);
  c2Top.position.y = 1.05;
  c2Scalable.add(c2Top);

  c2Group.add(c2Scalable);

  [-0.18, 0.18].forEach((lz) => {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 0.14, 8)), metalLeadMat);
    leg.position.set(0, 0.05, lz);
    c2Group.add(leg);
  });

  root.add(c2Group);

  // ============================================================================
  // 9. OUTPUT CERAMIC DECOUPLING CAPACITOR C3 (0.1 µF)
  // ============================================================================
  const c3Group = new THREE.Group();
  c3Group.position.set(6.15, PCB_TOP_Y, 0);

  let c3Tex = createCeramicDiscTexture(`${initialParams.decouplingCapUf}µF`, anisotropy);
  const c3Mat = track(
    new THREE.MeshStandardMaterial({ map: c3Tex, roughness: 0.42, metalness: 0.04 })
  );

  // Dipped amber ceramic disc
  const c3Disc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.29, 0.29, 0.14, 24)), c3Mat);
  c3Disc.rotation.z = Math.PI / 2;
  c3Disc.position.set(0, 0.52, 0);
  c3Disc.castShadow = true;
  c3Group.add(c3Disc);

  [-0.16, 0.16].forEach((lz) => {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8)), metalLeadMat);
    leg.position.set(0, 0.18, lz);
    c3Group.add(leg);
  });

  root.add(c3Group);

  // ============================================================================
  // 10. 12 V INCANDESCENT BULB LOAD (Socket + Brass Collar + Glass + Filament)
  // ============================================================================
  const bulbGroup = new THREE.Group();
  bulbGroup.position.set(7.25, PCB_TOP_Y, 0);

  // Phenolic socket base plate
  const socketBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76, 0.84, 0.22, 28)), blackPlasticMat);
  socketBase.position.y = 0.11;
  socketBase.castShadow = true;
  socketBase.receiveShadow = true;
  bulbGroup.add(socketBase);

  // White glazed ceramic inner collar
  const ceramicMat = track(new THREE.MeshStandardMaterial({ color: 0xebeef2, roughness: 0.22, metalness: 0.04 }));
  const ceramicRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.5, 0.56, 0.26, 28)), ceramicMat);
  ceramicRing.position.y = 0.34;
  ceramicRing.castShadow = true;
  bulbGroup.add(ceramicRing);

  // Threaded brass Edison screw collar
  const screwCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.44, 0.48, 28)), brassMat);
  screwCollar.position.y = 0.62;
  screwCollar.castShadow = true;
  bulbGroup.add(screwCollar);

  // Raised thread rings
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.43, 0.025, 8, 28)), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.48 + i * 0.13;
    bulbGroup.add(ring);
  }

  // Two side brass screw terminals into PCB
  [-0.55, 0.55].forEach((tz) => {
    const term = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 12)), brassMat);
    term.position.set(0, 0.12, tz);
    bulbGroup.add(term);
  });

  // Internal glass stem & vertical filament supports
  const stem = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.06, 0.14, 0.62, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, transparent: true, opacity: 0.55 }))
  );
  stem.position.y = 1.08;
  bulbGroup.add(stem);

  [-0.18, 0.18].forEach((sx) => {
    const support = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 6)), metalLeadMat);
    support.position.set(sx, 1.38, 0);
    bulbGroup.add(support);
  });

  // Glowing tungsten filament arch coil
  const filCurvePoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const x = -0.18 + u * 0.36;
    const y = 1.62 + Math.sin(u * Math.PI) * 0.22 + Math.sin(u * Math.PI * 10) * 0.025;
    const z = Math.cos(u * Math.PI * 10) * 0.025;
    filCurvePoints.push(new THREE.Vector3(x, y, z));
  }
  const filamentGeo = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(filCurvePoints), 48, 0.022, 8, false));
  const filamentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b3f46,
      metalness: 0.6,
      roughness: 0.4,
      emissive: 0xffb336,
      emissiveIntensity: 0,
    })
  );
  const filamentMesh = new THREE.Mesh(filamentGeo, filamentMat);
  bulbGroup.add(filamentMesh);

  // Outer lathe teardrop glass bulb envelope (depthWrite: false, renderOrder: 4)
  const bulbPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.39, 0.78),
    new THREE.Vector2(0.41, 0.98),
    new THREE.Vector2(0.55, 1.24),
    new THREE.Vector2(0.73, 1.56),
    new THREE.Vector2(0.76, 1.84),
    new THREE.Vector2(0.66, 2.12),
    new THREE.Vector2(0.42, 2.34),
    new THREE.Vector2(0.16, 2.44),
    new THREE.Vector2(0.0, 2.46),
  ];
  const bulbGlassGeo = track(new THREE.LatheGeometry(bulbPoints, 32));
  const bulbGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f8ff,
      roughness: 0.08,
      metalness: 0,
      transmission: isSoftwareGl ? 0 : 0.9,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.96,
      ior: 1.52,
      thickness: 0.25,
      clearcoat: 1.0,
      depthWrite: false,
      emissive: 0xffc663,
      emissiveIntensity: 0,
    })
  );
  const bulbGlass = new THREE.Mesh(bulbGlassGeo, bulbGlassMat);
  bulbGlass.renderOrder = 4;
  bulbGroup.add(bulbGlass);

  // Additive soft radial glow halo sprite around filament
  const glowTex = track(createSoftParticleTexture('glow'));
  const glowSpriteMat = track(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffcc66,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const bulbHalo = new THREE.Sprite(glowSpriteMat);
  bulbHalo.position.set(0, 1.72, 0);
  bulbHalo.scale.set(2.4, 2.4, 1);
  bulbHalo.renderOrder = 6;
  bulbGroup.add(bulbHalo);

  // Real dynamic PointLight illuminating PCB and neighboring capacitors
  const bulbPointLight = new THREE.PointLight(0xffcb6b, 0, 14, 1.6);
  bulbPointLight.position.set(7.25, PCB_TOP_Y + 1.85, 0.15);
  root.add(bulbPointLight);

  // Fault fire flicker light
  const firePointLight = new THREE.PointLight(0xff6b1a, 0, 11, 1.7);
  firePointLight.position.set(0, 2, 0);
  root.add(firePointLight);

  root.add(bulbGroup);

  // ============================================================================
  // 11. ANIMATED 3D CURRENT FLOW CHARGE BEADS (InstancedMesh)
  // ============================================================================
  const flowPaths: FlowPath[] = [
    buildFlowPath([[-6.3, -1.6], [-4.9, -1.8], [-3.5, -1.8], [-3.0, -1.35]], 8, 'primary'),
    buildFlowPath([[-3.0, 1.35], [-6.3, 1.6]], 6, 'primary'),
    buildFlowPath([[-1.55, -1.35], [-0.85, -1.35]], 3, 'secondary'),
    buildFlowPath([[-0.85, 1.35], [-1.55, 1.35]], 3, 'secondary'),
    buildFlowPath([[0.85, -1.35], [2.05, -1.35], [3.35, -1.35], [3.35, -0.55]], 7, 'unreg'),
    buildFlowPath([[4.25, -0.55], [4.25, -1.35], [7.25, -1.35], [7.25, -0.55]], 8, 'reg'),
    buildFlowPath([[7.25, 0.55], [7.25, 1.35], [0.85, 1.35]], 12, 'gnd'),
  ];
  const totalBeads = flowPaths.reduce((acc, p) => acc + p.count, 0);
  const beadGeo = track(new THREE.SphereGeometry(0.082, 10, 10));
  const beadMat = track(
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
  );
  const flowMesh = new THREE.InstancedMesh(beadGeo, beadMat, totalBeads);
  flowMesh.frustumCulled = false;
  root.add(flowMesh);

  let flowPhase = 0;

  // ============================================================================
  // 12. LABEL ANCHORS & SMOKE ORIGINS
  // ============================================================================
  const anchors: LabelAnchor[] = [
    { id: 'ac', pos: new THREE.Vector3(-6.3, PCB_TOP_Y + 1.85, 0) },
    { id: 'fuse', pos: new THREE.Vector3(-4.2, PCB_TOP_Y + 0.95, -1.8) },
    { id: 'transformer', pos: new THREE.Vector3(-2.25, PCB_TOP_Y + 2.55, 0) },
    { id: 'bridge', pos: new THREE.Vector3(0.0, PCB_TOP_Y + 1.05, 0) },
    { id: 'c1', pos: new THREE.Vector3(2.05, PCB_TOP_Y + 2.25, 0) },
    { id: 'regulator', pos: new THREE.Vector3(3.8, PCB_TOP_Y + 2.65, -0.55) },
    { id: 'c2', pos: new THREE.Vector3(5.2, PCB_TOP_Y + 1.48, 0) },
    { id: 'c3', pos: new THREE.Vector3(6.15, PCB_TOP_Y + 1.15, 0) },
    { id: 'bulb', pos: new THREE.Vector3(7.25, PCB_TOP_Y + 2.85, 0) },
  ];

  const smokeOrigins: CircuitRig['smokeOrigins'] = {
    fuse: new THREE.Vector3(-4.2, PCB_TOP_Y + 0.55, -1.8),
    transformer: new THREE.Vector3(-2.25, PCB_TOP_Y + 2.15, 0),
    bridge: new THREE.Vector3(0, PCB_TOP_Y + 0.55, 0),
    cap1: new THREE.Vector3(2.05, PCB_TOP_Y + 1.95, 0),
    regulator: new THREE.Vector3(3.8, PCB_TOP_Y + 2.05, -0.55),
    bulb: new THREE.Vector3(7.25, PCB_TOP_Y + 2.0, 0),
  };

  // Track last texture key so we only regenerate CanvasTextures when values actually change
  let lastKey = '';

  const updateDynamicTextures = (params: CircuitParams, maxAniso: number) => {
    const key = [
      params.acVoltageRms,
      params.acFrequency,
      params.powerOn,
      params.transformerSecVrms,
      params.filterCapUf,
      params.regulatorVout,
      params.outputCapUf,
      params.decouplingCapUf,
    ].join('|');

    if (key === lastKey) return;
    lastKey = key;

    // AC Source face
    const newAcTex = createAcSourceTexture(params.acVoltageRms, params.acFrequency, params.powerOn, maxAniso);
    acFaceMat.map = newAcTex;
    acFaceMat.emissiveIntensity = params.powerOn ? 0.35 : 0;
    acFaceMat.needsUpdate = true;
    acFaceTex.dispose();
    acFaceTex = newAcTex;

    // Switch tilt
    acSwitch.rotation.z = params.powerOn ? 0.18 : -0.18;

    // Transformer plate
    const newTxTex = createTransformerLabelTexture(params.acVoltageRms, params.transformerSecVrms, maxAniso);
    txLabelMat.map = newTxTex;
    txLabelMat.needsUpdate = true;
    txLabelTex.dispose();
    txLabelTex = newTxTex;

    // C1 wrap + subtle physical size change
    const newC1Tex = createCapacitorSleeveTexture(`${params.filterCapUf} µF`, '35 V', '#1d4ed8', '#e2e8f0', maxAniso);
    c1SleeveMat.map = newC1Tex;
    c1SleeveMat.needsUpdate = true;
    c1Tex.dispose();
    c1Tex = newC1Tex;
    const c1Scale = THREE.MathUtils.clamp(0.76 + Math.log10(Math.max(100, params.filterCapUf)) * 0.085, 0.85, 1.24);
    c1Scalable.scale.set(c1Scale, Math.min(1.22, c1Scale * 1.03), c1Scale);

    // Regulator etched face
    const modelStr = `LM78${String(Math.round(params.regulatorVout)).padStart(2, '0')}`;
    const newRegTex = createRegulatorFaceTexture(modelStr, maxAniso);
    regFaceMat.map = newRegTex;
    regFaceMat.needsUpdate = true;
    regFaceTex.dispose();
    regFaceTex = newRegTex;

    // C2 wrap
    const newC2Tex = createCapacitorSleeveTexture(`${params.outputCapUf} µF`, '25 V', '#0f766e', '#e2e8f0', maxAniso);
    c2SleeveMat.map = newC2Tex;
    c2SleeveMat.needsUpdate = true;
    c2Tex.dispose();
    c2Tex = newC2Tex;
    const c2Scale = THREE.MathUtils.clamp(0.88 + params.outputCapUf / 250, 0.9, 1.22);
    c2Scalable.scale.set(c2Scale, c2Scale, c2Scale);

    // C3 disc
    const newC3Tex = createCeramicDiscTexture(`${params.decouplingCapUf}µF`, maxAniso);
    c3Mat.map = newC3Tex;
    c3Mat.needsUpdate = true;
    c3Tex.dispose();
    c3Tex = newC3Tex;
  };

  const updateSimulationVisuals: CircuitRig['updateSimulationVisuals'] = (
    dt,
    elapsed,
    params,
    readings,
    showCurrentFlow,
    damage
  ) => {
    // 1. Fuse intact vs blown
    const fuseOpen = damage.fuseBlown || params.fault === 'fuse_open';
    fuseWireIntact.visible = !fuseOpen;
    fuseStubL.visible = fuseOpen;
    fuseStubR.visible = fuseOpen;
    fuseWireMat.emissiveIntensity = fuseOpen ? 0 : readings.fuseGlow * 3.8;
    fuseGlassMat.color.setHex(fuseOpen ? 0x525761 : 0xe6f2ff);
    fuseGlassMat.opacity = fuseOpen ? (isSoftwareGl ? 0.62 : 0.72) : (isSoftwareGl ? 0.34 : 0.95);

    // 2. Capacitor C1 reversed bulge
    const capSwollen = params.fault === 'cap_reversed' || damage.capBurst;
    c1TopCap.position.y = capSwollen ? 1.96 : 1.83;
    c1TopCap.rotation.z = capSwollen ? 0.14 : 0;
    c1TopCap.scale.set(capSwollen ? 1.06 : 1, capSwollen ? 1.8 : 1, capSwollen ? 1.06 : 1);

    // 3. Transformer thermal glow
    const txGlow = readings.transformerHeatGlow * (0.75 + 0.25 * Math.sin(elapsed * 16));
    coreMat.emissiveIntensity = txGlow * 0.65;
    primaryCoilMat.emissiveIntensity = txGlow * 1.45;

    // 4. Bridge diodes thermal / alternating conduction hint
    const acActive = params.powerOn && !fuseOpen && readings.secondaryRmsV > 0.5;
    const acWave = Math.sin(elapsed * 5.0);
    diodeBodyMats.forEach((mat, idx) => {
      if (params.fault === 'diode_open' && idx === 1) {
        mat.emissive.setHex(0xff3300);
        mat.emissiveIntensity = 1.4 + Math.sin(elapsed * 12) * 0.35;
      } else if (readings.diodeHeatGlow > 0.1) {
        mat.emissive.setHex(0xff5a1f);
        mat.emissiveIntensity = readings.diodeHeatGlow * 0.9;
      } else if (acActive) {
        const conducting = (idx < 2 && acWave > 0) || (idx >= 2 && acWave <= 0);
        mat.emissive.setHex(0x818cf8);
        mat.emissiveIntensity = conducting ? 0.28 : 0.03;
      } else {
        mat.emissiveIntensity = 0;
      }
    });

    // 5. Regulator heatsink thermal glow
    const regGlow = readings.regulatorHeatGlow;
    hsMat.emissiveIntensity = regGlow * 0.72;
    regBodyMat.emissiveIntensity = regGlow * 1.05;
    regFaceMat.emissiveIntensity = regGlow * 0.42;
    regTabMat.emissiveIntensity = regGlow * 0.5;

    // 6. Bulb filament glow, ripple flicker, overvoltage glare, and burnout soot
    if (damage.bulbBurned) {
      filamentMesh.visible = false;
      filamentMat.emissiveIntensity = 0;
      bulbGlassMat.color.setHex(0x3a3e44);
      bulbGlassMat.emissiveIntensity = 0;
      bulbGlassMat.opacity = isSoftwareGl ? 0.65 : 0.78;
      glowSpriteMat.opacity = 0;
      bulbPointLight.intensity = 0;
    } else {
      filamentMesh.visible = true;
      bulbGlassMat.color.setHex(0xf4f8ff);
      bulbGlassMat.opacity = isSoftwareGl ? 0.34 : 0.96;

      // Subtle ripple flicker when regulating fails (dropout or open diode)
      let flicker = 1.0;
      if (!readings.isRegulating && readings.outputRippleVpp > 0.8) {
        const rippleDepth = Math.min(0.45, readings.outputRippleVpp / Math.max(2, readings.outputAvgV) * 0.55);
        flicker = 1.0 - rippleDepth * (0.5 + 0.5 * Math.sin(elapsed * (params.fault === 'diode_open' ? 14 : 26)));
      }

      const b = Math.max(0, readings.bulbBrightness * flicker);

      // Realistic incandescent filament color shift: cherry red -> warm amber -> white-yellow
      if (b < 0.02) {
        filamentMat.emissiveIntensity = 0;
        bulbGlassMat.emissiveIntensity = 0;
        glowSpriteMat.opacity = 0;
        bulbPointLight.intensity = 0;
      } else {
        const tempT = THREE.MathUtils.clamp(b / 1.25, 0, 1);
        _color.setRGB(
          THREE.MathUtils.lerp(1.0, 1.0, tempT),
          THREE.MathUtils.lerp(0.28, 0.88, tempT),
          THREE.MathUtils.lerp(0.05, 0.55, tempT)
        );
        filamentMat.emissive.copy(_color);
        filamentMat.emissiveIntensity = 1.2 + b * 6.5;

        bulbGlassMat.emissive.copy(_color);
        bulbGlassMat.emissiveIntensity = Math.min(1.6, b * 0.42);

        glowSpriteMat.color.copy(_color);
        glowSpriteMat.opacity = Math.min(0.95, b * 0.68);
        const haloSize = 1.2 + b * 2.45;
        bulbHalo.scale.set(haloSize, haloSize, 1);

        bulbPointLight.color.copy(_color);
        bulbPointLight.intensity = b * 14.5;
      }
    }

    // 7. Fault fire flicker light
    if (readings.fireIntensity > 0.1 && readings.smokeTarget !== 'none') {
      const origin = smokeOrigins[readings.smokeTarget];
      firePointLight.position.set(origin.x, origin.y + 0.55, origin.z);
      firePointLight.intensity =
        readings.fireIntensity * (5.5 + 3.2 * Math.sin(elapsed * 23) + 1.4 * Math.cos(elapsed * 37));
    } else {
      firePointLight.intensity = 0;
    }

    // 8. Animated 3D current flow charge beads
    const flowing = showCurrentFlow && params.powerOn && !fuseOpen && (readings.loadCurrentA > 0.01 || params.fault === 'transformer_short' || params.fault === 'cap_reversed');
    flowMesh.visible = flowing;

    if (flowing) {
      const speedScale = THREE.MathUtils.clamp(readings.loadCurrentA * 0.9, 0.25, 2.2);
      flowPhase += dt * speedScale;
      const acOsc = Math.sin(elapsed * 5.2) * 0.22;

      let idx = 0;
      for (const p of flowPaths) {
        for (let k = 0; k < p.count; k++) {
          const baseT = k / p.count;
          let t = baseT;
          if (p.kind === 'primary' || p.kind === 'secondary') {
            t = baseT + acOsc;
            _color.setHex(p.kind === 'primary' ? 0xfbbf24 : 0x60a5fa);
          } else if (damage.bulbBurned) {
            // No current in load loop if bulb burned
            _dummy.scale.setScalar(0.001);
            _dummy.updateMatrix();
            flowMesh.setMatrixAt(idx, _dummy.matrix);
            idx++;
            continue;
          } else if (p.kind === 'unreg') {
            t = baseT + flowPhase * 0.55;
            _color.setHex(0xfb923c);
          } else if (p.kind === 'reg') {
            t = baseT + flowPhase * 0.55;
            _color.setHex(readings.willBurnBulb ? 0xff4d4d : 0x34d399);
          } else {
            t = baseT + flowPhase * 0.45;
            _color.setHex(0x94a3b8);
          }

          samplePath(p, t, _vA);
          _dummy.position.copy(_vA);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          flowMesh.setMatrixAt(idx, _dummy.matrix);
          flowMesh.setColorAt(idx, _color);
          idx++;
        }
      }
      flowMesh.instanceMatrix.needsUpdate = true;
      if (flowMesh.instanceColor) flowMesh.instanceColor.needsUpdate = true;
    }
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
    acFaceTex.dispose();
    txLabelTex.dispose();
    c1Tex.dispose();
    regFaceTex.dispose();
    c2Tex.dispose();
    c3Tex.dispose();
  };

  return {
    root,
    anchors,
    smokeOrigins,
    bulbPointLight,
    firePointLight,
    updateDynamicTextures,
    updateSimulationVisuals,
    dispose,
  };
}
