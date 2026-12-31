import * as THREE from 'three';
import { buildFastbackCanopyGeometry, buildSculptedBodyGeometry } from './carModel.ts';
import { createContactShadowTexture } from './textures.ts';
import { LANE_CENTERS, NightTrack } from './track.ts';
import { TrafficCar } from './traffic.ts';

export interface RivalSpec {
  id: string;
  name: string;
  bodyColor: string;
  accentColor: string;
  startLane: number;
  startUOffset: number;
  basePaceMs: number;
  skillWavePhase: number;
}

export interface RivalCar {
  spec: RivalSpec;
  group: THREE.Group;
  position: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  u: number;
  lap: number;
  totalProgress: number;
  lateral: number;
  targetLaneIdx: number;
  speedMs: number;
  nitroTimer: number;
  nitroCooldown: number;
  exhaustFlames: THREE.Mesh[];
  brakeLightMat: THREE.MeshStandardMaterial;
  nearMissed: boolean;
  halfWidth: number;
  halfLength: number;
  finished: boolean;
  finishTime: number | null;
}

export interface RivalSystem {
  group: THREE.Group;
  rivals: RivalCar[];
  setVisible: (visible: boolean) => void;
  reset: () => void;
  update: (
    dt: number,
    elapsed: number,
    racing: boolean,
    playerPos: THREE.Vector3,
    playerProgress: number,
    playerSpeedMs: number,
    traffic: TrafficCar[],
    onNearMiss: (rivalName: string) => void,
    raceTime: number,
    totalLaps: number,
  ) => void;
  dispose: () => void;
}

const RIVAL_SPECS: RivalSpec[] = [
  {
    id: 'rival-cyan',
    name: 'Valkyrie',
    bodyColor: '#0c1f2e',
    accentColor: '#06b6d4',
    startLane: 2,
    startUOffset: 0.0022,
    basePaceMs: 63.5,
    skillWavePhase: 0.0,
  },
  {
    id: 'rival-amber',
    name: 'Apex Zero',
    bodyColor: '#261a0c',
    accentColor: '#f59e0b',
    startLane: 0,
    startUOffset: 0.0036,
    basePaceMs: 65.2,
    skillWavePhase: 2.1,
  },
  {
    id: 'rival-red',
    name: 'Kurogane',
    bodyColor: '#2b0d14',
    accentColor: '#f43f5e',
    startLane: 3,
    startUOffset: 0.005,
    basePaceMs: 66.8,
    skillWavePhase: 4.3,
  },
];

