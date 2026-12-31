import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createContactShadowTexture } from './textures.ts';
import { CarId, getCarSpec } from './dealership.ts';
import {
  buildBmwM4,
  buildPeugeot207,
  buildTeslaModelS,
  buildToyotaPrado,
  CarMaterialSet,
} from './carBuilders.ts';

export interface CarPaintFinish {
  id: string;
  label: string;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const CAR_PAINTS: CarPaintFinish[] = [
  { id: 'giallo', label: 'Giallo Orion', color: '#e6b800', metalness: 0.72, roughness: 0.18, clearcoat: 1.0 },
  { id: 'arancio', label: 'Arancio', color: '#e85d04', metalness: 0.78, roughness: 0.18, clearcoat: 1.0 },
  { id: 'pearl', label: 'Pearl White', color: '#dbe4ef', metalness: 0.35, roughness: 0.22, clearcoat: 1.0 },
  { id: 'nero', label: 'Nero Nemesis', color: '#141923', metalness: 0.88, roughness: 0.2, clearcoat: 1.0 },
  { id: 'rosso', label: 'Rosso Mars', color: '#b91c1c', metalness: 0.82, roughness: 0.18, clearcoat: 1.0 },
  { id: 'blu', label: 'Blu Cepheus', color: '#1d4ed8', metalness: 0.86, roughness: 0.18, clearcoat: 1.0 },
];

export interface LightTintOption {
  id: string;
  label: string;
  color: string;
}

export const HEADLIGHT_TINTS: LightTintOption[] = [
  { id: 'ice', label: 'Ice White', color: '#e0f2fe' },
  { id: 'xenon', label: 'Warm Xenon', color: '#ffe6b5' },
  { id: 'cyan', label: 'Electric Cyan', color: '#67e8f9' },
  { id: 'gold', label: 'Gold GT', color: '#facc15' },
];

export const TAILLIGHT_TINTS: LightTintOption[] = [
  { id: 'crimson', label: 'Crimson', color: '#ff1423' },
  { id: 'ruby', label: 'Ruby Rose', color: '#fb7185' },
  { id: 'amber', label: 'Sunset Amber', color: '#f97316' },
  { id: 'violet', label: 'Violet', color: '#c084fc' },
];

export interface WheelAssembly {
  pivot: THREE.Group;        // positioned at wheel hub, handles vertical suspension travel
  steerGroup: THREE.Group;   // handles front wheel Y-axis steering + caliper (non-spinning)
  spinGroup: THREE.Group;    // spins around local X axis
  restPos: THREE.Vector3;    // rest hub offset relative to car root (y = wheelRadius)
  isFront: boolean;
  isLeft: boolean;
  radius: number;
  compression: number;       // current suspension compression in meters
  compressionVel: number;
}

export interface PlayerCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;     // sprung chassis group (heave, pitch, roll)
  customModelSlot: THREE.Group;
  proceduralBody: THREE.Group;
  wheels: WheelAssembly[];
  steeringWheel: THREE.Object3D;
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  exhaustGlowMats: THREE.MeshBasicMaterial[];
  exhaustFlames: THREE.Mesh[];
  headlightSpots: THREE.SpotLight[];
  headlightBeamMeshes: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  setPaint: (finish: CarPaintFinish) => void;
  setHeadlightTint: (hex: string) => void;
  setTaillightTint: (hex: string) => void;
  setBrakeIntensity: (amount: number) => void;
  setReverseLight: (active: boolean) => void;
  setNitroVisual: (amount: number, time: number) => void;
  setCarModel: (carId: CarId, paint?: CarPaintFinish) => void;
  getCarId: () => CarId;
  loadCustomGLB: (file: File) => Promise<void>;
  dispose: () => void;
}

/**
 * Builds a sleek, smooth lofted widebody sports car shell using BufferGeometry
 * with continuous curved cross-sections (zero boxy primitives).
 * Forward is -Z, Rear is +Z, Up is +Y, Right is +X.
 */
