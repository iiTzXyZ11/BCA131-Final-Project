import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  anisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the high-resolution green PCB top artwork with copper traces,
 * solder pads, silkscreen outlines, HV barrier, and schematic node labels.
 */
export function createPcbTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 2048;
  const H = 896;
  const [c, ctx] = makeCanvas(W, H);

  // World board spans X: [-8.4, +8.4] (width 16.8), Z: [-3.6, +3.6] (height 7.2)
  const wx = (x: number) => ((x + 8.4) / 16.8) * W;
  const wz = (z: number) => ((z + 3.6) / 7.2) * H;

  // Base emerald FR-4 solder mask
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0c3f30');
  grad.addColorStop(0.5, '#104c3a');
  grad.addColorStop(1, '#0b382b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle woven fiberglass crosshatch grain
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let i = 0; i < W; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, H);
    ctx.stroke();
  }
  for (let j = 0; j < H; j += 16) {
    ctx.beginPath();
    ctx.moveTo(0, j);
    ctx.lineTo(W, j);
    ctx.stroke();
  }

  // Subtle ground pour tint under secondary DC side
  ctx.fillStyle = 'rgba(24, 110, 82, 0.25)';
  ctx.fillRect(wx(-1.6), wz(-3.35), wx(8.1) - wx(-1.6), wz(3.35) - wz(-3.35));

  // Corner mounting border silkscreen
  ctx.strokeStyle = 'rgba(240, 248, 244, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // High-Voltage isolation barrier under transformer
  ctx.save();
  ctx.setLineDash([22, 16]);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(wx(-2.25), wz(-3.3));
  ctx.lineTo(wx(-2.25), wz(3.3));
  ctx.stroke();
  ctx.restore();

  // Bridge rectifier lavender/indigo subtle zone (echoing user schematic)
  ctx.fillStyle = 'rgba(108, 99, 210, 0.16)';
  ctx.strokeStyle = 'rgba(196, 192, 255, 0.65)';
  ctx.lineWidth = 3;
  roundRect(ctx, wx(-0.98), wz(-1.95), wx(0.98) - wx(-0.98), wz(1.95) - wz(-1.95), 22);
  ctx.fill();
  ctx.stroke();

  // LM7812 teal zone
  ctx.fillStyle = 'rgba(20, 184, 166, 0.12)';
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.5)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, wx(2.95), wz(-1.65), wx(4.65) - wx(2.95), wz(0.85) - wz(-1.65), 18);
  ctx.fill();
  ctx.stroke();

  // Helper to draw thick raised solder-masked copper trace
  const drawTrace = (points: Array<[number, number]>, width: number, color = '#d4a14c') => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Dark outline halo
    ctx.strokeStyle = 'rgba(5, 22, 16, 0.65)';
    ctx.lineWidth = width + 8;
    ctx.beginPath();
    points.forEach(([x, z], idx) => (idx === 0 ? ctx.moveTo(wx(x), wz(z)) : ctx.lineTo(wx(x), wz(z))));
    ctx.stroke();
    // Bright copper / tin trace
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, z], idx) => (idx === 0 ? ctx.moveTo(wx(x), wz(z)) : ctx.lineTo(wx(x), wz(z))));
    ctx.stroke();
  };

  // Primary AC traces (230 V AC -> Fuse -> Transformer Primary)
  drawTrace(
    [
      [-6.3, -1.6],
      [-5.1, -1.6],
      [-4.9, -1.8],
    ],
    18,
    '#e3aa55'
  );
  drawTrace(
    [
      [-3.5, -1.8],
      [-3.2, -1.8],
      [-3.0, -1.35],
    ],
    18,
    '#e3aa55'
  );
  drawTrace(
    [
      [-6.3, 1.6],
      [-3.2, 1.6],
      [-3.0, 1.35],
    ],
    18,
    '#c8d4dc'
  );

  // Secondary AC traces (Transformer Secondary -> Bridge ~)
  drawTrace(
    [
      [-1.55, -1.35],
      [-0.85, -1.35],
    ],
    18,
    '#b8d0e8'
  );
  drawTrace(
    [
      [-1.55, 1.35],
      [-0.85, 1.35],
    ],
    18,
    '#b8d0e8'
  );

  // Unregulated DC+ rail (Bridge + -> C1 + -> LM7812 IN)
  drawTrace(
    [
      [0.85, -1.35],
      [2.05, -1.35],
      [3.35, -1.35],
      [3.35, -0.55],
    ],
    22,
    '#e8a84b'
  );

  // Regulated +12V rail (LM7812 OUT -> C2 + -> C3 + -> Bulb +)
  drawTrace(
    [
      [4.25, -0.55],
      [4.25, -1.35],
      [5.2, -1.35],
      [6.15, -1.35],
      [7.25, -1.35],
      [7.25, -0.55],
    ],
    22,
    '#f2b658'
  );

  // Common Ground (GND / -) rail
  drawTrace(
    [
      [0.85, 1.35],
      [2.05, 1.35],
      [3.8, 1.35],
      [5.2, 1.35],
      [6.15, 1.35],
      [7.25, 1.35],
      [7.25, 0.55],
    ],
    24,
    '#cbd5e1'
  );
  // LM7812 GND vertical branch
  drawTrace(
    [
      [3.8, -0.55],
      [3.8, 1.35],
    ],
    18,
    '#cbd5e1'
  );

  // Vertical capacitor pads connecting rails
  const capPads: Array<[number, number]> = [
    [2.05, -1.35], [2.05, -0.55], [2.05, 0.55], [2.05, 1.35],
    [5.2, -1.35], [5.2, -0.5], [5.2, 0.5], [5.2, 1.35],
    [6.15, -1.35], [6.15, -0.45], [6.15, 0.45], [6.15, 1.35],
  ];
  drawTrace([[2.05, -1.35], [2.05, -0.48]], 14, '#e8a84b');
  drawTrace([[2.05, 0.48], [2.05, 1.35]], 14, '#cbd5e1');
  drawTrace([[5.2, -1.35], [5.2, -0.45]], 12, '#f2b658');
  drawTrace([[5.2, 0.45], [5.2, 1.35]], 12, '#cbd5e1');
  drawTrace([[6.15, -1.35], [6.15, -0.42]], 10, '#f2b658');
  drawTrace([[6.15, 0.42], [6.15, 1.35]], 10, '#cbd5e1');

  // Plated solder pads
  const drawPad = (x: number, z: number, r = 18) => {
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(wx(x), wz(z), r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#0c231c';
    ctx.beginPath();
    ctx.arc(wx(x), wz(z), r * 0.4, 0, Math.PI * 2);
    ctx.fill();
  };

  [
    [-6.3, -1.6], [-6.3, 1.6],
    [-4.9, -1.8], [-3.5, -1.8],
    [-3.0, -1.35], [-3.0, 1.35],
    [-1.55, -1.35], [-1.55, 1.35],
    [-0.85, -1.35], [-0.85, 1.35],
    [0.85, -1.35], [0.85, 1.35],
    [3.35, -0.55], [3.8, -0.55], [4.25, -0.55],
    [7.25, -0.55], [7.25, 0.55],
    ...capPads,
  ].forEach(([x, z]) => drawPad(x, z, 15));

  // Crisp white silkscreen text directly on PCB
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('230 V AC', wx(-6.3), wz(2.65));
  ctx.fillText('FUSE', wx(-4.2), wz(-2.75));
  ctx.fillText('TX 230:15V', wx(-2.25), wz(2.7));
  ctx.fillText('BRIDGE 4×1N4007', wx(0.0), wz(2.6));
  ctx.fillText('C1', wx(2.05), wz(2.35));
  ctx.fillText('LM7812', wx(3.8), wz(-2.05));
  ctx.fillText('C2', wx(5.2), wz(2.35));
  ctx.fillText('C3', wx(6.15), wz(2.35));
  ctx.fillText('LOAD BULB', wx(7.25), wz(2.35));

  // Polarity & pin labels
  ctx.font = 'bold 24px "JetBrains Mono", monospace';
  ctx.fillStyle = '#fde68a';
  ctx.fillText('+', wx(1.65), wz(-0.85));
  ctx.fillText('+', wx(4.82), wz(-0.85));
  ctx.fillText('+', wx(0.9), wz(-1.68));
  ctx.fillText('~', wx(-0.85), wz(-1.68));
  ctx.fillText('~', wx(-0.85), wz(1.75));
  ctx.fillText('+12 V RAIL', wx(5.7), wz(-2.1));

  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('−', wx(1.65), wz(0.98));
  ctx.fillText('−', wx(4.82), wz(0.98));
  ctx.fillText('−', wx(0.9), wz(1.78));
  ctx.fillText('GND / −', wx(4.6), wz(1.88));
  ctx.fillText('IN  GND  OUT', wx(3.8), wz(0.05));

  // Caution banner on primary side
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillText('⚡ HIGH VOLTAGE AC', wx(-4.45), wz(3.02));

  // Subtle decorative title bottom-right
  ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('LINEAR PSU LAB · REV 1', W - 54, H - 40);

  return finalizeColorTex(c, anisotropy);
}

