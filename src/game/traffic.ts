import * as THREE from 'three';
import { LANE_CENTERS, NightTrack } from './track.ts';
import { createContactShadowTexture } from './textures.ts';
import { buildFastbackCanopyGeometry, buildSculptedBodyGeometry } from './carModel.ts';
import { buildSleekTrafficMesh, createSharedVehicleGeometries, SleekVehicleKind } from './vehicleMeshes.ts';

export interface TrafficCar {
  group: THREE.Group;
  u: number;
  laneIndex: number;
  lateralOffset: number;
  speedMs: number;
  baseSpeedMs: number;
  halfWidth: number;
  halfLength: number;
  nearMissed: boolean;
  position: THREE.Vector3;
  yaw: number;
  tailLightMat: THREE.MeshBasicMaterial;
}

export interface TrafficSystem {
  group: THREE.Group;
  cars: TrafficCar[];
  update: (dt: number, playerPos: THREE.Vector3, playerSpeedMs: number, onNearMiss: () => void) => void;
  reset: () => void;
  dispose: () => void;
}

const TRAFFIC_COLORS = [
  '#222a36',
  '#394352',
  '#566070',
  '#1b2f45',
  '#541d25',
  '#1d352d',
  '#7c8796',
  '#141923',
];

export function createTrafficSystem(track: NightTrack): TrafficSystem {
  const group = new THREE.Group();
  const shadowTex = createContactShadowTexture();
  const sportsBodyGeo = buildSculptedBodyGeometry();
  const sportsCanopyGeo = buildFastbackCanopyGeometry();
  const sharedGeos = createSharedVehicleGeometries(sportsBodyGeo, sportsCanopyGeo);

  const cars: TrafficCar[] = [];
  const count = 22;

  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const kinds: SleekVehicleKind[] = ['sedan', 'suv', 'sports', 'sedan'];

  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length];
    const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
    const laneIndex = i % LANE_CENTERS.length;
    const laneSpeedKmh = laneIndex === 1 || laneIndex === 2 ? 116 + (i % 5) * 9 : 84 + (i % 4) * 8;
    const baseSpeedMs = laneSpeedKmh / 3.6;

    const mesh = buildSleekTrafficMesh(kind, color, sharedGeos, shadowTex);
    const u = ((i + 0.65) / count + 0.04) % 1;

    group.add(mesh.group);
    cars.push({
      group: mesh.group,
      u,
      laneIndex,
      lateralOffset: LANE_CENTERS[laneIndex],
      speedMs: baseSpeedMs,
      baseSpeedMs,
      halfWidth: mesh.halfW,
      halfLength: mesh.halfL,
      nearMissed: false,
      position: new THREE.Vector3(),
      yaw: 0,
      tailLightMat: mesh.tailLightMat,
    });
  }

  const placeCar = (car: TrafficCar) => {
    track.sampleAtU(car.u, _pos, _tan, _right);
    car.position.set(
      _pos.x + _right.x * car.lateralOffset,
      0,
      _pos.z + _right.z * car.lateralOffset,
    );
    car.yaw = Math.atan2(-_tan.x, -_tan.z);
    car.group.position.copy(car.position);
    car.group.rotation.y = car.yaw;
  };

  const reset = () => {
    for (let i = 0; i < cars.length; i++) {
      cars[i].u = ((i + 0.65) / count + 0.04) % 1;
      cars[i].speedMs = cars[i].baseSpeedMs;
      cars[i].nearMissed = false;
      placeCar(cars[i]);
    }
  };
  reset();

  const update = (
    dt: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    onNearMiss: () => void,
  ) => {
    const invLen = 1 / track.totalLength;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];

      // Smart traffic spacing: match slower vehicle ahead in the same lane so cars never clip each other!
      let targetSpeed = car.baseSpeedMs;
      let braking = false;
      for (let j = 0; j < cars.length; j++) {
        if (i === j) continue;
        const other = cars[j];
        if (Math.abs(other.lateralOffset - car.lateralOffset) > 2.2) continue;
        let du = other.u - car.u;
        if (du < -0.5) du += 1;
        if (du > 0.5) du -= 1;
        const distM = du * track.totalLength;
        if (distM > 0 && distM < 18) {
          targetSpeed = Math.min(targetSpeed, other.speedMs * (distM < 10 ? 0.5 : 0.92));
          braking = true;
        }
      }
      car.speedMs = THREE.MathUtils.damp(car.speedMs, targetSpeed, braking ? 6 : 2.5, dt);
      car.u = (car.u + car.speedMs * dt * invLen) % 1;
      placeCar(car);

      const dx = car.position.x - playerPos.x;
      const dz = car.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;

      if (braking || (dSq < 46 && dSq > 8 && playerSpeedMs > 28)) {
        car.tailLightMat.color.set('#ff3045');
        if (!car.nearMissed && dSq < 28 && playerSpeedMs > 28) {
          car.nearMissed = true;
          onNearMiss();
        }
      } else {
        car.tailLightMat.color.set('#e6192e');
        if (dSq > 400) {
          car.nearMissed = false;
        }
      }
    }
  };

  const dispose = () => {
    shadowTex.dispose();
    sportsBodyGeo.dispose();
    sportsCanopyGeo.dispose();
    sharedGeos.dispose();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });
  };

  return { group, cars, update, reset, dispose };
}