export function buildSculptedBodyGeometry(): THREE.BufferGeometry {
  // Stations from front splitter nose (-2.38) to rear tail (+2.32)
  // Each station defines smooth GT coupe silhouette: [z, halfWidthLow, halfWidthMid, halfWidthShoulder, yBottom, yBelt, yCrown]
  interface Station {
    z: number;
    wBot: number;
    wMid: number;
    wTop: number;
    yBot: number;
    yMid: number;
    yBelt: number;
    yCrown: number;
  }

  const stations: Station[] = [
    { z: -2.36, wBot: 0.66, wMid: 0.72, wTop: 0.42, yBot: 0.14, yMid: 0.28, yBelt: 0.40, yCrown: 0.44 },
    { z: -2.20, wBot: 0.82, wMid: 0.89, wTop: 0.62, yBot: 0.13, yMid: 0.34, yBelt: 0.53, yCrown: 0.57 },
    { z: -1.94, wBot: 0.88, wMid: 0.96, wTop: 0.73, yBot: 0.13, yMid: 0.40, yBelt: 0.66, yCrown: 0.66 },
    { z: -1.66, wBot: 0.91, wMid: 1.00, wTop: 0.78, yBot: 0.13, yMid: 0.45, yBelt: 0.74, yCrown: 0.71 },
    // Front wheel arch peak (silky rounded flared fender)
    { z: -1.36, wBot: 0.92, wMid: 1.035, wTop: 0.80, yBot: 0.13, yMid: 0.48, yBelt: 0.79, yCrown: 0.74 },
    { z: -1.08, wBot: 0.91, wMid: 1.01, wTop: 0.79, yBot: 0.13, yMid: 0.47, yBelt: 0.80, yCrown: 0.76 },
    { z: -0.82, wBot: 0.90, wMid: 0.985, wTop: 0.77, yBot: 0.13, yMid: 0.46, yBelt: 0.815, yCrown: 0.79 },
    // Windshield base
    { z: -0.54, wBot: 0.91, wMid: 0.97, wTop: 0.74, yBot: 0.13, yMid: 0.46, yBelt: 0.83, yCrown: 0.83 },
    // Cabin midpoint (wide hips tucked beneath sloped roof)
    { z: -0.08, wBot: 0.92, wMid: 0.97, wTop: 0.62, yBot: 0.13, yMid: 0.47, yBelt: 0.84, yCrown: 0.84 },
    { z: 0.46, wBot: 0.92, wMid: 0.99, wTop: 0.64, yBot: 0.13, yMid: 0.48, yBelt: 0.86, yCrown: 0.85 },
    { z: 0.82, wBot: 0.93, wMid: 1.03, wTop: 0.72, yBot: 0.14, yMid: 0.50, yBelt: 0.89, yCrown: 0.86 },
    // Rear haunch flare over rear wheel arch
    { z: 1.14, wBot: 0.94, wMid: 1.065, wTop: 0.79, yBot: 0.14, yMid: 0.53, yBelt: 0.93, yCrown: 0.88 },
    { z: 1.46, wBot: 0.94, wMid: 1.075, wTop: 0.81, yBot: 0.15, yMid: 0.55, yBelt: 0.94, yCrown: 0.89 },
    { z: 1.76, wBot: 0.91, wMid: 1.03, wTop: 0.79, yBot: 0.17, yMid: 0.56, yBelt: 0.93, yCrown: 0.885 },
    { z: 2.02, wBot: 0.86, wMid: 0.97, wTop: 0.75, yBot: 0.21, yMid: 0.565, yBelt: 0.90, yCrown: 0.87 },
    // Tapered rounded tail edge
    { z: 2.24, wBot: 0.76, wMid: 0.88, wTop: 0.69, yBot: 0.28, yMid: 0.58, yBelt: 0.865, yCrown: 0.845 },
    { z: 2.34, wBot: 0.62, wMid: 0.74, wTop: 0.58, yBot: 0.34, yMid: 0.56, yBelt: 0.82, yCrown: 0.81 },
  ];

  // Smooth 24-vertex rounded cross-section ring per station
  const ringPoints = (s: Station): Array<[number, number, number]> => [
    [0, s.yCrown, s.z],                                                 // 0
    [s.wTop * 0.32, s.yCrown * 0.75 + s.yBelt * 0.25 + 0.012, s.z],     // 1
    [s.wTop * 0.64, s.yCrown * 0.42 + s.yBelt * 0.58 + 0.014, s.z],     // 2
    [s.wTop * 0.92, s.yBelt + 0.006, s.z],                              // 3
    [s.wTop * 0.78 + s.wMid * 0.24, s.yBelt - 0.016, s.z],              // 4
    [s.wTop * 0.42 + s.wMid * 0.60, s.yBelt - 0.052, s.z],              // 5
    [s.wMid * 0.985, s.yMid + 0.135, s.z],                              // 6
    [s.wMid, s.yMid + 0.05, s.z],                                       // 7
    [s.wMid * 0.995, s.yMid - 0.05, s.z],                               // 8
    [s.wMid * 0.975, s.yMid - 0.14, s.z],                               // 9
    [s.wBot, s.yBot + 0.04, s.z],                                       // 10
    [s.wBot * 0.52, s.yBot, s.z],                                       // 11
    [0, s.yBot, s.z],                                                   // 12
    [-s.wBot * 0.52, s.yBot, s.z],                                      // 13
    [-s.wBot, s.yBot + 0.04, s.z],                                      // 14
    [-s.wMid * 0.975, s.yMid - 0.14, s.z],                              // 15
    [-s.wMid * 0.995, s.yMid - 0.05, s.z],                              // 16
    [-s.wMid, s.yMid + 0.05, s.z],                                      // 17
    [-s.wMid * 0.985, s.yMid + 0.135, s.z],                             // 18
    [-(s.wTop * 0.42 + s.wMid * 0.60), s.yBelt - 0.052, s.z],           // 19
    [-(s.wTop * 0.78 + s.wMid * 0.24), s.yBelt - 0.016, s.z],           // 20
    [-s.wTop * 0.92, s.yBelt + 0.006, s.z],                             // 21
    [-s.wTop * 0.64, s.yCrown * 0.42 + s.yBelt * 0.58 + 0.014, s.z],    // 22
    [-s.wTop * 0.32, s.yCrown * 0.75 + s.yBelt * 0.25 + 0.012, s.z],    // 23
  ];

  const ringCount = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const pts = ringPoints(stations[i]);
    const v = i / (stations.length - 1);
    for (let j = 0; j < ringCount; j++) {
      positions.push(pts[j][0], pts[j][1], pts[j][2]);
      uvs.push(j / ringCount, v);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * ringCount;
    const rowB = (i + 1) * ringCount;
    for (let j = 0; j < ringCount; j++) {
      const next = (j + 1) % ringCount;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + next;
      const d = rowA + next;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Front cap
  const frontCenterIdx = positions.length / 3;
  positions.push(0, 0.30, -2.38);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringCount; j++) {
    const next = (j + 1) % ringCount;
    indices.push(frontCenterIdx, j, next);
  }

  // Rear cap
  const rearCenterIdx = positions.length / 3;
  const lastRow = (stations.length - 1) * ringCount;
  positions.push(0, 0.60, 2.36);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringCount; j++) {
    const next = (j + 1) % ringCount;
    indices.push(rearCenterIdx, lastRow + next, lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the smooth curved fastback cabin roof & wraparound glass canopy.
 */
export function buildFastbackCanopyGeometry(): THREE.BufferGeometry {
  interface CStation {
    z: number;
    wBase: number;
    wTop: number;
    yBase: number;
    yTop: number;
  }

  const stations: CStation[] = [
    { z: -0.80, wBase: 0.78, wTop: 0.65, yBase: 0.78, yTop: 0.80 },
    { z: -0.52, wBase: 0.76, wTop: 0.61, yBase: 0.80, yTop: 1.03 },
    { z: -0.26, wBase: 0.74, wTop: 0.57, yBase: 0.82, yTop: 1.19 },
    { z: 0.04, wBase: 0.73, wTop: 0.56, yBase: 0.83, yTop: 1.25 },
    { z: 0.38, wBase: 0.73, wTop: 0.56, yBase: 0.83, yTop: 1.25 },
    { z: 0.74, wBase: 0.74, wTop: 0.555, yBase: 0.845, yTop: 1.18 },
    { z: 1.10, wBase: 0.74, wTop: 0.54, yBase: 0.865, yTop: 1.07 },
    { z: 1.46, wBase: 0.72, wTop: 0.51, yBase: 0.88, yTop: 0.96 },
    { z: 1.78, wBase: 0.68, wTop: 0.47, yBase: 0.88, yTop: 0.90 },
  ];

  const ringCount = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const pts: Array<[number, number, number]> = [
      [0, s.yTop, s.z],
      [s.wTop * 0.36, s.yTop - 0.004, s.z],
      [s.wTop * 0.72, s.yTop - 0.015, s.z],
      [s.wTop, s.yTop - 0.045, s.z],
      [s.wTop * 0.58 + s.wBase * 0.44, s.yTop * 0.64 + s.yBase * 0.36, s.z],
      [s.wTop * 0.28 + s.wBase * 0.74, s.yTop * 0.34 + s.yBase * 0.66, s.z],
      [s.wBase, s.yBase, s.z],
      [0, s.yBase, s.z],
      [-s.wBase, s.yBase, s.z],
      [-(s.wTop * 0.28 + s.wBase * 0.74), s.yTop * 0.34 + s.yBase * 0.66, s.z],
      [-(s.wTop * 0.58 + s.wBase * 0.44), s.yTop * 0.64 + s.yBase * 0.36, s.z],
      [-s.wTop, s.yTop - 0.045, s.z],
      [-s.wTop * 0.72, s.yTop - 0.015, s.z],
      [-s.wTop * 0.36, s.yTop - 0.004, s.z],
    ];
    for (let j = 0; j < ringCount; j++) {
      positions.push(pts[j][0], pts[j][1], pts[j][2]);
      uvs.push(j / ringCount, i / (stations.length - 1));
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * ringCount;
    const rowB = (i + 1) * ringCount;
    for (let j = 0; j < ringCount; j++) {
      const next = (j + 1) % ringCount;
      indices.push(rowA + j, rowB + j, rowA + next);
      indices.push(rowB + j, rowB + next, rowA + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Iconic Lamborghini Aventador / Revuelto-style V12 wedge monocoque geometry.
 * Razor-low pointed shark nose, crisp angular shoulder creases, sculpted narrow waist,
 * massive wide rear haunches, and squared-off kammback rear fascia.
 */
function buildLamborghiniBodyGeometry(): THREE.BufferGeometry {
  interface LStation {
    z: number;
    wBot: number;
    wMid: number;
    wShoulder: number;
    wDeck: number;
    yBot: number;
    yMid: number;
    yBelt: number;
    yCrown: number;
  }

  const stations: LStation[] = [
    // Pointed low razor shark nose
    { z: -2.44, wBot: 0.56, wMid: 0.64, wShoulder: 0.50, wDeck: 0.30, yBot: 0.11, yMid: 0.24, yBelt: 0.32, yCrown: 0.35 },
    { z: -2.28, wBot: 0.80, wMid: 0.91, wShoulder: 0.78, wDeck: 0.54, yBot: 0.11, yMid: 0.30, yBelt: 0.44, yCrown: 0.46 },
    { z: -1.98, wBot: 0.90, wMid: 0.99, wShoulder: 0.88, wDeck: 0.66, yBot: 0.11, yMid: 0.37, yBelt: 0.56, yCrown: 0.55 },
    { z: -1.68, wBot: 0.93, wMid: 1.03, wShoulder: 0.92, wDeck: 0.72, yBot: 0.11, yMid: 0.43, yBelt: 0.65, yCrown: 0.61 },
    // Front wheel arch peak (chiseled wide fender)
    { z: -1.36, wBot: 0.94, wMid: 1.06, wShoulder: 0.94, wDeck: 0.74, yBot: 0.11, yMid: 0.47, yBelt: 0.70, yCrown: 0.64 },
    { z: -1.04, wBot: 0.92, wMid: 1.02, wShoulder: 0.90, wDeck: 0.72, yBot: 0.11, yMid: 0.45, yBelt: 0.72, yCrown: 0.67 },
    // Sculpted door waist ahead of giant side V12 air intakes
    { z: -0.68, wBot: 0.91, wMid: 0.96, wShoulder: 0.86, wDeck: 0.70, yBot: 0.11, yMid: 0.44, yBelt: 0.75, yCrown: 0.72 },
    { z: -0.18, wBot: 0.92, wMid: 0.95, wShoulder: 0.86, wDeck: 0.68, yBot: 0.11, yMid: 0.45, yBelt: 0.78, yCrown: 0.75 },
    { z: 0.38, wBot: 0.93, wMid: 1.01, wShoulder: 0.92, wDeck: 0.70, yBot: 0.11, yMid: 0.48, yBelt: 0.82, yCrown: 0.79 },
    // Explosive Lamborghini rear haunch flare over rear axle
    { z: 0.88, wBot: 0.96, wMid: 1.10, wShoulder: 1.00, wDeck: 0.78, yBot: 0.12, yMid: 0.52, yBelt: 0.88, yCrown: 0.83 },
    { z: 1.38, wBot: 0.97, wMid: 1.125, wShoulder: 1.03, wDeck: 0.82, yBot: 0.13, yMid: 0.55, yBelt: 0.90, yCrown: 0.85 },
    { z: 1.78, wBot: 0.94, wMid: 1.08, wShoulder: 0.99, wDeck: 0.80, yBot: 0.16, yMid: 0.56, yBelt: 0.88, yCrown: 0.84 },
    // Razor-sharp kammback squared rear tail
    { z: 2.18, wBot: 0.88, wMid: 1.01, wShoulder: 0.94, wDeck: 0.78, yBot: 0.22, yMid: 0.56, yBelt: 0.85, yCrown: 0.82 },
    { z: 2.38, wBot: 0.82, wMid: 0.95, wShoulder: 0.88, wDeck: 0.74, yBot: 0.28, yMid: 0.56, yBelt: 0.82, yCrown: 0.80 },
  ];

  // Crisp 20-vertex stealth-faceted wedge cross-section
  const ringPoints = (s: LStation): Array<[number, number, number]> => [
    [0, s.yCrown, s.z],
    [s.wDeck * 0.45, s.yCrown * 0.88 + s.yBelt * 0.12, s.z],
    [s.wDeck, s.yCrown * 0.52 + s.yBelt * 0.48 + 0.015, s.z],
    [s.wShoulder * 0.98, s.yBelt + 0.008, s.z],
    [s.wShoulder * 0.7 + s.wMid * 0.34, s.yBelt - 0.04, s.z],
    [s.wMid, s.yMid + 0.10, s.z],
    [s.wMid * 1.01, s.yMid, s.z],
    [s.wMid * 0.97, s.yMid - 0.13, s.z],
    [s.wBot, s.yBot + 0.035, s.z],
    [s.wBot * 0.48, s.yBot, s.z],
    [0, s.yBot, s.z],
    [-s.wBot * 0.48, s.yBot, s.z],
    [-s.wBot, s.yBot + 0.035, s.z],
    [-s.wMid * 0.97, s.yMid - 0.13, s.z],
    [-s.wMid * 1.01, s.yMid, s.z],
    [-s.wMid, s.yMid + 0.10, s.z],
    [-(s.wShoulder * 0.7 + s.wMid * 0.34), s.yBelt - 0.04, s.z],
    [-s.wShoulder * 0.98, s.yBelt + 0.008, s.z],
    [-s.wDeck, s.yCrown * 0.52 + s.yBelt * 0.48 + 0.015, s.z],
    [-s.wDeck * 0.45, s.yCrown * 0.88 + s.yBelt * 0.12, s.z],
  ];

  const ringCount = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const pts = ringPoints(stations[i]);
    const v = i / (stations.length - 1);
    for (let j = 0; j < ringCount; j++) {
      positions.push(pts[j][0], pts[j][1], pts[j][2]);
      uvs.push(j / ringCount, v);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * ringCount;
    const rowB = (i + 1) * ringCount;
    for (let j = 0; j < ringCount; j++) {
      const next = (j + 1) % ringCount;
      indices.push(rowA + j, rowB + j, rowA + next);
      indices.push(rowB + j, rowB + next, rowA + next);
    }
  }

  const frontCenter = positions.length / 3;
  positions.push(0, 0.24, -2.47);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringCount; j++) {
    indices.push(frontCenter, j, (j + 1) % ringCount);
  }

  const rearCenter = positions.length / 3;
  const lastRow = (stations.length - 1) * ringCount;
  positions.push(0, 0.54, 2.39);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringCount; j++) {
    indices.push(rearCenter, lastRow + ((j + 1) % ringCount), lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ultra-low, forward-swept stealth fighter Lamborghini canopy with hexagonal side profile
 * and fastback flying-buttress slope plunging into the V12 engine deck.
 */
function buildLamborghiniCanopyGeometry(): THREE.BufferGeometry {
  const stations = [
    { z: -1.04, wBase: 0.72, wTop: 0.58, yBase: 0.68, yTop: 0.70 },
    { z: -0.66, wBase: 0.74, wTop: 0.56, yBase: 0.73, yTop: 0.94 },
    { z: -0.26, wBase: 0.73, wTop: 0.52, yBase: 0.76, yTop: 1.09 },
    { z: 0.14, wBase: 0.72, wTop: 0.51, yBase: 0.78, yTop: 1.125 },
    { z: 0.56, wBase: 0.72, wTop: 0.50, yBase: 0.80, yTop: 1.095 },
    { z: 1.02, wBase: 0.70, wTop: 0.46, yBase: 0.83, yTop: 0.99 },
    { z: 1.56, wBase: 0.64, wTop: 0.42, yBase: 0.85, yTop: 0.885 },
    { z: 1.98, wBase: 0.56, wTop: 0.36, yBase: 0.84, yTop: 0.845 },
  ];

  const ringCount = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const pts: Array<[number, number, number]> = [
      [0, s.yTop, s.z],
      [s.wTop * 0.55, s.yTop - 0.008, s.z],
      [s.wTop, s.yTop - 0.04, s.z],
      [s.wTop * 0.42 + s.wBase * 0.6, s.yTop * 0.46 + s.yBase * 0.54, s.z],
      [s.wBase, s.yBase, s.z],
      [s.wBase * 0.4, s.yBase - 0.01, s.z],
      [0, s.yBase - 0.01, s.z],
      [-s.wBase * 0.4, s.yBase - 0.01, s.z],
      [-s.wBase, s.yBase, s.z],
      [-(s.wTop * 0.42 + s.wBase * 0.6), s.yTop * 0.46 + s.yBase * 0.54, s.z],
      [-s.wTop, s.yTop - 0.04, s.z],
      [-s.wTop * 0.55, s.yTop - 0.008, s.z],
    ];
    for (let j = 0; j < ringCount; j++) {
      positions.push(pts[j][0], pts[j][1], pts[j][2]);
      uvs.push(j / ringCount, i / (stations.length - 1));
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * ringCount;
    const rowB = (i + 1) * ringCount;
    for (let j = 0; j < ringCount; j++) {
      const next = (j + 1) % ringCount;
      indices.push(rowA + j, rowB + j, rowA + next);
      indices.push(rowB + j, rowB + next, rowA + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Soft additive headlight light beam projected low along the wet asphalt road.
 * Completely replaces any ugly solid gray/white volumetric cone mesh.
 */
function createRoadHeadlightBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#dbeeff') },
      uOpacity: { value: 0.42 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        // vUv.y = 0 at headlight, 1 at far end
        float along = smoothstep(0.0, 0.08, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.85);
        // Smooth Gaussian-like lateral falloff so edges melt seamlessly into wet tarmac
        float center = (vUv.x - 0.5) * 2.0;
        float spread = exp(-center * center * 3.8);
        // Slight brighter core near origin
        float core = exp(-center * center * 12.0) * pow(max(0.0, 1.0 - vUv.y), 2.8) * 0.45;
        float alpha = (along * spread + core) * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createWheelMesh(
  radius: number,
  width: number,
  isLeft: boolean,
  tireMat: THREE.MeshStandardMaterial,
  rimMat: THREE.MeshStandardMaterial,
  rotorMat: THREE.MeshStandardMaterial,
  caliperMat: THREE.MeshStandardMaterial,
): { steerGroup: THREE.Group; spinGroup: THREE.Group } {
  const steerGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerGroup.add(spinGroup);

  const sideSign = isLeft ? -1 : 1;
  const rimRadius = radius * 0.72;

  // Open-ended hollow tire tread band (NEVER blocks the wheel face!)
  const tireTreadGeo = new THREE.CylinderGeometry(radius, radius, width, 28, 1, true);
  tireTreadGeo.rotateZ(Math.PI / 2);
  const tireTread = new THREE.Mesh(tireTreadGeo, tireMat);
  tireTread.castShadow = true;
  tireTread.receiveShadow = true;
  spinGroup.add(tireTread);

  // Outer & inner rubber tire sidewalls using RingGeometry (leaves rim center wide open!)
  const sidewallGeo = new THREE.RingGeometry(rimRadius * 0.96, radius, 28);
  const outerSidewall = new THREE.Mesh(sidewallGeo, tireMat);
  outerSidewall.rotation.y = sideSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  outerSidewall.position.x = sideSign * (width * 0.495);
  spinGroup.add(outerSidewall);

  const innerSidewall = new THREE.Mesh(sidewallGeo, tireMat);
  innerSidewall.rotation.y = sideSign > 0 ? -Math.PI / 2 : Math.PI / 2;
  innerSidewall.position.x = -sideSign * (width * 0.495);
  spinGroup.add(innerSidewall);

  // Rounded outer tire shoulder bevel ring
  const sidewallRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.91, radius * 0.085, 8, 28),
    tireMat,
  );
  sidewallRing.rotation.y = Math.PI / 2;
  sidewallRing.position.x = sideSign * (width * 0.42);
  spinGroup.add(sidewallRing);

  // Dark inner barrel backing inside wheel cavity
  const barrelBack = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius * 0.96, rimRadius * 0.96, width * 0.88, 24, 1, true),
    tireMat,
  );
  barrelBack.rotation.z = Math.PI / 2;
  spinGroup.add(barrelBack);

  const innerDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimRadius * 0.95, 22),
    tireMat,
  );
  innerDisc.rotation.y = sideSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  innerDisc.position.x = sideSign * (width * 0.08);
  spinGroup.add(innerDisc);

  // Gleaming outer metallic rim lip
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimRadius, 0.02, 10, 28), rimMat);
  lip.rotation.y = Math.PI / 2;
  lip.position.x = sideSign * (width * 0.475);
  spinGroup.add(lip);

  // 10-spoke forged alloy rim clearly visible on outer face
  const spokeCount = 10;
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, rimRadius * 0.96, 0.032),
      rimMat,
    );
    spoke.position.set(
      sideSign * (width * 0.445),
      Math.cos(angle) * (rimRadius * 0.48),
      Math.sin(angle) * (rimRadius * 0.48),
    );
    spoke.rotation.x = angle;
    spinGroup.add(spoke);
  }

  // Center lock nut hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.065, 16), caliperMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = sideSign * (width * 0.475);
  spinGroup.add(hub);

  // Vented brake rotor disc visible behind spokes (spins with wheel)
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, 0.032, 22), rotorMat);
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = sideSign * (width * 0.28);
  spinGroup.add(rotor);

  // Painted brake caliper (mounted to steerGroup so it stays upright & stationary!)
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.11), caliperMat);
  caliper.position.set(sideSign * (width * 0.30), radius * 0.14, 0.15);
  steerGroup.add(caliper);

  return { steerGroup, spinGroup };
}