/**
 * Generates radial electrolytic capacitor sleeve wrap texture (e.g. "2200 µF 35V")
 */
export function createCapacitorSleeveTexture(
  valueLabel: string,
  voltageRating: string,
  baseHex: string,
  stripeHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle vertical sheen variation
  const g = ctx.createLinearGradient(0, 0, 1024, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.06)');
  g.addColorStop(0.3, 'rgba(0,0,0,0.05)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.09)');
  g.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // Negative polarity stripe
  ctx.fillStyle = stripeHex;
  ctx.fillRect(790, 0, 118, 512);
  ctx.fillStyle = baseHex;
  ctx.font = 'bold 72px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  for (let y = 90; y < 480; y += 155) {
    ctx.fillText('−', 849, y);
  }

  // Printed specs twice around cylinder
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  [256, 565].forEach((cx) => {
    ctx.font = 'bold 76px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(valueLabel, cx, 210);
    ctx.font = '600 50px "JetBrains Mono", monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(voltageRating, cx, 300);
    ctx.font = '500 32px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(241,245,249,0.75)';
    ctx.fillText('105°C · ELECTROLYTIC', cx, 365);
    ctx.fillStyle = '#f8fafc';
  });

  return finalizeColorTex(c, anisotropy);
}

/**
 * Generates ceramic disc capacitor face marking ("104" / "0.1 µF")
 */
