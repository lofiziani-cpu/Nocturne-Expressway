import * as THREE from 'three';
import { createSoftSmokeTexture } from './textures.ts';

interface PuffParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
}

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

export interface ParticleSystems {
  group: THREE.Group;
  emitTireSmoke: (pos: THREE.Vector3, vel: THREE.Vector3, intensity: number) => void;
  emitWaterSpray: (pos: THREE.Vector3, vel: THREE.Vector3, intensity: number) => void;
  emitSparks: (pos: THREE.Vector3, normal: THREE.Vector3, count: number) => void;
  setRainIntensity: (intensity: number) => void;
  update: (dt: number, cameraPos: THREE.Vector3, carVel: THREE.Vector3) => void;
  dispose: () => void;
}

export function createParticleSystems(): ParticleSystems {
  const group = new THREE.Group();

  // 1. THIN, SUBTLE RAIN STREAKS (cool translucent LineSegments centered on camera)
  const rainCount = 720;
  const rainBase = new Float32Array(rainCount * 3);
  const rainPos = new Float32Array(rainCount * 6);
  const rainBoxW = 54;
  const rainBoxH = 24;
  const rainBoxD = 58;

  for (let i = 0; i < rainCount; i++) {
    rainBase[i * 3] = (Math.random() - 0.5) * rainBoxW;
    rainBase[i * 3 + 1] = Math.random() * rainBoxH;
    rainBase[i * 3 + 2] = (Math.random() - 0.5) * rainBoxD;
  }

  const rainGeo = new THREE.BufferGeometry();
  const rainAttr = new THREE.BufferAttribute(rainPos, 3);
  rainGeo.setAttribute('position', rainAttr);

  const rainMat = new THREE.LineBasicMaterial({
    color: '#c8def4',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  group.add(rainLines);

  // 2. TIRE SMOKE & WATER SPRAY (shared pooled instanced soft quads)
  const smokeTex = createSoftSmokeTexture();
  const maxSmoke = 140;
  const maxSpray = 160;

  const smokePool: PuffParticle[] = Array.from({ length: maxSmoke }, () => ({
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    age: 0,
    maxAge: 1,
    scale: 1,
  }));
  const sprayPool: PuffParticle[] = Array.from({ length: maxSpray }, () => ({
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    age: 0,
    maxAge: 0.45,
    scale: 1,
  }));

  const puffPositionsSmoke = new Float32Array(maxSmoke * 3);
  const puffGeoSmoke = new THREE.BufferGeometry();
  puffGeoSmoke.setAttribute('position', new THREE.BufferAttribute(puffPositionsSmoke, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: smokeTex,
    color: '#cbd5e1',
    size: 1.85,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const smokePoints = new THREE.Points(puffGeoSmoke, smokeMat);
  smokePoints.frustumCulled = false;
  group.add(smokePoints);

  const puffPositionsSpray = new Float32Array(maxSpray * 3);
  const puffGeoSpray = new THREE.BufferGeometry();
  puffGeoSpray.setAttribute('position', new THREE.BufferAttribute(puffPositionsSpray, 3));
  const sprayMat = new THREE.PointsMaterial({
    map: smokeTex,
    color: '#93c5fd',
    size: 1.15,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sprayPoints = new THREE.Points(puffGeoSpray, sprayMat);
  sprayPoints.frustumCulled = false;
  group.add(sprayPoints);

  let smokeCursor = 0;
  let sprayCursor = 0;

  const emitTireSmoke = (pos: THREE.Vector3, vel: THREE.Vector3, intensity: number) => {
    const p = smokePool[smokeCursor];
    smokeCursor = (smokeCursor + 1) % maxSmoke;
    p.active = true;
    p.age = 0;
    p.maxAge = 0.75 + Math.random() * 0.45;
    p.pos.copy(pos);
    p.pos.y = 0.16;
    p.vel.set(
      vel.x * 0.22 + (Math.random() - 0.5) * 1.4,
      0.85 + Math.random() * 0.85 * intensity,
      vel.z * 0.22 + (Math.random() - 0.5) * 1.4,
    );
    p.scale = 0.8 + intensity * 0.9;
  };

  const emitWaterSpray = (pos: THREE.Vector3, vel: THREE.Vector3, intensity: number) => {
    const p = sprayPool[sprayCursor];
    sprayCursor = (sprayCursor + 1) % maxSpray;
    p.active = true;
    p.age = 0;
    p.maxAge = 0.34 + Math.random() * 0.22;
    p.pos.copy(pos);
    p.pos.y = 0.12;
    p.vel.set(
      vel.x * 0.18 + (Math.random() - 0.5) * 1.9,
      1.1 + Math.random() * 1.8 * intensity,
      vel.z * 0.18 + (Math.random() - 0.5) * 1.9,
    );
    p.scale = 0.5 + intensity * 0.65;
  };

  // 3. BARRIER COLLISION SPARKS (velocity-aligned bright amber-white streaks)
  const maxSparks = 80;
  const sparkPool: SparkParticle[] = Array.from({ length: maxSparks }, () => ({
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    age: 0,
    maxAge: 0.4,
  }));
  const sparkPos = new Float32Array(maxSparks * 6);
  const sparkGeo = new THREE.BufferGeometry();
  const sparkAttr = new THREE.BufferAttribute(sparkPos, 3);
  sparkGeo.setAttribute('position', sparkAttr);
  const sparkMat = new THREE.LineBasicMaterial({
    color: '#ffbe5c',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkLines = new THREE.LineSegments(sparkGeo, sparkMat);
  sparkLines.frustumCulled = false;
  group.add(sparkLines);

  let sparkCursor = 0;

  const emitSparks = (pos: THREE.Vector3, normal: THREE.Vector3, count: number) => {
    for (let i = 0; i < count; i++) {
      const s = sparkPool[sparkCursor];
      sparkCursor = (sparkCursor + 1) % maxSparks;
      s.active = true;
      s.age = 0;
      s.maxAge = 0.24 + Math.random() * 0.28;
      s.pos.copy(pos);
      s.vel.set(
        normal.x * (3.5 + Math.random() * 6) + (Math.random() - 0.5) * 7,
        2.2 + Math.random() * 5.2,
        normal.z * (3.5 + Math.random() * 6) + (Math.random() - 0.5) * 7,
      );
    }
  };

  const update = (dt: number, cameraPos: THREE.Vector3, carVel: THREE.Vector3) => {
    // Rain updates around camera box, slightly angled into driving motion
    const fallSpeed = 29;
    const streakLen = 0.62;
    const windX = -carVel.x * 0.045;
    const windZ = -carVel.z * 0.045;

    for (let i = 0; i < rainCount; i++) {
      const bi = i * 3;
      let rx = rainBase[bi];
      let ry = rainBase[bi + 1] - fallSpeed * dt;
      let rz = rainBase[bi + 2];

      if (ry < 0) ry += rainBoxH;
      // Keep wrapping cleanly around moving camera
      rx -= carVel.x * dt * 0.72;
      rz -= carVel.z * dt * 0.72;
      if (rx < -rainBoxW * 0.5) rx += rainBoxW;
      if (rx > rainBoxW * 0.5) rx -= rainBoxW;
      if (rz < -rainBoxD * 0.5) rz += rainBoxD;
      if (rz > rainBoxD * 0.5) rz -= rainBoxD;

      rainBase[bi] = rx;
      rainBase[bi + 1] = ry;
      rainBase[bi + 2] = rz;

      const wx = cameraPos.x + rx;
      const wy = ry;
      const wz = cameraPos.z + rz;

      const li = i * 6;
      rainPos[li] = wx;
      rainPos[li + 1] = wy;
      rainPos[li + 2] = wz;
      rainPos[li + 3] = wx + windX * 0.4;
      rainPos[li + 4] = wy + streakLen;
      rainPos[li + 5] = wz + windZ * 0.4;
    }
    rainAttr.needsUpdate = true;

    // Smoke puffs
    for (let i = 0; i < maxSmoke; i++) {
      const p = smokePool[i];
      const si = i * 3;
      if (!p.active) {
        puffPositionsSmoke[si] = 0;
        puffPositionsSmoke[si + 1] = -999;
        puffPositionsSmoke[si + 2] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        puffPositionsSmoke[si + 1] = -999;
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.95);
      puffPositionsSmoke[si] = p.pos.x;
      puffPositionsSmoke[si + 1] = p.pos.y;
      puffPositionsSmoke[si + 2] = p.pos.z;
    }
    (puffGeoSmoke.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Water spray
    for (let i = 0; i < maxSpray; i++) {
      const p = sprayPool[i];
      const si = i * 3;
      if (!p.active) {
        puffPositionsSpray[si] = 0;
        puffPositionsSpray[si + 1] = -999;
        puffPositionsSpray[si + 2] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        puffPositionsSpray[si + 1] = -999;
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.y -= 5.8 * dt;
      if (p.pos.y < 0.05) {
        p.pos.y = 0.05;
        p.vel.y = 0;
      }
      puffPositionsSpray[si] = p.pos.x;
      puffPositionsSpray[si + 1] = p.pos.y;
      puffPositionsSpray[si + 2] = p.pos.z;
    }
    (puffGeoSpray.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Sparks
    for (let i = 0; i < maxSparks; i++) {
      const s = sparkPool[i];
      const li = i * 6;
      if (!s.active) {
        sparkPos[li + 1] = -999;
        sparkPos[li + 4] = -999;
        continue;
      }
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        sparkPos[li + 1] = -999;
        sparkPos[li + 4] = -999;
        continue;
      }
      s.vel.y -= 16.5 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.04) {
        s.pos.y = 0.04;
        s.vel.y = Math.abs(s.vel.y) * 0.42;
      }
      sparkPos[li] = s.pos.x;
      sparkPos[li + 1] = s.pos.y;
      sparkPos[li + 2] = s.pos.z;
      sparkPos[li + 3] = s.pos.x - s.vel.x * 0.036;
      sparkPos[li + 4] = s.pos.y - s.vel.y * 0.036;
      sparkPos[li + 5] = s.pos.z - s.vel.z * 0.036;
    }
    sparkAttr.needsUpdate = true;
  };

  const dispose = () => {
    smokeTex.dispose();
    rainGeo.dispose();
    rainMat.dispose();
    puffGeoSmoke.dispose();
    smokeMat.dispose();
    puffGeoSpray.dispose();
    sprayMat.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
  };

  const setRainIntensity = (intensity: number) => {
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1);
    const activeVerts = Math.floor(rainCount * clamped) * 2;
    rainGeo.setDrawRange(0, activeVerts);
    rainMat.opacity = 0.04 + clamped * 0.22;
  };

  return { group, emitTireSmoke, emitWaterSpray, emitSparks, setRainIntensity, update, dispose };
}