export function createPlayerCar(
  initialPaint: CarPaintFinish = CAR_PAINTS[0],
  initialCarId: CarId = 'lamborghini',
): PlayerCarRig {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const bodyGroup = new THREE.Group();
  bodyGroup.rotation.order = 'YXZ';
  const proceduralBody = new THREE.Group();
  const customModelSlot = new THREE.Group();
  customModelSlot.visible = false;

  root.add(bodyGroup);
  bodyGroup.add(proceduralBody);
  bodyGroup.add(customModelSlot);

  let activeCarId: CarId = initialCarId;

  // Shared materials with varied roughness/metalness between adjacent parts
  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialPaint.color),
    metalness: initialPaint.metalness,
    roughness: initialPaint.roughness,
    clearcoat: initialPaint.clearcoat,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.55,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#11151d',
    metalness: 0.35,
    roughness: 0.42,
    envMapIntensity: 0.9,
  });

  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: '#0b0e14',
    metalness: 0.25,
    roughness: 0.65,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#08101c',
    metalness: 0.15,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.85,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#151921',
    roughness: 0.85,
    metalness: 0.08,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#9aa7b8',
    metalness: 0.92,
    roughness: 0.2,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#14171c',
    roughness: 0.82,
    metalness: 0.05,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.9,
    roughness: 0.22,
    envMapIntensity: 1.7,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#6b7280',
    metalness: 0.88,
    roughness: 0.3,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    metalness: 0.45,
    roughness: 0.26,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d8e2ee',
    metalness: 0.94,
    roughness: 0.14,
    envMapIntensity: 1.65,
  });

  // All chassis/body builders mount into `lamboGroup` or new group inside `proceduralBody`
  const lamboGroup = new THREE.Group();
  proceduralBody.add(lamboGroup);

  // 1. Primary sculpted Lamborghini V12 wedge widebody shell
  const bodyMesh = new THREE.Mesh(buildLamborghiniBodyGeometry(), bodyPaintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  proceduralBody.add(bodyMesh);

  // Twin aggressive front hood nostrils / crease vents (Revuelto/Aventador signature)
  const hoodVentGeo = new THREE.BoxGeometry(0.26, 0.028, 0.56);
  const leftVent = new THREE.Mesh(hoodVentGeo, trimDarkMat);
  leftVent.position.set(-0.34, 0.61, -1.52);
  leftVent.rotation.x = -0.17;
  leftVent.rotation.y = 0.14;
  proceduralBody.add(leftVent);
  const rightVent = leftVent.clone();
  rightVent.position.x = 0.34;
  rightVent.rotation.y = -0.14;
  proceduralBody.add(rightVent);

  // Center crisp spine crease on front hood
  const hoodCrease = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 1.15), bodyPaintMat);
  hoodCrease.position.set(0, 0.55, -1.68);
  hoodCrease.rotation.x = -0.16;
  proceduralBody.add(hoodCrease);

  // 2. Ultra-low stealth fighter canopy + carbon roof cap + flying buttresses
  const canopyMesh = new THREE.Mesh(buildLamborghiniCanopyGeometry(), glassMat);
  canopyMesh.castShadow = true;
  proceduralBody.add(canopyMesh);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.024, 0.62), carbonMat);
  roofCap.position.set(0, 1.115, 0.18);
  proceduralBody.add(roofCap);

  // Body-colored A-pillars tucked flush along the windshield edge
  for (const sx of [-0.54, 0.54]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.03, 0.72), bodyPaintMat);
    aPillar.position.set(sx, 0.91, -0.58);
    aPillar.rotation.x = -0.49;
    aPillar.rotation.z = sx > 0 ? 0.18 : -0.18;
    proceduralBody.add(aPillar);

    // Sculpted rear flying buttresses tucked smoothly into the rear deck
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.92), bodyPaintMat);
    buttress.position.set(sx * 0.9, 0.94, 1.18);
    buttress.rotation.x = 0.26;
    buttress.rotation.y = sx > 0 ? -0.1 : 0.1;
    proceduralBody.add(buttress);
  }

  // Iconic Lamborghini stepped carbon V12 engine louvers + subtle engine bay glow
  const engineBayMat = new THREE.MeshStandardMaterial({
    color: '#1f242e',
    metalness: 0.72,
    roughness: 0.34,
  });
  const engineCover = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.92), engineBayMat);
  engineCover.position.set(0, 0.85, 1.28);
  engineCover.rotation.x = 0.12;
  proceduralBody.add(engineCover);

  // Glowing twin amber-red V12 cylinder bank accents peeking beneath louvers
  const bankMat = new THREE.MeshBasicMaterial({ color: '#b91c1c' });
  for (const bx of [-0.18, 0.18]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.68), bankMat);
    bank.position.set(bx, 0.88, 1.26);
    bank.rotation.x = 0.12;
    proceduralBody.add(bank);
  }

  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.84 - i * 0.04, 0.024, 0.12), carbonMat);
    slat.position.set(0, 0.98 - i * 0.038, 0.96 + i * 0.22);
    slat.rotation.x = 0.18;
    proceduralBody.add(slat);
  }

  // Interior silhouette visible through smoked stealth glass
  const interiorGroup = new THREE.Group();
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.18, 0.34), interiorMat);
  dash.position.set(0, 0.72, -0.34);
  interiorGroup.add(dash);

  for (const sx of [-0.28, 0.28]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.40, 0.11), interiorMat);
    seatBack.position.set(sx, 0.77, 0.22);
    seatBack.rotation.x = -0.26;
    interiorGroup.add(seatBack);
  }

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.017, 8, 16), carbonMat);
  steeringWheel.position.set(-0.28, 0.79, -0.18);
  steeringWheel.rotation.x = 0.35;
  interiorGroup.add(steeringWheel);

  const gaugeGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.04, 0.02),
    new THREE.MeshBasicMaterial({ color: '#f59e0b' }),
  );
  gaugeGlow.position.set(-0.28, 0.79, -0.40);
  interiorGroup.add(gaugeGlow);
  proceduralBody.add(interiorGroup);

  // 3. Aggressive Lamborghini front splitter, intake fangs, dive planes, side skirts & giant V12 side air intakes
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.042, 0.48), carbonMat);
  splitter.position.set(0, 0.115, -2.32);
  splitter.castShadow = true;
  proceduralBody.add(splitter);

  const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.20, 0.20), trimDarkMat);
  frontIntake.position.set(0, 0.22, -2.35);
  proceduralBody.add(frontIntake);

  // Vertical Y-blade front intake fangs (signature Aventador SVJ nose)
  for (const fx of [-0.52, 0, 0.52]) {
    const fang = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.22, 0.22), carbonMat);
    fang.position.set(fx, 0.22, -2.36);
    fang.rotation.z = fx === 0 ? 0 : fx > 0 ? -0.24 : 0.24;
    proceduralBody.add(fang);
  }

  for (const sx of [-0.96, 0.96]) {
    const sideSign = sx > 0 ? 1 : -1;
    // Lower carbon aero side skirt with subtle blade winglet
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 2.38), carbonMat);
    skirt.position.set(sx, 0.115, 0.02);
    skirt.castShadow = true;
    proceduralBody.add(skirt);

    // Front corner carbon dive plane (canard)
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.026, 0.28), carbonMat);
    canard.position.set(sx * 0.96, 0.24, -2.06);
    canard.rotation.z = sideSign * 0.22;
    canard.rotation.y = sideSign * -0.18;
    proceduralBody.add(canard);

    // Giant hexagonal V12 side air intake scoop ahead of rear haunch
    const intakeBezel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.62), trimDarkMat);
    intakeBezel.position.set(sx * 0.98, 0.52, 0.62);
    intakeBezel.rotation.y = sideSign * 0.18;
    proceduralBody.add(intakeBezel);

    const intakeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.05, 0.58), bodyPaintMat);
    intakeBlade.position.set(sx * 0.99, 0.52, 0.58);
    intakeBlade.rotation.x = 0.22;
    intakeBlade.rotation.y = sideSign * 0.18;
    proceduralBody.add(intakeBlade);

    // Sharp angular aero wing mirror
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.036, 0.07), carbonMat);
    stalk.position.set(sx * 0.85, 0.77, -0.44);
    proceduralBody.add(stalk);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.075, 0.14), bodyPaintMat);
    housing.position.set(sx * 0.96, 0.80, -0.42);
    housing.rotation.y = sideSign * -0.16;
    proceduralBody.add(housing);
  }

  // Recessed inner wheel well liners tucked cleanly inside fenders (never poke out!)
  const wellMat = new THREE.MeshBasicMaterial({ color: '#030407' });
  const wheelWellCoords: Array<[number, number]> = [
    [-0.78, -1.36],
    [0.78, -1.36],
    [-0.82, 1.38],
    [0.82, 1.38],
  ];
  for (const [wx, wz] of wheelWellCoords) {
    const liner = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 16), wellMat);
    liner.rotation.z = Math.PI / 2;
    liner.position.set(wx, 0.34, wz);
    proceduralBody.add(liner);
  }

  // 4. Aggressive rear carbon diffuser with sharp strakes + high-mounted hexagonal quad exhaust!
  const rearFasciaMesh = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.36, 0.08), trimDarkMat);
  rearFasciaMesh.position.set(0, 0.58, 2.345);
  proceduralBody.add(rearFasciaMesh);

  const diffuserBase = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.28, 0.44), carbonMat);
  diffuserBase.position.set(0, 0.24, 2.22);
  diffuserBase.rotation.x = 0.22;
  proceduralBody.add(diffuserBase);

  for (let i = -3; i <= 3; i++) {
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.26, 0.42), trimDarkMat);
    strake.position.set(i * 0.22, 0.22, 2.28);
    strake.rotation.x = 0.22;
    proceduralBody.add(strake);
  }

  // High-mounted Revuelto/Aventador SVJ style central hexagonal exhaust surround
  const exhaustHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 6), carbonMat);
  exhaustHousing.scale.set(2.05, 1.0, 0.85);
  exhaustHousing.rotation.x = Math.PI / 2;
  exhaustHousing.position.set(0, 0.56, 2.35);
  proceduralBody.add(exhaustHousing);

  const exhaustGlowMats: THREE.MeshBasicMaterial[] = [];
  const exhaustFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.064, 0.78, 12);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.39);

  for (const ex of [-0.26, -0.09, 0.09, 0.26]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.058, 0.22, 14), titaniumMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.56, 2.36);
    proceduralBody.add(pipe);

    const innerGlowMat = new THREE.MeshBasicMaterial({ color: '#ff5c1a' });
    exhaustGlowMats.push(innerGlowMat);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.048, 12), innerGlowMat);
    core.position.set(ex, 0.56, 2.472);
    proceduralBody.add(core);
  }

  // Twin dramatic blue NOS flame cones anchored to outer pair
  for (const fx of [-0.22, 0.22]) {
    const flameMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(fx, 0.56, 2.46);
    proceduralBody.add(flame);
    exhaustFlames.push(flame);
  }

  // 5. Sculpted Lamborghini SVJ active carbon rear wing with beveled airfoil & painted endplates
  const wingGroup = new THREE.Group();
  const airfoil = new THREE.Shape();
  airfoil.moveTo(-0.18, 0.0);
  airfoil.quadraticCurveTo(0.0, 0.04, 0.18, 0.032);
  airfoil.lineTo(0.18, 0.008);
  airfoil.quadraticCurveTo(0.0, -0.018, -0.18, -0.008);
  airfoil.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(airfoil, {
    depth: 2.02,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 12,
  });
  wingGeo.rotateY(Math.PI / 2);
  wingGeo.translate(-1.01, 0, 0);
  const wingBlade = new THREE.Mesh(wingGeo, carbonMat);
  wingBlade.position.set(0, 1.13, 2.18);
  wingBlade.rotation.x = 0.07;
  wingBlade.castShadow = true;
  wingGroup.add(wingBlade);

  const endShape = new THREE.Shape();
  endShape.moveTo(-0.24, -0.09);
  endShape.lineTo(0.22, -0.12);
  endShape.quadraticCurveTo(0.26, 0.02, 0.2, 0.13);
  endShape.lineTo(-0.19, 0.1);
  endShape.quadraticCurveTo(-0.25, 0.01, -0.24, -0.09);
  const endGeo = new THREE.ExtrudeGeometry(endShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  endGeo.rotateY(Math.PI / 2);
  for (const sx of [-1.01, 0.986]) {
    const endplate = new THREE.Mesh(endGeo, bodyPaintMat);
    endplate.position.set(sx, 1.125, 2.18);
    wingGroup.add(endplate);
  }
  for (const sx of [-0.52, 0.52]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.34, 0.22), carbonMat);
    pylon.position.set(sx, 0.95, 2.08);
    pylon.rotation.x = -0.26;
    wingGroup.add(pylon);
  }
  proceduralBody.add(wingGroup);

  // 6. Signature Lamborghini Y-shape LED headlights & Y-shape crimson LED taillights!
  const headMat = new THREE.MeshStandardMaterial({
    color: '#e8f3ff',
    emissive: new THREE.Color('#dceeff'),
    emissiveIntensity: 1.85,
    roughness: 0.12,
  });

  for (const sx of [-0.66, 0.66]) {
    const sideSign = sx > 0 ? 1 : -1;
    const hGroup = new THREE.Group();
    hGroup.position.set(sx, 0.49, -2.14);
    hGroup.rotation.y = sideSign * -0.34;
    hGroup.rotation.x = 0.22;

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.14), trimDarkMat);
    hGroup.add(bezel);

    // Sharp horizontal inner Y-stem
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.04), headMat);
    stem.position.set(sideSign * -0.06, 0, -0.065);
    hGroup.add(stem);

    // Upper & lower forked Y arms
    const armUp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.04), headMat);
    armUp.position.set(sideSign * 0.11, 0.032, -0.065);
    armUp.rotation.z = sideSign * 0.42;
    hGroup.add(armUp);

    const armLow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.04), headMat);
    armLow.position.set(sideSign * 0.11, -0.032, -0.065);
    armLow.rotation.z = sideSign * -0.42;
    hGroup.add(armLow);

    proceduralBody.add(hGroup);
  }

  // Refined Y-shape signature LED taillights flanking the rear fascia
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#e11d38',
    emissive: new THREE.Color('#ff1428'),
    emissiveIntensity: 1.15,
    roughness: 0.16,
  });

  for (const sx of [-0.66, 0.66]) {
    const sideSign = sx > 0 ? 1 : -1;
    const tGroup = new THREE.Group();
    tGroup.position.set(sx, 0.72, 2.382);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.03), trimDarkMat);
    bezel.position.z = -0.015;
    tGroup.add(bezel);

    // Horizontal Y-stem pointing inward
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.03), brakeLightMat);
    stem.position.set(sideSign * -0.07, 0, 0.008);
    tGroup.add(stem);

    // Outer forked Y arms
    const yUp = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.026, 0.03), brakeLightMat);
    yUp.position.set(sideSign * 0.11, 0.036, 0.008);
    yUp.rotation.z = sideSign * 0.45;
    tGroup.add(yUp);

    const yLow = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.026, 0.03), brakeLightMat);
    yLow.position.set(sideSign * 0.11, -0.036, 0.008);
    yLow.rotation.z = sideSign * -0.45;
    tGroup.add(yLow);

    proceduralBody.add(tGroup);
  }

  // Subtle F1 center rain light inside rear diffuser
  const rainLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.042, 0.024),
    new THREE.MeshBasicMaterial({ color: '#dc2626' }),
  );
  rainLed.position.set(0, 0.28, 2.43);
  proceduralBody.add(rainLed);

  // Twin slim integrated Reverse LED strips
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    emissive: new THREE.Color('#e2eefc'),
    emissiveIntensity: 0.0,
    roughness: 0.22,
  });
  for (const rx of [-0.34, 0.34]) {
    const revLens = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.028), reverseLightMat);
    revLens.position.set(rx, 0.40, 2.385);
    proceduralBody.add(revLens);
  }
  const reverseGlow = new THREE.PointLight('#dceeff', 0, 6.2, 2.0);
  reverseGlow.position.set(0, 0.62, 2.8);
  root.add(reverseGlow);

  // Move initial Lamborghini parts into lamboGroup for seamless swapping
  while (proceduralBody.children.length > 1) {
    const ch = proceduralBody.children[1];
    proceduralBody.remove(ch);
    lamboGroup.add(ch);
  }
  const sharedCarMats: CarMaterialSet = {
    bodyPaintMat,
    carbonMat,
    trimDarkMat,
    glassMat,
    interiorMat,
    titaniumMat,
    chromeMat,
    headMat,
    brakeLightMat,
    reverseLightMat,
    wellMat,
  };
  let activeBodyGroup: THREE.Group = lamboGroup;
  let activeSteeringWheel: THREE.Object3D = steeringWheel;
  let activeExhaustGlowMats: THREE.MeshBasicMaterial[] = exhaustGlowMats;
  let activeExhaustFlames: THREE.Mesh[] = exhaustFlames;
  let activeIsElectric = false;

  // 7. Soft additive headlight beams hugging the wet asphalt road (extended reach & clarity)
  const beamGeo = new THREE.PlaneGeometry(4.8, 40);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, -20);
  const beamMatLeft = createRoadHeadlightBeamMaterial();
  const beamMatRight = createRoadHeadlightBeamMaterial();
  const beamLeft = new THREE.Mesh(beamGeo, beamMatLeft);
  beamLeft.position.set(-0.68, 0.036, -2.25);
  beamLeft.rotation.y = 0.03;
  beamLeft.renderOrder = 3;
  const beamRight = new THREE.Mesh(beamGeo, beamMatRight);
  beamRight.position.set(0.68, 0.036, -2.25);
  beamRight.rotation.y = -0.03;
  beamRight.renderOrder = 3;
  root.add(beamLeft, beamRight);

  // Real illumination spots reaching far ahead down wet night tarmac
  const headlightSpots: THREE.SpotLight[] = [];
  for (const sx of [-0.65, 0.65]) {
    const spot = new THREE.SpotLight('#e2f0ff', 115, 108, Math.PI / 5.0, 0.72, 1.15);
    spot.position.set(sx, 0.66, -2.18);
    const target = new THREE.Object3D();
    target.position.set(sx * 0.42, 0.0, -44);
    root.add(target);
    spot.target = target;
    root.add(spot);
    headlightSpots.push(spot);
  }

  // 8. 4 independent wheel assemblies with suspension raycast targets
  const wheelRadiusFront = 0.34;
  const wheelRadiusRear = 0.355;
  const wheelSpecs: Array<{ x: number; z: number; r: number; w: number; front: boolean; left: boolean }> = [
    { x: -0.95, z: -1.36, r: wheelRadiusFront, w: 0.28, front: true, left: true },
    { x: 0.95, z: -1.36, r: wheelRadiusFront, w: 0.28, front: true, left: false },
    { x: -1.02, z: 1.38, r: wheelRadiusRear, w: 0.34, front: false, left: true },
    { x: 1.02, z: 1.38, r: wheelRadiusRear, w: 0.34, front: false, left: false },
  ];

  const wheels: WheelAssembly[] = wheelSpecs.map((spec) => {
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, spec.r, spec.z);
    const { steerGroup, spinGroup } = createWheelMesh(
      spec.r,
      spec.w,
      spec.left,
      tireMat,
      rimMat,
      rotorMat,
      caliperMat,
    );
    pivot.add(steerGroup);
    root.add(pivot);
    return {
      pivot,
      steerGroup,
      spinGroup,
      restPos: new THREE.Vector3(spec.x, spec.r, spec.z),
      isFront: spec.front,
      isLeft: spec.left,
      radius: spec.r,
      compression: 0,
      compressionVel: 0,
    };
  });

  // 9. Tight grounded radial contact shadow directly beneath chassis & tires
  const contactShadowTex = createContactShadowTexture();
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.68, 5.32),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  const setPaint = (finish: CarPaintFinish) => {
    bodyPaintMat.color.set(finish.color);
    bodyPaintMat.metalness = finish.metalness;
    bodyPaintMat.roughness = finish.roughness;
    bodyPaintMat.clearcoat = finish.clearcoat;
    bodyPaintMat.needsUpdate = true;
    caliperMat.color.set(finish.id === 'rosso' ? '#eab308' : finish.id === 'giallo' ? '#dc2626' : '#f59e0b');
  };

  // Subtle crimson rear light pool so braking/drifting casts bright red onto wet tarmac & diffuser
  const rearBrakeLight = new THREE.PointLight('#ff1a2c', 0.8, 7.5, 2.0);
  rearBrakeLight.position.set(0, 0.72, 2.85);
  root.add(rearBrakeLight);

  const setHeadlightTint = (hex: string) => {
    headMat.emissive.set(hex);
    for (let i = 0; i < headlightSpots.length; i++) {
      headlightSpots[i].color.set(hex);
    }
    beamMatLeft.uniforms.uColor.value.set(hex);
    beamMatRight.uniforms.uColor.value.set(hex);
  };

  const setTaillightTint = (hex: string) => {
    brakeLightMat.color.set(hex);
    brakeLightMat.emissive.set(hex);
    rearBrakeLight.color.set(hex);
  };

  const setBrakeIntensity = (amount: number) => {
    const clamped = Math.max(0, Math.min(1, amount));
    brakeLightMat.emissiveIntensity = 1.0 + clamped * 1.45;
    rearBrakeLight.intensity = 0.25 + clamped * 1.55;
  };

  const setReverseLight = (active: boolean) => {
    reverseLightMat.emissiveIntensity = active ? 1.55 : 0.0;
    reverseGlow.intensity = active ? 1.35 : 0.0;
  };

  const setNitroVisual = (amount: number, time: number) => {
    const flicker = 0.82 + Math.sin(time * 55) * 0.18;
    for (let i = 0; i < activeExhaustFlames.length; i++) {
      const f = activeExhaustFlames[i];
      const m = f.material as THREE.MeshBasicMaterial;
      m.opacity = amount * (activeIsElectric ? 0.55 : 0.85) * flicker;
      f.scale.set(0.85 + amount * 0.45, 0.85 + amount * 0.45, (0.4 + amount * 1.45) * flicker);
    }
    const glowHex = activeIsElectric
      ? (amount > 0.25 ? '#e0f2fe' : '#38bdf8')
      : (amount > 0.25 ? '#7dd3fc' : '#ff5c1a');
    for (let i = 0; i < activeExhaustGlowMats.length; i++) {
      activeExhaustGlowMats[i].color.set(glowHex);
    }
  };

  const sharedMatsSet = new Set<THREE.Material>([
    bodyPaintMat,
    carbonMat,
    trimDarkMat,
    glassMat,
    interiorMat,
    titaniumMat,
    chromeMat,
    headMat,
    brakeLightMat,
    reverseLightMat,
    wellMat,
    tireMat,
    rimMat,
    rotorMat,
    caliperMat,
  ]);

  const disposeObjectGeometries = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => {
            if (!sharedMatsSet.has(m)) m.dispose();
          });
        } else if (mesh.material && !sharedMatsSet.has(mesh.material)) {
          mesh.material.dispose();
        }
      }
    });
  };

  const rebuildWheels = (carId: CarId) => {
    const spec = getCarSpec(carId);
    for (const w of wheels) {
      root.remove(w.pivot);
      disposeObjectGeometries(w.pivot);
    }
    wheels.length = 0;
    for (const ws of spec.wheels) {
      const pivot = new THREE.Group();
      pivot.position.set(ws.x, ws.r, ws.z);
      const { steerGroup, spinGroup } = createWheelMesh(
        ws.r,
        ws.w,
        ws.left,
        tireMat,
        rimMat,
        rotorMat,
        caliperMat,
      );
      pivot.add(steerGroup);
      root.add(pivot);
      wheels.push({
        pivot,
        steerGroup,
        spinGroup,
        restPos: new THREE.Vector3(ws.x, ws.r, ws.z),
        isFront: ws.front,
        isLeft: ws.left,
        radius: ws.r,
        compression: 0,
        compressionVel: 0,
      });
    }
  };

  const setCarModel = (carId: CarId, paint?: CarPaintFinish) => {
    const spec = getCarSpec(carId);
    activeCarId = carId;
    activeIsElectric = spec.isElectric;

    // Reset GLB custom override when picking a dealership vehicle
    customModelSlot.visible = false;
    proceduralBody.visible = true;

    if (activeBodyGroup !== lamboGroup) {
      proceduralBody.remove(activeBodyGroup);
      disposeObjectGeometries(activeBodyGroup);
    } else {
      lamboGroup.visible = false;
    }

    if (carId === 'lamborghini') {
      lamboGroup.visible = true;
      activeBodyGroup = lamboGroup;
      activeSteeringWheel = steeringWheel;
      activeExhaustGlowMats = exhaustGlowMats;
      activeExhaustFlames = exhaustFlames;
    } else {
      const built =
        carId === 'tesla'
          ? buildTeslaModelS(sharedCarMats)
          : carId === 'bmw'
            ? buildBmwM4(sharedCarMats)
            : carId === 'peugeot207'
              ? buildPeugeot207(sharedCarMats)
              : buildToyotaPrado(sharedCarMats);
      proceduralBody.add(built.group);
      activeBodyGroup = built.group;
      activeSteeringWheel = built.steeringWheel;
      activeExhaustGlowMats = built.exhaustGlowMats;
      activeExhaustFlames = built.exhaustFlames;
    }

    // Update wheel stance, contact shadow, and headlight beam positions
    rebuildWheels(carId);
    contactShadow.scale.set(spec.shadowSize[0] / 2.68, spec.shadowSize[1] / 5.32, 1);
    headlightSpots[0].position.set(-spec.headlightX, spec.headlightY, spec.headlightZ);
    headlightSpots[1].position.set(spec.headlightX, spec.headlightY, spec.headlightZ);
    beamLeft.position.set(-spec.headlightX, 0.036, spec.headlightZ - 0.06);
    beamRight.position.set(spec.headlightX, 0.036, spec.headlightZ - 0.06);
    rearBrakeLight.position.set(0, spec.tailAnchor[1], spec.tailAnchor[2] + 0.48);

    // Sync exposed handle fields on returned object
    rig.steeringWheel = activeSteeringWheel;
    rig.exhaustGlowMats = activeExhaustGlowMats;
    rig.exhaustFlames = activeExhaustFlames;

    if (paint) setPaint(paint);
  };

  const loadCustomGLB = async (file: File) => {
    const url = URL.createObjectURL(file);
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;

      // Normalize scale to ~4.7m length and ground bottom-center
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const maxHorizontal = Math.max(size.x, size.z, 0.001);
      const scale = 4.72 / maxHorizontal;
      model.scale.setScalar(scale);

      box.setFromObject(model);
      const center = new THREE.Vector3();
      box.getCenter(center);
      model.position.set(-center.x, -box.min.y, -center.z);

      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });

      while (customModelSlot.children.length > 0) {
        customModelSlot.remove(customModelSlot.children[0]);
      }
      customModelSlot.add(model);
      customModelSlot.visible = true;
      proceduralBody.visible = false;
      for (const w of wheels) {
        w.pivot.visible = false;
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const dispose = () => {
    contactShadowTex.dispose();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  };

  const rig: PlayerCarRig = {
    root,
    bodyGroup,
    customModelSlot,
    proceduralBody,
    wheels,
    steeringWheel,
    bodyPaintMat,
    brakeLightMat,
    exhaustGlowMats,
    exhaustFlames,
    headlightSpots,
    headlightBeamMeshes: [beamLeft, beamRight],
    contactShadow,
    setPaint,
    setHeadlightTint,
    setTaillightTint,
    setBrakeIntensity,
    setReverseLight,
    setNitroVisual,
    setCarModel,
    getCarId: () => activeCarId,
    loadCustomGLB,
    dispose,
  };

  if (initialCarId !== 'lamborghini') {
    setCarModel(initialCarId, initialPaint);
  }

  return rig;
}
