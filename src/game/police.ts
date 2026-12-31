import * as THREE from 'three';
import { buildFastbackCanopyGeometry, buildSculptedBodyGeometry } from './carModel.ts';
import { createContactShadowTexture, createGlowSpriteTexture } from './textures.ts';
import { testOBBvsAABB } from './collision.ts';
import type { CityBlockAABB } from './openWorldCity.ts';

export interface PoliceUnit {
  group: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  speedMs: number;
  halfWidth: number;
  halfLength: number;
  redBarMat: THREE.MeshBasicMaterial;
  blueBarMat: THREE.MeshBasicMaterial;
  redGlow: THREE.Sprite;
  blueGlow: THREE.Sprite;
  active: boolean;
  flashOffset: number;
}

export interface PolicePursuitSystem {
  group: THREE.Group;
  units: PoliceUnit[];
  wantedStars: number;
  chasing: boolean;
  nearestDist: number;
  addHeat: (amount: number) => void;
  reset: () => void;
  update: (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    blockColliders: CityBlockAABB[],
    enabled: boolean,
  ) => void;
  dispose: () => void;
}

/**
 * Lightweight Police Interceptor pursuit system for Endless Night City.
 * Uses emissive red/blue flashing lightbars + additive glow sprites (zero extra PointLights!)
 * for rock-solid 60 FPS on mobile.
 */