export function createCeramicDiscTexture(label: string, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#d98a2b';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle epoxy mottling
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(120, 62, 10, ${Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 8, 8);
  }

  ctx.fillStyle = '#1e160d';
  ctx.font = 'bold 76px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('104', 128, 128);
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.fillText(label, 128, 180);

  return finalizeColorTex(c, anisotropy);
}

/**
 * Generates TO-220 LM78xx laser-etched package face texture
 */
export function createRegulatorFaceTexture(modelLabel: string, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1b1f25';
  ctx.fillRect(0, 0, 512, 512);

  // Epoxy matte micro-grain
  for (let i = 0; i < 1600; i++) {
    const v = 25 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }

  // Subtle border line
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, 468, 468);

  // Laser-etched white/silver marking
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.font = 'bold 92px "JetBrains Mono", monospace';
  ctx.fillText(modelLabel, 256, 220);

  ctx.font = '600 40px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('LINEAR REG', 256, 305);

  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.fillStyle = '#5eead4';
  ctx.fillText('IN     GND     OUT', 256, 445);

  return finalizeColorTex(c, anisotropy);
}

/**
 * Generates laminated silicon-steel transformer core texture
 */
export function createLaminatedSteelTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#333b45';
  ctx.fillRect(0, 0, 512, 512);

  // Horizontal stacked lamination plates
  for (let y = 0; y < 512; y += 8) {
    const shade = 48 + ((y * 13) % 24);
    ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
    ctx.fillRect(0, y, 512, 6);
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, y + 6, 512, 2);
  }

  const tex = finalizeColorTex(c, anisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates transformer nameplate label texture
 */
export function createTransformerLabelTexture(
  primaryV: number,
  secV: number,
  anisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 220);
  ctx.fillStyle = '#18202a';
  ctx.fillRect(0, 0, 512, 220);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 200);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = 'bold 58px "JetBrains Mono", monospace';
  ctx.fillText(`${Math.round(primaryV)}V : ${secV.toFixed(1).replace(/\.0$/, '')}V`, 256, 108);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('STEP-DOWN TX', 256, 168);

  return finalizeColorTex(c, anisotropy);
}

