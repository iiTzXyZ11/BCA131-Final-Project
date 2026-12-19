import * as THREE from 'three';
import { createSoftParticleTexture } from './textures';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
}

/**
 * Zero-GC pooled particle system for smoke plumes, fault fire, and sparks.
 */
export class FaultEffectsSystem {
  public readonly group = new THREE.Group();

  private readonly smokeCount = 90;
  private readonly fireCount = 48;
  private readonly sparkCount = 42;

  private smokeParticles: Particle[] = [];
  private fireParticles: Particle[] = [];
  private sparkParticles: Particle[] = [];

  private smokePositions: Float32Array;
  private smokeAlphas: Float32Array;
  private smokeGeo: THREE.BufferGeometry;
  private smokePoints: THREE.Points;
  private smokeMat: THREE.PointsMaterial;

  private firePositions: Float32Array;
  private fireGeo: THREE.BufferGeometry;
  private firePoints: THREE.Points;
  private fireMat: THREE.PointsMaterial;

  private sparkPositions: Float32Array;
  private sparkGeo: THREE.BufferGeometry;
  private sparkPoints: THREE.Points;
  private sparkMat: THREE.PointsMaterial;

  private smokeTex: THREE.CanvasTexture;
  private fireTex: THREE.CanvasTexture;
  private sparkTex: THREE.CanvasTexture;

  private smokeAccum = 0;
  private fireAccum = 0;