export function createPolicePursuitSystem(maxUnits = 3): PolicePursuitSystem {
  const group = new THREE.Group();
  const units: PoliceUnit[] = [];

  const bodyGeo = buildSculptedBodyGeometry();
  const canopyGeo = buildFastbackCanopyGeometry();
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const barBaseGeo = new THREE.BoxGeometry(0.96, 0.08, 0.26);
  const lightSegGeo = new THREE.BoxGeometry(0.42, 0.09, 0.2);
  const headGeo = new THREE.BoxGeometry(0.34, 0.07, 0.12);
  const tailGeo = new THREE.BoxGeometry(1.36, 0.06, 0.06);
  const shadowGeo = new THREE.PlaneGeometry(2.52, 5.15);
  shadowGeo.rotateX(-Math.PI / 2);

  const shadowTex = createContactShadowTexture();
  const glowTex = createGlowSpriteTexture();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: '#0e131b',
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });
  const doorWhiteMat = new THREE.MeshStandardMaterial({
    color: '#e5e9f0',
    metalness: 0.2,
    roughness: 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#09111e',
    metalness: 0.4,
    roughness: 0.08,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.85 });
  const barBaseMat = new THREE.MeshStandardMaterial({ color: '#1e2430', metalness: 0.6, roughness: 0.4 });
  const headMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ff1e32' });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const doorGeo = new THREE.BoxGeometry(2.04, 0.46, 1.85);

  for (let i = 0; i < maxUnits; i++) {
    const unitGroup = new THREE.Group();
    unitGroup.rotation.order = 'YXZ';
    unitGroup.visible = false;

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const doorBand = new THREE.Mesh(doorGeo, doorWhiteMat);
    doorBand.position.set(0, 0.56, 0.04);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    const barBase = new THREE.Mesh(barBaseGeo, barBaseMat);
    barBase.position.set(0, 1.29, 0.12);

    const redBarMat = new THREE.MeshBasicMaterial({ color: '#ff1e38' });
    const blueBarMat = new THREE.MeshBasicMaterial({ color: '#2563eb' });
    const redSeg = new THREE.Mesh(lightSegGeo, redBarMat);
    redSeg.position.set(-0.26, 1.33, 0.12);
    const blueSeg = new THREE.Mesh(lightSegGeo, blueBarMat);
    blueSeg.position.set(0.26, 1.33, 0.12);

    const redGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#ff2b45',
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    redGlow.position.set(-0.34, 1.48, 0.12);
    redGlow.scale.set(3.2, 3.2, 1);

    const blueGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#38bdf8',
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    blueGlow.position.set(0.34, 1.48, 0.12);
    blueGlow.scale.set(3.2, 3.2, 1);

    for (const sx of [-0.64, 0.64]) {
      const h = new THREE.Mesh(headGeo, headMat);
      h.position.set(sx, 0.55, -2.18);
      unitGroup.add(h);
    }
    const tail = new THREE.Mesh(tailGeo, tailMat);
    tail.position.set(0, 0.72, 2.34);

    const wheelPositions: Array<[number, number]> = [
      [-0.95, -1.35], [0.95, -1.35], [-0.96, 1.36], [0.96, 1.36],
    ];
    for (const [wx, wz] of wheelPositions) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.34, wz);
      unitGroup.add(w);
    }

    const sh = new THREE.Mesh(shadowGeo, shadowMat);
    sh.position.y = 0.014;
    sh.renderOrder = 1;

    unitGroup.add(body, doorBand, canopy, barBase, redSeg, blueSeg, redGlow, blueGlow, tail, sh);
    group.add(unitGroup);

    units.push({
      group: unitGroup,
      position: new THREE.Vector3(),
      yaw: 0,
      speedMs: 0,
      halfWidth: 1.04,
      halfLength: 2.38,
      redBarMat,
      blueBarMat,
      redGlow,
      blueGlow,
      active: false,
      flashOffset: i * 1.9,
    });
  }

  let heat = 0;
  let wantedStars = 0;
  let evadeTimer = 0;
  let chasing = false;
  let nearestDist = 9999;

  const addHeat = (amount: number) => {
    heat = Math.min(100, heat + amount);
    evadeTimer = 0;
  };

  const reset = () => {
    heat = 0;
    wantedStars = 0;
    evadeTimer = 0;
    chasing = false;
    nearestDist = 9999;
    for (const u of units) {
      u.active = false;
      u.speedMs = 0;
      u.group.visible = false;
    }
  };

  const spawnUnitNear = (unit: PoliceUnit, playerPos: THREE.Vector3, slot: number) => {
    const angle = Math.PI + (slot - 1) * 0.72 + (Math.random() - 0.5) * 0.35;
    const dist = 56 + slot * 16;
    // Snap cleanly onto the nearest avenue center so police don't spawn inside buildings!
    const rawX = playerPos.x + Math.sin(angle) * dist;
    const rawZ = playerPos.z + Math.cos(angle) * dist;
    const snapX = Math.round(rawX / 104) * 104;
    const snapZ = Math.round(rawZ / 104) * 104;
    const pickX = Math.abs(rawX - snapX) < Math.abs(rawZ - snapZ);
    unit.position.set(pickX ? snapX : rawX, 0, pickX ? rawZ : snapZ);
    unit.yaw = Math.atan2(-(playerPos.x - unit.position.x), -(playerPos.z - unit.position.z));
    unit.speedMs = 14;
    unit.active = true;
    unit.group.visible = true;
    unit.group.position.copy(unit.position);
    unit.group.rotation.y = unit.yaw;
  };

  const update = (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    blockColliders: CityBlockAABB[],
    enabled: boolean,
  ) => {
    if (!enabled) {
      reset();
      return;
    }

    // Reckless high-speed driving slowly raises heat in the city
    if (playerSpeedMs > 42) {
      heat = Math.min(100, heat + (playerSpeedMs - 42) * dt * 0.14);
      evadeTimer = 0;
    }

    // Compute wanted stars from heat (1..5 stars)
    wantedStars = heat >= 80 ? 5 : heat >= 60 ? 4 : heat >= 40 ? 3 : heat >= 22 ? 2 : heat >= 10 ? 1 : 0;

    const desiredUnits = wantedStars === 0 ? 0 : wantedStars <= 2 ? 1 : wantedStars <= 4 ? 2 : 3;
    nearestDist = 9999;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (i < desiredUnits) {
        if (!u.active) spawnUnitNear(u, playerPos, i);
      } else if (u.active) {
        u.active = false;
        u.group.visible = false;
      }

      if (!u.active) continue;

      const dx = playerPos.x - u.position.x;
      const dz = playerPos.z - u.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDist) nearestDist = dist;

      // Recycle if player blasts far away
      if (dist > 240) {
        spawnUnitNear(u, playerPos, i);
      }

      // Smooth pursuit steering toward player
      const desiredYaw = Math.atan2(-dx, -dz);
      let diff = desiredYaw - u.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      u.yaw += diff * Math.min(1, dt * 2.8);

      const targetSpeed = Math.min(54, 24 + wantedStars * 5.2 + (dist > 45 ? 10 : 0));
      u.speedMs = THREE.MathUtils.damp(u.speedMs, targetSpeed, 2.2, dt);

      u.position.x -= Math.sin(u.yaw) * u.speedMs * dt;
      u.position.z -= Math.cos(u.yaw) * u.speedMs * dt;

      // Bounce police units cleanly off city block walls so they never clip through buildings
      for (let b = 0; b < blockColliders.length; b++) {
        const blk = blockColliders[b];
        const res = testOBBvsAABB(
          { x: u.position.x, z: u.position.z, halfW: u.halfWidth, halfL: u.halfLength, cos: Math.cos(u.yaw), sin: Math.sin(u.yaw) },
          blk.minX,
          blk.maxX,
          blk.minZ,
          blk.maxZ,
        );
        if (res.collided) {
          u.position.x += res.nx * (res.depth + 0.15);
          u.position.z += res.nz * (res.depth + 0.15);
          u.speedMs *= 0.6;
        }
      }

      u.group.position.copy(u.position);
      u.group.rotation.y = u.yaw;

      // Flashing alternating red/blue police lightbars
      const strobe = Math.sin((time + u.flashOffset) * 18) > 0;
      u.redBarMat.color.set(strobe ? '#ff1e38' : '#3a0a10');
      u.blueBarMat.color.set(strobe ? '#0d1e3a' : '#38bdf8');
      (u.redGlow.material as THREE.SpriteMaterial).opacity = strobe ? 0.72 : 0.08;
      (u.blueGlow.material as THREE.SpriteMaterial).opacity = strobe ? 0.08 : 0.72;
    }

    chasing = wantedStars > 0 && nearestDist < 140;

    // Cool down Wanted Level when player evades pursuit range
    if (wantedStars > 0 && nearestDist > 95) {
      evadeTimer += dt;
      if (evadeTimer > 4.5) {
        heat = Math.max(0, heat - dt * 6.5);
      }
    } else if (wantedStars > 0 && playerSpeedMs < 10 && nearestDist < 22) {
      // Gentle tension stays high while cornered
      evadeTimer = 0;
    } else {
      evadeTimer = Math.max(0, evadeTimer - dt * 0.5);
    }
  };

  const dispose = () => {
    bodyGeo.dispose();
    canopyGeo.dispose();
    wheelGeo.dispose();
    barBaseGeo.dispose();
    lightSegGeo.dispose();
    headGeo.dispose();
    tailGeo.dispose();
    shadowGeo.dispose();
    doorGeo.dispose();
    shadowTex.dispose();
    glowTex.dispose();
    bodyMat.dispose();
    doorWhiteMat.dispose();
    glassMat.dispose();
    wheelMat.dispose();
    barBaseMat.dispose();
    headMat.dispose();
    tailMat.dispose();
    shadowMat.dispose();
    units.forEach((u) => {
      u.redBarMat.dispose();
      u.blueBarMat.dispose();
      (u.redGlow.material as THREE.SpriteMaterial).dispose();
      (u.blueGlow.material as THREE.SpriteMaterial).dispose();
    });
  };

  return {
    group,
    units,
    get wantedStars() { return wantedStars; },
    get chasing() { return chasing; },
    get nearestDist() { return nearestDist; },
    addHeat,
    reset,
    update,
    dispose,
  };
}