/**
 * Generates AC mains source faceplate texture
 */
export function createAcSourceTexture(
  voltageRms: number,
  freqHz: number,
  powerOn: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = '#1c232d';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = powerOn ? '#f59e0b' : '#475569';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 484, 292);

  // Small oscilloscope sine icon box
  ctx.fillStyle = '#0f141a';
  roundRect(ctx, 42, 42, 136, 98, 12);
  ctx.fill();
  ctx.strokeStyle = powerOn ? '#fbbf24' : '#475569';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const px = 56 + (i / 40) * 108;
    const py = 91 - Math.sin((i / 40) * Math.PI * 2) * 28;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = powerOn ? '#f8fafc' : '#64748b';
  ctx.font = 'bold 64px "JetBrains Mono", monospace';
  ctx.fillText(`${Math.round(voltageRms)}V`, 204, 102);
  ctx.font = '600 32px "JetBrains Mono", monospace';
  ctx.fillStyle = powerOn ? '#f59e0b' : '#64748b';
  ctx.fillText(`AC · ${freqHz} Hz`, 204, 148);

  ctx.textAlign = 'center';
  ctx.fillStyle = powerOn ? '#cbd5e1' : '#475569';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(powerOn ? 'MAINS SUPPLY ON' : 'MAINS SWITCHED OFF', 256, 250);

  return finalizeColorTex(c, anisotropy);
}

/**
 * Generates radial contact shadow texture placed beneath the workbench chassis
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const g = ctx.createRadialGradient(256, 256, 60, 256, 256, 240);
  g.addColorStop(0, 'rgba(0,0,0,0.58)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft radial glow sprite for bulb halo, smoke puff, fire flame, and sparks
 */
export function createSoftParticleTexture(mode: 'glow' | 'smoke' | 'fire'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  if (mode === 'glow') {
    g.addColorStop(0, 'rgba(255, 250, 215, 1.0)');
    g.addColorStop(0.28, 'rgba(255, 200, 95, 0.72)');
    g.addColorStop(0.65, 'rgba(255, 130, 30, 0.22)');
    g.addColorStop(1, 'rgba(255, 90, 0, 0.0)');
  } else if (mode === 'fire') {
    g.addColorStop(0, 'rgba(255, 252, 200, 0.98)');
    g.addColorStop(0.35, 'rgba(255, 160, 30, 0.85)');
    g.addColorStop(0.7, 'rgba(220, 48, 12, 0.45)');
    g.addColorStop(1, 'rgba(120, 10, 0, 0.0)');
  } else {
    g.addColorStop(0, 'rgba(180, 186, 194, 0.78)');
    g.addColorStop(0.45, 'rgba(110, 118, 128, 0.48)');
    g.addColorStop(0.8, 'rgba(60, 66, 74, 0.16)');
    g.addColorStop(1, 'rgba(40, 44, 50, 0.0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dark matte ESD lab mat bench texture with faint millimeter grid
 */
export function createBenchSurfaceTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 1024);
  ctx.fillStyle = '#18202a';
  ctx.fillRect(0, 0, 1024, 1024);

  // Fine anti-static mat speckle
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.015})`;
    ctx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }

  // Subtle cutting mat grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 1024; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  const tex = finalizeColorTex(c, anisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