  constructor() {
    this.smokeTex = createSoftParticleTexture('smoke');
    this.fireTex = createSoftParticleTexture('fire');
    this.sparkTex = createSoftParticleTexture('glow');

    // Smoke pool
    this.smokePositions = new Float32Array(this.smokeCount * 3);
    this.smokeAlphas = new Float32Array(this.smokeCount);
    for (let i = 0; i < this.smokeCount; i++) {
      this.smokeParticles.push({
        active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 2.5, size: 1,
      });
      this.smokePositions[i * 3 + 1] = -100;
    }
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePositions, 3));
    this.smokeMat = new THREE.PointsMaterial({
      map: this.smokeTex,
      color: 0xaab2bc,
      size: 1.55,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.renderOrder = 10;
    this.group.add(this.smokePoints);

    // Fire pool
    this.firePositions = new Float32Array(this.fireCount * 3);
    for (let i = 0; i < this.fireCount; i++) {
      this.fireParticles.push({
        active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 0.6, size: 1,
      });
      this.firePositions[i * 3 + 1] = -100;
    }
    this.fireGeo = new THREE.BufferGeometry();
    this.fireGeo.setAttribute('position', new THREE.BufferAttribute(this.firePositions, 3));
    this.fireMat = new THREE.PointsMaterial({
      map: this.fireTex,
      color: 0xffaa33,
      size: 1.15,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.firePoints = new THREE.Points(this.fireGeo, this.fireMat);
    this.firePoints.frustumCulled = false;
    this.firePoints.renderOrder = 11;
    this.group.add(this.firePoints);

    // Sparks pool
    this.sparkPositions = new Float32Array(this.sparkCount * 3);
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparkParticles.push({
        active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 0.65, size: 1,
      });
      this.sparkPositions[i * 3 + 1] = -100;
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkMat = new THREE.PointsMaterial({
      map: this.sparkTex,
      color: 0xffe8a3,
      size: 0.32,
      sizeAttenuation: true,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 12;
    this.group.add(this.sparkPoints);
  }

  public burstSparks(origin: THREE.Vector3, count = 20): void {
    let spawned = 0;
    for (let i = 0; i < this.sparkCount && spawned < count; i++) {
      const p = this.sparkParticles[i];
      if (!p.active) {
        p.active = true;
        p.x = origin.x + (Math.random() - 0.5) * 0.2;
        p.y = origin.y + (Math.random() - 0.5) * 0.2;
        p.z = origin.z + (Math.random() - 0.5) * 0.2;
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 2.8;
        p.vx = Math.cos(angle) * speed;
        p.vy = 2.2 + Math.random() * 3.0;
        p.vz = Math.sin(angle) * speed;
        p.age = 0;
        p.maxAge = 0.45 + Math.random() * 0.35;
        spawned++;
      }
    }
  }

  public clearAll(): void {
    for (let i = 0; i < this.smokeCount; i++) {
      this.smokeParticles[i].active = false;
      this.smokePositions[i * 3 + 1] = -100;
    }
    for (let i = 0; i < this.fireCount; i++) {
      this.fireParticles[i].active = false;
      this.firePositions[i * 3 + 1] = -100;
    }
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparkParticles[i].active = false;
      this.sparkPositions[i * 3 + 1] = -100;
    }
    this.smokeGeo.attributes.position.needsUpdate = true;
    this.fireGeo.attributes.position.needsUpdate = true;
    this.sparkGeo.attributes.position.needsUpdate = true;
  }

  public update(
    dt: number,
    elapsed: number,
    origin: THREE.Vector3 | null,
    smokeIntensity: number,
    fireIntensity: number
  ): void {
    // Emit smoke
    if (origin && smokeIntensity > 0.05) {
      this.smokeAccum += dt * (8 + smokeIntensity * 22);
      while (this.smokeAccum >= 1) {
        this.smokeAccum -= 1;
        this.spawnSmoke(origin, smokeIntensity);
      }
      // Tint darker when fire is active
      this.smokeMat.color.setHex(fireIntensity > 0.35 ? 0x565c66 : 0xaab2bc);
    }

    // Emit fire
    if (origin && fireIntensity > 0.08) {
      this.fireAccum += dt * (18 + fireIntensity * 38);
      while (this.fireAccum >= 1) {
        this.fireAccum -= 1;
        this.spawnFire(origin, fireIntensity);
      }
    }

    // Update smoke
    let anySmokeChanged = false;
    for (let i = 0; i < this.smokeCount; i++) {
      const p = this.smokeParticles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.smokePositions[i * 3 + 1] = -100;
        anySmokeChanged = true;
        continue;
      }
      p.x += (p.vx + Math.sin(elapsed * 2.1 + i) * 0.28) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + Math.cos(elapsed * 1.7 + i * 0.6) * 0.22) * dt;
      p.vy *= 0.992;
      this.smokePositions[i * 3] = p.x;
      this.smokePositions[i * 3 + 1] = p.y;
      this.smokePositions[i * 3 + 2] = p.z;
      this.smokeAlphas[i] = 1 - p.age / p.maxAge;
      anySmokeChanged = true;
    }
    if (anySmokeChanged) this.smokeGeo.attributes.position.needsUpdate = true;

    // Update fire
    let anyFireChanged = false;
    for (let i = 0; i < this.fireCount; i++) {
      const p = this.fireParticles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.firePositions[i * 3 + 1] = -100;
        anyFireChanged = true;
        continue;
      }
      p.x += (p.vx + Math.sin(elapsed * 14 + i) * 0.35) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + Math.cos(elapsed * 12 + i) * 0.35) * dt;
      this.firePositions[i * 3] = p.x;
      this.firePositions[i * 3 + 1] = p.y;
      this.firePositions[i * 3 + 2] = p.z;
      anyFireChanged = true;
    }
    if (anyFireChanged) this.fireGeo.attributes.position.needsUpdate = true;

    // Update sparks
    let anySparkChanged = false;
    for (let i = 0; i < this.sparkCount; i++) {
      const p = this.sparkParticles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge || p.y < 0.05) {
        p.active = false;
        this.sparkPositions[i * 3 + 1] = -100;
        anySparkChanged = true;
        continue;
      }
      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.sparkPositions[i * 3] = p.x;
      this.sparkPositions[i * 3 + 1] = p.y;
      this.sparkPositions[i * 3 + 2] = p.z;
      anySparkChanged = true;
    }
    if (anySparkChanged) this.sparkGeo.attributes.position.needsUpdate = true;
  }

  private spawnSmoke(origin: THREE.Vector3, intensity: number): void {
    for (let i = 0; i < this.smokeCount; i++) {
      const p = this.smokeParticles[i];
      if (!p.active) {
        p.active = true;
        p.x = origin.x + (Math.random() - 0.5) * 0.45;
        p.y = origin.y + Math.random() * 0.2;
        p.z = origin.z + (Math.random() - 0.5) * 0.45;
        p.vx = (Math.random() - 0.5) * 0.35;
        p.vy = 1.05 + intensity * 1.1 + Math.random() * 0.45;
        p.vz = (Math.random() - 0.5) * 0.35;
        p.age = 0;
        p.maxAge = 2.0 + Math.random() * 1.4;
        return;
      }
    }
  }

  private spawnFire(origin: THREE.Vector3, intensity: number): void {
    for (let i = 0; i < this.fireCount; i++) {
      const p = this.fireParticles[i];
      if (!p.active) {
        p.active = true;
        p.x = origin.x + (Math.random() - 0.5) * 0.55;
        p.y = origin.y + Math.random() * 0.15;
        p.z = origin.z + (Math.random() - 0.5) * 0.55;
        p.vx = (Math.random() - 0.5) * 0.4;
        p.vy = 1.4 + intensity * 1.4 + Math.random() * 0.6;
        p.vz = (Math.random() - 0.5) * 0.4;
        p.age = 0;
        p.maxAge = 0.28 + Math.random() * 0.26;
        return;
      }
    }
  }

  public dispose(): void {
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.fireGeo.dispose();
    this.fireMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.smokeTex.dispose();
    this.fireTex.dispose();
    this.sparkTex.dispose();
  }
}