export function createRivalSystem(track: NightTrack): RivalSystem {
  const group = new THREE.Group();
  const shadowTex = createContactShadowTexture();
  const bodyGeo = buildSculptedBodyGeometry();
  const canopyGeo = buildFastbackCanopyGeometry();
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.29, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.068, 0.72, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.36);

  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#11151d',
    metalness: 0.35,
    roughness: 0.44,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#070e18',
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 0.9,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.84 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.88, roughness: 0.26 });

  const rivals: RivalCar[] = [];

  for (const spec of RIVAL_SPECS) {
    const carGroup = new THREE.Group();
    carGroup.rotation.order = 'YXZ';

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: spec.bodyColor,
      metalness: 0.85,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    });

    const accentMat = new THREE.MeshBasicMaterial({ color: spec.accentColor });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#dceeff',
      emissive: new THREE.Color('#c8ddf5'),
      emissiveIntensity: 1.35,
    });
    const brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#d81a30',
      emissive: new THREE.Color('#f01830'),
      emissiveIntensity: 1.0,
    });

    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.castShadow = false;
    body.receiveShadow = true;
    carGroup.add(body);

    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    carGroup.add(canopy);

    // Emissive side skirt & rear wing accent strips so rivals read cleanly at high speed
    for (const sx of [-0.94, 0.94]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 2.2), accentMat);
      strip.position.set(sx, 0.16, 0.02);
      carGroup.add(strip);
    }

    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.045, 0.30), carbonMat);
    wingBlade.position.set(0, 1.18, 2.12);
    wingBlade.rotation.x = 0.08;
    carGroup.add(wingBlade);

    for (const sx of [-0.95, 0.95]) {
      const endp = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.40), accentMat);
      endp.position.set(sx, 1.17, 2.12);
      carGroup.add(endp);
    }
    for (const sx of [-0.45, 0.45]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.2), carbonMat);
      pylon.position.set(sx, 1.0, 2.02);
      carGroup.add(pylon);
    }

    // Headlights & Taillight bar
    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.075, 0.14), headMat);
      hl.position.set(sx, 0.56, -2.14);
      hl.rotation.y = sx > 0 ? -0.32 : 0.32;
      carGroup.add(hl);
    }
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.07), brakeLightMat);
    tailBar.position.set(0, 0.72, 2.34);
    carGroup.add(tailBar);

    // Exhaust flames for AI nitro bursts
    const exhaustFlames: THREE.Mesh[] = [];
    for (const ex of [-0.42, 0.42]) {
      const fMat = new THREE.MeshBasicMaterial({
        color: spec.accentColor,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(flameGeo, fMat);
      flame.position.set(ex, 0.29, 2.46);
      carGroup.add(flame);
      exhaustFlames.push(flame);
    }

    // 4 wheels
    const wheelCoords: Array<[number, number]> = [
      [-0.94, -1.36],
      [0.94, -1.36],
      [-0.98, 1.38],
      [0.98, 1.38],
    ];
    for (const [wx, wz] of wheelCoords) {
      const w = new THREE.Mesh(tireGeo, tireMat);
      w.position.set(wx, 0.34, wz);
      const r = new THREE.Mesh(rimGeo, rimMat);
      r.position.set(wx, 0.34, wz);
      carGroup.add(w, r);
    }

    // Tight grounded contact shadow directly beneath chassis & tires
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.55, 5.25),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.014;
    shadow.renderOrder = 1;
    carGroup.add(shadow);

    group.add(carGroup);
    rivals.push({
      spec,
      group: carGroup,
      position: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      u: spec.startUOffset,
      lap: 0,
      totalProgress: spec.startUOffset,
      lateral: LANE_CENTERS[spec.startLane],
      targetLaneIdx: spec.startLane,
      speedMs: 0,
      nitroTimer: 0,
      nitroCooldown: 4 + Math.random() * 5,
      exhaustFlames,
      brakeLightMat,
      nearMissed: false,
      halfWidth: 1.02,
      halfLength: 2.38,
      finished: false,
      finishTime: null,
    });
  }

  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _right = new THREE.Vector3();

  const placeRival = (r: RivalCar) => {
    track.sampleAtU(r.u, _pos, _tan, _right);
    r.position.set(_pos.x + _right.x * r.lateral, 0, _pos.z + _right.z * r.lateral);
    r.yaw = Math.atan2(-_tan.x, -_tan.z);
    r.group.position.copy(r.position);
    r.group.rotation.y = r.yaw;
    r.vel.set(_tan.x * r.speedMs, 0, _tan.z * r.speedMs);
  };

  const reset = () => {
    for (const r of rivals) {
      r.u = r.spec.startUOffset;
      r.lap = 0;
      r.totalProgress = r.u;
      r.lateral = LANE_CENTERS[r.spec.startLane];
      r.targetLaneIdx = r.spec.startLane;
      r.speedMs = 0;
      r.nitroTimer = 0;
      r.nitroCooldown = 4 + Math.random() * 6;
      r.nearMissed = false;
      r.finished = false;
      r.finishTime = null;
      for (const f of r.exhaustFlames) {
        (f.material as THREE.MeshBasicMaterial).opacity = 0;
      }
      placeRival(r);
    }
  };
  reset();

  const setVisible = (visible: boolean) => {
    group.visible = visible;
  };

  const update = (
    dt: number,
    elapsed: number,
    racing: boolean,
    playerPos: THREE.Vector3,
    playerProgress: number,
    playerSpeedMs: number,
    traffic: TrafficCar[],
    onNearMiss: (rivalName: string) => void,
    raceTime: number,
    totalLaps: number,
  ) => {
    if (!group.visible) return;
    const invLen = 1 / track.totalLength;

    for (const r of rivals) {
      if (!racing) {
        // Hold smoothly on starting grid during countdown
        r.speedMs = 0;
        r.brakeLightMat.emissiveIntensity = 1.65;
        placeRival(r);
        continue;
      }

      // 1. Check slower traffic ahead in target lane and smoothly overtake
      const currentTargetLat = LANE_CENTERS[r.targetLaneIdx];
      let blockedAhead = false;
      for (let i = 0; i < traffic.length; i++) {
        const tc = traffic[i];
        let du = tc.u - r.u;
        if (du < -0.5) du += 1;
        if (du > 0.5) du -= 1;
        if (du > 0 && du < 0.015) {
          const latDiff = Math.abs(tc.lateralOffset - currentTargetLat);
          if (latDiff < 2.6) {
            blockedAhead = true;
            // Pick closest open lane
            const candidates = [0, 1, 2, 3].filter((li) => li !== r.targetLaneIdx);
            let bestLane = r.targetLaneIdx;
            let bestScore = -999;
            for (const cand of candidates) {
              const candLat = LANE_CENTERS[cand];
              let clearDist = 1;
              for (let j = 0; j < traffic.length; j++) {
                const tc2 = traffic[j];
                let du2 = tc2.u - r.u;
                if (du2 < -0.5) du2 += 1;
                if (du2 > 0.5) du2 -= 1;
                if (du2 > -0.004 && du2 < 0.02 && Math.abs(tc2.lateralOffset - candLat) < 2.4) {
                  clearDist = Math.min(clearDist, Math.max(0, du2));
                }
              }
              const score = clearDist - Math.abs(cand - r.targetLaneIdx) * 0.003;
              if (score > bestScore) {
                bestScore = score;
                bestLane = cand;
              }
            }
            r.targetLaneIdx = bestLane;
            break;
          }
        }
      }

      // Smooth lane steering
      const desiredLat = LANE_CENTERS[r.targetLaneIdx];
      r.lateral = THREE.MathUtils.damp(r.lateral, desiredLat, 3.4, dt);

      // 2. Exciting competitive pace with subtle rubber-banding & nitro bursts
      const wave = Math.sin(elapsed * 0.42 + r.spec.skillWavePhase) * 3.8;
      const progDiff = playerProgress - r.totalProgress; // positive if player is ahead
      const rubberBand = THREE.MathUtils.clamp(progDiff * 140, -6.5, 9.5);

      r.nitroCooldown -= dt;
      if (r.nitroTimer > 0) {
        r.nitroTimer -= dt;
      } else if (r.nitroCooldown <= 0 && !blockedAhead && progDiff > -0.08) {
        r.nitroTimer = 1.6 + Math.random() * 1.4;
        r.nitroCooldown = 7 + Math.random() * 6;
      }

      const nitroBoost = r.nitroTimer > 0 ? 11.5 : 0;
      const targetSpeed = THREE.MathUtils.clamp(
        r.spec.basePaceMs + wave + rubberBand + nitroBoost - (blockedAhead ? 10 : 0),
        42,
        85,
      );
      const accelRate = targetSpeed > r.speedMs ? 1.8 : 2.8;
      r.speedMs = THREE.MathUtils.damp(r.speedMs, targetSpeed, accelRate, dt);

      // Update exhaust nitro flame glow
      const flameAmt = r.nitroTimer > 0 ? 0.85 : 0;
      const flicker = 0.8 + Math.sin(elapsed * 48 + r.spec.skillWavePhase) * 0.2;
      for (const f of r.exhaustFlames) {
        const m = f.material as THREE.MeshBasicMaterial;
        m.opacity = flameAmt * flicker;
        f.scale.set(1, 1, 0.5 + flameAmt * 1.3 * flicker);
      }

      // Brake lights glow bright red when decelerating
      r.brakeLightMat.emissiveIntensity = targetSpeed < r.speedMs - 2 ? 2.15 : 0.95;

      // Advance along spline
      const prevU = r.u;
      r.u = (r.u + r.speedMs * dt * invLen) % 1;
      if (prevU > 0.85 && r.u < 0.15) {
        r.lap++;
        if (!r.finished && r.lap >= totalLaps) {
          r.finished = true;
          r.finishTime = raceTime;
        }
      }
      r.totalProgress = r.lap + r.u;

      placeRival(r);

      // Near-miss bonus check against player car
      const dx = r.position.x - playerPos.x;
      const dz = r.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < 28 && dSq > 7.5 && playerSpeedMs > 28) {
        if (!r.nearMissed) {
          r.nearMissed = true;
          onNearMiss(r.spec.name);
        }
      } else if (dSq > 320) {
        r.nearMissed = false;
      }
    }
  };

  const dispose = () => {
    shadowTex.dispose();
    bodyGeo.dispose();
    canopyGeo.dispose();
    tireGeo.dispose();
    rimGeo.dispose();
    flameGeo.dispose();
    carbonMat.dispose();
    glassMat.dispose();
    tireMat.dispose();
    rimMat.dispose();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });
  };

  return { group, rivals, setVisible, reset, update, dispose };
}
