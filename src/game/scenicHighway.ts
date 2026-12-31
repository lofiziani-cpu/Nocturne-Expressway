import * as THREE from 'three';
import {
  createAsphaltTextures,
  createContactShadowTexture,
  createGlowSpriteTexture,
  createGuardrailTextures,
  createHighwaySignTexture,
  createRockTextures,
  createTerrainDetailTextures,
} from './textures.ts';
import { buildFastbackCanopyGeometry, buildSculptedBodyGeometry } from './carModel.ts';
import { buildSleekTrafficMesh, createSharedVehicleGeometries, SleekVehicleKind } from './vehicleMeshes.ts';

export type ScenicBiome = 'Desert' | 'Plains' | 'Mountain Pass';

export const SCENIC_HALF_DRIVE_WIDTH = 8.4; // wide scenic 2-way highway
const CHUNK_LEN = 64;
const ACTIVE_BACK = 3;
const ACTIVE_AHEAD = 10;
const BIOME_CYCLE_LEN = 3000; // 1000m Desert -> 1000m Plains & Hills -> 1000m Mountain Pass & Waterfalls

export interface ScenicTrafficCar {
  group: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  zPos: number;
  lateral: number;
  dir: 1 | -1; // -1 = heading forward (-Z), +1 = oncoming (+Z)
  speedMs: number;
  halfWidth: number;
  halfLength: number;
  nearMissed: boolean;
}

export interface ScenicHighwaySample {
  centerX: number;
  y: number;
  dxDz: number;
  dyDz: number;
  forwardX: number;
  forwardZ: number;
  rightX: number;
  rightZ: number;
  biome: ScenicBiome;
  desertWeight: number;
  plainsWeight: number;
  mountainWeight: number;
}

interface WaterfallInstance {
  group: THREE.Group;
  position: THREE.Vector3;
  mistSprites: Array<{ sprite: THREE.Sprite; phase: number; baseX: number; baseY: number; baseZ: number }>;
}

interface ScenicChunk {
  chunkIndex: number;
  group: THREE.Group;
  roadMesh: THREE.Mesh;
  terrainMesh: THREE.Mesh;
  guardMesh: THREE.Mesh;
  curbMesh: THREE.Mesh;
  pineTrunkInst: THREE.InstancedMesh;
  pineCrownInst: THREE.InstancedMesh;
  decidTrunkInst: THREE.InstancedMesh;
  decidCrownInst: THREE.InstancedMesh;
  bushInst: THREE.InstancedMesh;
  cactusInst: THREE.InstancedMesh;
  rockInst: THREE.InstancedMesh;
  mesaInst: THREE.InstancedMesh;
  peakInst: THREE.InstancedMesh;
  grassInst: THREE.InstancedMesh;
  postInst: THREE.InstancedMesh;
  lampPoleInst: THREE.InstancedMesh;
  lampBulbInst: THREE.InstancedMesh;
  lampPoolInst: THREE.InstancedMesh;
  gantryGroup: THREE.Group;
  gantrySignMesh: THREE.Mesh;
  waterfalls: WaterfallInstance[];
}

export interface ScenicHighwaySystem {
  group: THREE.Group;
  trafficCars: ScenicTrafficCar[];
  sampleAtZ: (z: number) => ScenicHighwaySample;
  getNearestWaterfallDist: (pos: THREE.Vector3) => number;
  reset: () => void;
  update: (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    onNearMiss: () => void,
  ) => void;
  dispose: () => void;
}

function hash2(a: number, b: number): number {
  let s = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b ^ 0xc2b2ae35, 0x27d4eb2f);
  s = (s ^ (s >>> 15)) >>> 0;
  return s / 4294967296;
}

/**
 * Analytic smooth centerline X(z) with sweeping desert highways, rolling plains curves,
 * and winding cliffside mountain pass bends (driving forward decreases Z).
 */
function roadCenterX(z: number): number {
  return Math.sin(z * 0.0022) * 64 + Math.sin(z * 0.0056 + 0.8) * 24;
}

function roadCenterDXDZ(z: number): number {
  return Math.cos(z * 0.0022) * 64 * 0.0022 + Math.cos(z * 0.0056 + 0.8) * 24 * 0.0056;
}

function computeBiomeWeights(z: number): {
  desert: number;
  plains: number;
  mountain: number;
  biome: ScenicBiome;
} {
  const dist = ((-z % BIOME_CYCLE_LEN) + BIOME_CYCLE_LEN) % BIOME_CYCLE_LEN;
  const blend = 200;

  let desert = 0;
  let plains = 0;
  let mountain = 0;

  if (dist < 1000) {
    desert = 1;
    if (dist > 1000 - blend) {
      const t = THREE.MathUtils.smoothstep(dist, 1000 - blend, 1000);
      desert = 1 - t;
      plains = t;
    } else if (dist < blend) {
      const t = THREE.MathUtils.smoothstep(dist, 0, blend);
      desert = t;
      mountain = 1 - t;
    }
  } else if (dist < 2000) {
    plains = 1;
    if (dist > 2000 - blend) {
      const t = THREE.MathUtils.smoothstep(dist, 2000 - blend, 2000);
      plains = 1 - t;
      mountain = t;
    }
  } else {
    mountain = 1;
    if (dist > 3000 - blend) {
      const t = THREE.MathUtils.smoothstep(dist, 3000 - blend, 3000);
      mountain = 1 - t;
      desert = t;
    }
  }

  const biome: ScenicBiome =
    mountain >= desert && mountain >= plains
      ? 'Mountain Pass'
      : plains >= desert
        ? 'Plains'
        : 'Desert';

  return { desert, plains, mountain, biome };
}

function roadElevationY(z: number): number {
  const bw = computeBiomeWeights(z);
  const plainsRoll = Math.sin(z * 0.008) * 3.8 + Math.cos(z * 0.0038) * 2.2;
  const mountainClimb = 18.0 + Math.sin(z * 0.0045) * 6.5;
  return bw.plains * (3.2 + plainsRoll) + bw.mountain * mountainClimb;
}

/**
 * Shared exact terrain height function so trees, rocks, cacti, and bushes sit flush with zero floating.
 */
function sampleTerrainOffsetY(
  wx: number,
  wz: number,
  clearLat: number,
  halfW: number,
  sideDist: number,
  desertWeight: number,
  plainsWeight: number,
  mountainWeight: number,
): { yOff: number; duneCrest: number; hillCrest: number } {
  const outFactor = Math.max(0, (Math.abs(clearLat) - (halfW + 1.4)) / 36);
  const ramp = Math.min(1.0, outFactor * 1.4);

  // Organic multi-octave rolling sand dunes with windward ridge shading
  const dWaveA = Math.sin(wz * 0.028 + wx * 0.021 + Math.sin(wx * 0.015) * 1.4);
  const dWaveB = Math.cos(wx * 0.044 - wz * 0.018);
  const dRipple = Math.sin(wz * 0.09 + wx * 0.06) * 0.45;
  const duneH = (dWaveA * 5.6 + dWaveB * 2.8 + dRipple + 1.8) * Math.min(2.1, outFactor * 1.05) * ramp;

  // Smooth emerald rolling plains & distant meadow ridges
  const hWaveA = Math.sin(wz * 0.017 + wx * 0.013);
  const hWaveB = Math.cos(wx * 0.029 - wz * 0.016);
  const hMicro = Math.sin(wz * 0.06 - wx * 0.045) * 0.85;
  const hillH = (hWaveA * 8.2 + hWaveB * 4.8 + hMicro + 3.2) * Math.min(2.2, outFactor * 1.05) * ramp;

  // Dramatic canyon cliffs flanking Mountain Pass
  const cliffH =
    Math.pow(Math.max(0, outFactor), 1.4) * 28.0 +
    (Math.sin(wz * 0.068 + sideDist * 3.1) * 5.2 + Math.cos(wx * 0.078) * 3.4) * outFactor;

  return {
    yOff: desertWeight * duneH + plainsWeight * hillH + mountainWeight * cliffH,
    duneCrest: THREE.MathUtils.clamp((dWaveA * 0.6 + dWaveB * 0.4) * 0.5 + 0.5, 0, 1),
    hillCrest: THREE.MathUtils.clamp((hWaveA * 0.6 + hWaveB * 0.4) * 0.5 + 0.5, 0, 1),
  };
}

/**
 * Generates seamless scrolling animated waterfall CanvasTexture with layered foaming streaks.
 */
function createWaterfallTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(130, 200, 240, 0.14)');
  grad.addColorStop(0.18, 'rgba(180, 232, 255, 0.7)');
  grad.addColorStop(0.5, 'rgba(232, 248, 255, 0.9)');
  grad.addColorStop(0.82, 'rgba(175, 226, 252, 0.7)');
  grad.addColorStop(1, 'rgba(130, 200, 240, 0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 64; i++) {
    const x = hash2(i, 13) * w;
    const y = hash2(i, 29) * h;
    const sw = 3 + hash2(i, 41) * 14;
    const sh = 50 + hash2(i, 53) * 130;
    const alpha = 0.24 + hash2(i, 71) * 0.52;
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
    ctx.fillRect(x, y, sw, sh);
    if (y + sh > h) ctx.fillRect(x, y - h, sw, sh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1, 2.2);
  tex.needsUpdate = true;
  return tex;
}

function appendGeometry(
  source: THREE.BufferGeometry,
  positions: number[],
  normals: number[],
) {
  const non = source.index ? source.toNonIndexed() : source;
  non.computeVertexNormals();
  const p = non.getAttribute('position');
  const n = non.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    positions.push(p.getX(i), p.getY(i), p.getZ(i));
    normals.push(n.getX(i), n.getY(i), n.getZ(i));
  }
  if (non !== source) non.dispose();
  source.dispose();
}

/**
 * Multi-layered smooth conifer pine crown (5 dense ruffled tiers).
 */
function buildMultiLayerPineCrownGeo(): THREE.BufferGeometry {
  const tiers = [
    { r: 2.55, h: 2.8, y: 2.9 },
    { r: 2.12, h: 2.6, y: 4.5 },
    { r: 1.65, h: 2.4, y: 6.0 },
    { r: 1.18, h: 2.2, y: 7.4 },
    { r: 0.72, h: 1.9, y: 8.6 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const t of tiers) {
    const cone = new THREE.ConeGeometry(t.r, t.h, 11, 2);
    const posAttr = cone.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      if (y < -t.h * 0.2) {
        const ang = Math.atan2(posAttr.getZ(i), posAttr.getX(i));
        const scallop = 0.88 + Math.sin(ang * 5) * 0.14;
        posAttr.setX(i, posAttr.getX(i) * scallop);
        posAttr.setZ(i, posAttr.getZ(i) * scallop);
      }
    }
    cone.rotateY(t.y * 0.7);
    cone.translate(0, t.y, 0);
    appendGeometry(cone, positions, normals);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Organic multi-lobe deciduous tree canopy (smooth spheres, zero faceted blocks).
 */
function buildDeciduousCrownGeo(): THREE.BufferGeometry {
  const lobes = [
    { x: 0, y: 4.6, z: 0, r: 1.95 },
    { x: 1.15, y: 4.05, z: 0.65, r: 1.42 },
    { x: -1.1, y: 4.15, z: -0.5, r: 1.48 },
    { x: 0.25, y: 5.55, z: -0.45, r: 1.32 },
    { x: -0.45, y: 4.85, z: 1.05, r: 1.25 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const l of lobes) {
    const s = new THREE.SphereGeometry(l.r, 11, 8);
    s.scale(1.08, 0.82, 1.04);
    s.translate(l.x, l.y, l.z);
    appendGeometry(s, positions, normals);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Dense multi-cluster roadside shrub/bush mesh.
 */
function buildBushClusterGeo(): THREE.BufferGeometry {
  const lobes = [
    { x: 0, y: 0.55, z: 0, r: 0.72 },
    { x: 0.58, y: 0.42, z: 0.35, r: 0.56 },
    { x: -0.52, y: 0.44, z: -0.25, r: 0.58 },
    { x: 0.12, y: 0.4, z: -0.52, r: 0.52 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const l of lobes) {
    const s = new THREE.SphereGeometry(l.r, 9, 7);
    s.scale(1.15, 0.78, 1.08);
    s.translate(l.x, l.y, l.z);
    appendGeometry(s, positions, normals);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Sculpted fluted Saguaro Cactus with smooth rounded dome caps and curved elbow arms.
 */
function buildSaguaroCactusGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];

  const fluteCylinder = (geo: THREE.CylinderGeometry, ribAmp = 0.085) => {
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const ang = Math.atan2(z, x);
      const rib = 1 + Math.cos(ang * 9) * ribAmp;
      p.setX(i, x * rib);
      p.setZ(i, z * rib);
    }
    return geo;
  };

  const trunk = fluteCylinder(new THREE.CylinderGeometry(0.28, 0.34, 4.4, 14, 2));
  trunk.translate(0, 2.2, 0);
  appendGeometry(trunk, positions, normals);
  const tCap = new THREE.SphereGeometry(0.285, 12, 8);
  tCap.translate(0, 4.4, 0);
  appendGeometry(tCap, positions, normals);

  // Left bent arm
  const lElbow = new THREE.SphereGeometry(0.22, 10, 8);
  lElbow.translate(-0.96, 2.1, 0);
  appendGeometry(lElbow, positions, normals);
  const lH = new THREE.CylinderGeometry(0.2, 0.22, 0.92, 12);
  lH.rotateZ(Math.PI / 2);
  lH.translate(-0.52, 2.1, 0);
  appendGeometry(lH, positions, normals);
  const lV = fluteCylinder(new THREE.CylinderGeometry(0.185, 0.21, 1.65, 12), 0.075);
  lV.translate(-0.96, 2.92, 0);
  appendGeometry(lV, positions, normals);
  const lCap = new THREE.SphereGeometry(0.188, 10, 8);
  lCap.translate(-0.96, 3.74, 0);
  appendGeometry(lCap, positions, normals);

  // Right bent arm
  const rElbow = new THREE.SphereGeometry(0.205, 10, 8);
  rElbow.translate(0.92, 2.55, 0);
  appendGeometry(rElbow, positions, normals);
  const rH = new THREE.CylinderGeometry(0.19, 0.21, 0.88, 12);
  rH.rotateZ(Math.PI / 2);
  rH.translate(0.48, 2.55, 0);
  appendGeometry(rH, positions, normals);
  const rV = fluteCylinder(new THREE.CylinderGeometry(0.175, 0.2, 1.38, 12), 0.075);
  rV.translate(0.92, 3.24, 0);
  appendGeometry(rV, positions, normals);
  const rCap = new THREE.SphereGeometry(0.178, 10, 8);
  rCap.translate(0.92, 3.93, 0);
  appendGeometry(rCap, positions, normals);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Smooth organic displaced boulder geometry with UV coordinates for rock normal/albedo maps.
 */
function buildBoulderGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.35, 14, 10);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const disp =
      1 +
      Math.sin(x * 2.1 + y * 1.7) * 0.14 +
      Math.cos(z * 2.4 - x * 1.6) * 0.12 +
      Math.sin(y * 3.1 + z * 1.4) * 0.08;
    // Slightly flatten bottom so rocks seat firmly into sand/soil
    const yScale = y < 0 ? 0.58 : 0.82;
    pos.setXYZ(i, x * disp * 1.15, y * disp * yScale + 0.35, z * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Crossed soft-curved grass tuft cluster (3 intersecting arched blades).
 */
function buildGrassTuftGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  for (let b = 0; b < 4; b++) {
    const ang = (b / 4) * Math.PI + b * 0.2;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const hw = 0.52;
    const h = 0.78 + (b % 2) * 0.28;
    const lean = 0.18 * (b % 2 === 0 ? 1 : -1);
    positions.push(
      -c * hw, 0, -s * hw,
      c * hw, 0, s * hw,
      -s * lean, h, c * lean,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Stratified flat-top Desert Mesa / Butte with sloped talus apron and eroded cliff steps.
 * UV-mapped cleanly for sedimentary sandstone normal & albedo textures.
 */
function buildDesertMesaGeo(): THREE.BufferGeometry {
  const segs = 28;
  const rings = 7;
  const geo = new THREE.CylinderGeometry(0.46, 1.0, 1.0, segs, rings, false);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -0.5 .. +0.5
    const z = pos.getZ(i);
    const h = y + 0.5; // 0 .. 1
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);

    // Classic southwestern desert mesa profile: wide talus base -> steep stepped sandstone cliffs -> flat plateau
    let targetScale = 1.0;
    if (r > 0.01) {
      const talus = THREE.MathUtils.lerp(1.42, 0.72, Math.pow(Math.min(h / 0.42, 1), 0.75));
      const cliffStep = h > 0.42 ? 0.68 - Math.sin((h - 0.42) * 18) * 0.045 - (h - 0.42) * 0.14 : talus;
      const canyonCuts =
        1.0 +
        Math.sin(ang * 5 + h * 1.4) * 0.15 +
        Math.cos(ang * 9 - h * 2.2) * 0.08 +
        Math.sin(ang * 13) * 0.04;
      targetScale = cliffStep * canyonCuts;
      pos.setX(i, (x / r) * targetScale);
      pos.setZ(i, (z / r) * targetScale);
    }
    // Slight natural plateau tilt on top
    const topBump = h > 0.96 ? Math.sin(ang * 4) * 0.02 + Math.cos(ang * 7) * 0.012 : 0;
    pos.setY(i, h + topBump);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Towering jagged alpine mountain peak with ridged gullies and broad foothills.
 */
function buildMountainPeakGeo(): THREE.BufferGeometry {
  const segs = 24;
  const rings = 7;
  const geo = new THREE.ConeGeometry(1.0, 1.0, segs, rings, false);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -0.5 .. +0.5
    const z = pos.getZ(i);
    const h = y + 0.5;
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    if (r > 0.001) {
      // Flared eroded skirt near ground tapering into sharp ridged crest
      const skirt = 1.0 + (1 - h) * (1 - h) * 0.36;
      const ridge =
        1.0 +
        Math.abs(Math.sin(ang * 3 + 0.4)) * 0.24 +
        Math.cos(ang * 7 - h * 3.0) * 0.12 +
        Math.sin(ang * 11 + h * 4.5) * 0.06;
      pos.setX(i, x * skirt * ridge);
      pos.setZ(i, z * skirt * ridge);
    }
    const peakShift = h > 0.8 ? (h - 0.8) * 0.22 : 0;
    pos.setY(i, Math.max(0, h + peakShift));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a seamless 360° distant mountain range panorama ring with height-based
 * rock/ridge vertex shading so the desert & highway horizon always feels monumental.
 */
function buildMountainHorizonRing(
  innerRadius: number,
  outerRadius: number,
  segs: number,
  baseHeight: number,
  ampHeight: number,
  seedOffset: number,
  lowColHex: string,
  midColHex: string,
  peakColHex: string,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const cols = 3; // inner foot -> ridge crest -> outer dropoff
  const verts = (segs + 1) * cols;
  const positions = new Float32Array(verts * 3);
  const colors = new Float32Array(verts * 3);
  const indices: number[] = [];

  const lowCol = new THREE.Color(lowColHex);
  const midCol = new THREE.Color(midColHex);
  const peakCol = new THREE.Color(peakColHex);
  const tmp = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = t * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    // Layered natural alpine + desert plateau silhouette
    const p1 = Math.abs(Math.sin(ang * 5 + seedOffset)) * 0.55;
    const p2 = Math.abs(Math.cos(ang * 9 - seedOffset * 1.7)) * 0.34;
    const p3 = Math.sin(ang * 17 + seedOffset * 0.6) * 0.14;
    const mesaFlat = Math.min(0.86, p1 + p2 + p3 + 0.18);
    const hFrac = THREE.MathUtils.clamp(mesaFlat, 0.12, 1.0);
    const ridgeH = baseHeight + hFrac * ampHeight;
    const midR = innerRadius + (outerRadius - innerRadius) * (0.42 + Math.sin(ang * 7 + seedOffset) * 0.08);

    // Row 0: inner foot sinking below terrain
    const i0 = i * cols;
    positions[i0 * 3] = ca * innerRadius;
    positions[i0 * 3 + 1] = -26;
    positions[i0 * 3 + 2] = sa * innerRadius;
    colors[i0 * 3] = lowCol.r;
    colors[i0 * 3 + 1] = lowCol.g;
    colors[i0 * 3 + 2] = lowCol.b;

    // Row 1: towering jagged ridge crest
    const i1 = i0 + 1;
    positions[i1 * 3] = ca * midR;
    positions[i1 * 3 + 1] = ridgeH;
    positions[i1 * 3 + 2] = sa * midR;
    tmp.copy(midCol).lerp(peakCol, THREE.MathUtils.smoothstep(hFrac, 0.48, 0.92));
    colors[i1 * 3] = tmp.r;
    colors[i1 * 3 + 1] = tmp.g;
    colors[i1 * 3 + 2] = tmp.b;

    // Row 2: outer backslope
    const i2 = i0 + 2;
    positions[i2 * 3] = ca * outerRadius;
    positions[i2 * 3 + 1] = -28;
    positions[i2 * 3 + 2] = sa * outerRadius;
    colors[i2 * 3] = lowCol.r;
    colors[i2 * 3 + 1] = lowCol.g;
    colors[i2 * 3 + 2] = lowCol.b;

    if (i < segs) {
      const a = i * cols;
      const b = (i + 1) * cols;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createScenicHighway(renderer: THREE.WebGLRenderer): ScenicHighwaySystem {
  const group = new THREE.Group();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const asphaltTex = createAsphaltTextures(maxAniso);
  asphaltTex.map.repeat.set(1, 2.5);
  asphaltTex.normalMap.repeat.set(1, 2.5);
  asphaltTex.roughnessMap.repeat.set(1, 2.5);

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.18,
    envMapIntensity: 1.38,
  });

  // Seamless organic wind-rippled terrain PBR textures paired with rich biome vertex colors!
  const terrainTex = createTerrainDetailTextures(maxAniso);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex.map,
    normalMap: terrainTex.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: terrainTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.55,
  });

  // Corrugated steel highway guardrails
  const guardTex = createGuardrailTextures(maxAniso);
  guardTex.map.repeat.set(12, 1);
  guardTex.normalMap.repeat.set(12, 1);
  guardTex.roughnessMap.repeat.set(12, 1);
  const guardMat = new THREE.MeshStandardMaterial({
    map: guardTex.map,
    normalMap: guardTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: guardTex.roughnessMap,
    color: '#9aa6b5',
    metalness: 0.62,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });

  // Textured sandstone/granite boulders
  const rockTex = createRockTextures(maxAniso);
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: rockTex.roughnessMap,
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0.06,
  });

  const waterfallTex = createWaterfallTexture();
  const waterfallMat = new THREE.MeshBasicMaterial({
    map: waterfallTex,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const wetCliffMat = new THREE.MeshStandardMaterial({
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    color: '#253145',
    roughness: 0.28,
    metalness: 0.26,
  });

  const glowTex = createGlowSpriteTexture();

  // Shared GPU-instanced prop geometries & materials (high visual detail, minimal draw calls!)
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.4, 3.5, 9);
  trunkGeo.translate(0, 1.75, 0);
  const pineCrownGeo = buildMultiLayerPineCrownGeo();
  const decidCrownGeo = buildDeciduousCrownGeo();
  const bushGeo = buildBushClusterGeo();
  const cactusGeo = buildSaguaroCactusGeo();
  const rockGeo = buildBoulderGeo();
  const mesaGeo = buildDesertMesaGeo();
  const peakGeo = buildMountainPeakGeo();
  const grassGeo = buildGrassTuftGeo();
  const postGeo = new THREE.BoxGeometry(0.14, 1.12, 0.1);

  const barkMat = new THREE.MeshStandardMaterial({ color: '#4d3726', roughness: 0.92 });
  const pineMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84 });
  const decidMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
  const bushMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  const cactusMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
  const mesaMat = new THREE.MeshStandardMaterial({
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: rockTex.roughnessMap,
    color: '#ffffff',
    roughness: 0.9,
    metalness: 0.04,
  });
  const peakMat = new THREE.MeshStandardMaterial({
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: rockTex.roughnessMap,
    color: '#ffffff',
    roughness: 0.92,
    metalness: 0.05,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const postMat = new THREE.MeshBasicMaterial({ color: '#f5b02b' });

  // Dual-layer 360° distant mountain range panorama (tracks player XZ smoothly so mountains frame the desert!)
  const horizonGroup = new THREE.Group();
  const innerRangeGeo = buildMountainHorizonRing(310, 480, 96, 42, 74, 0.7, '#342420', '#69473a', '#9e7054');
  const outerRangeGeo = buildMountainHorizonRing(490, 740, 112, 82, 138, 2.9, '#1b1d2b', '#333b52', '#707f99');
  const innerRangeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const outerRangeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const innerRangeMesh = new THREE.Mesh(innerRangeGeo, innerRangeMat);
  const outerRangeMesh = new THREE.Mesh(outerRangeGeo, outerRangeMat);
  horizonGroup.add(innerRangeMesh, outerRangeMesh);
  group.add(horizonGroup);

  // Interstate overhead highway gantry sign textures & steel truss parts
  const gantrySignTextures = [
    createHighwaySignTexture('66', 'CANYON PASS', '12 KM', maxAniso),
    createHighwaySignTexture('15', 'MOJAVE RIDGE', '4 KM', maxAniso),
    createHighwaySignTexture('395', 'SIERRA SUMMIT', '2400 M', maxAniso),
    createHighwaySignTexture('95', 'DESERT LOOP', '8 KM', maxAniso),
  ];
  const gantrySignMats = gantrySignTextures.map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.42,
        roughness: 0.46,
        metalness: 0.18,
      }),
  );
  const gantrySteelMat = new THREE.MeshStandardMaterial({
    color: '#5a6675',
    metalness: 0.72,
    roughness: 0.42,
  });
  const gantryPillarGeo = new THREE.CylinderGeometry(0.24, 0.3, 8.6, 8);
  const gantryBeamGeo = new THREE.BoxGeometry(20.6, 0.48, 0.44);
  const gantryPanelGeo = new THREE.BoxGeometry(11.8, 2.95, 0.24);
  const gantryBulbGeo = new THREE.BoxGeometry(0.85, 0.14, 0.28);
  const gantryBulbMat = new THREE.MeshBasicMaterial({ color: '#ffe2a8' });

  const sampleAtZ = (z: number): ScenicHighwaySample => {
    const cx = roadCenterX(z);
    const y = roadElevationY(z);
    const dxDz = roadCenterDXDZ(z);
    const eps = 0.5;
    const dyDz = (roadElevationY(z + eps) - roadElevationY(z - eps)) / (2 * eps);
    const fl = Math.hypot(dxDz, 1) || 1;
    const forwardX = -dxDz / fl;
    const forwardZ = -1 / fl;
    const rightX = 1 / fl;
    const rightZ = -dxDz / fl;
    const bw = computeBiomeWeights(z);
    return {
      centerX: cx,
      y,
      dxDz,
      dyDz,
      forwardX,
      forwardZ,
      rightX,
      rightZ,
      biome: bw.biome,
      desertWeight: bw.desert,
      plainsWeight: bw.plains,
      mountainWeight: bw.mountain,
    };
  };

  // Upgraded smooth terrain mesh resolution (seamless organic dunes & rolling hills sweeping to the horizon peaks)
  const roadSegs = 16;
  const terrCols = 26;
  const terrainHalfSpan = 168;

  const desertTroughCol = new THREE.Color('#7f5637');
  const desertCrestCol = new THREE.Color('#d29e62');
  const plainsTroughCol = new THREE.Color('#234224');
  const plainsCrestCol = new THREE.Color('#4b753a');
  const shoulderCol = new THREE.Color('#635042');
  const rockCol = new THREE.Color('#343f52');
  const cliffWetCol = new THREE.Color('#232e42');
  const desertRockTint = new THREE.Color('#966647');
  const mesaTintA = new THREE.Color('#9c593c');
  const mesaTintB = new THREE.Color('#7a4533');
  const peakTintA = new THREE.Color('#4c596d');
  const peakTintB = new THREE.Color('#697382');
  const mtnRockTint = new THREE.Color('#4e5b6e');
  const cactusTintA = new THREE.Color('#3b693c');
  const cactusTintB = new THREE.Color('#4d7b46');
  const pineTintA = new THREE.Color('#1a3d2e');
  const pineTintB = new THREE.Color('#25503b');
  const decidTintA = new THREE.Color('#2f5d32');
  const decidTintB = new THREE.Color('#48773c');
  const bushTintA = new THREE.Color('#365a2e');
  const bushTintB = new THREE.Color('#5a5436');
  const grassTintA = new THREE.Color('#4b7a3c');
  const grassTintB = new THREE.Color('#6a8244');

  const tmpCol = new THREE.Color();
  const tmpD = new THREE.Color();
  const tmpP = new THREE.Color();
  const dummy = new THREE.Object3D();

  const populateChunk = (chunk: ScenicChunk, idx: number) => {
    chunk.chunkIndex = idx;
    const zStart = idx * CHUNK_LEN;
    const zEnd = zStart - CHUNK_LEN;

    // 1. Update Curved Wet Asphalt Road Ribbon (exact at sp.y so ALL tires & contact shadows align!)
    const rPos = chunk.roadMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const halfW = SCENIC_HALF_DRIVE_WIDTH + 1.15;
    for (let s = 0; s <= roadSegs; s++) {
      const t = s / roadSegs;
      const z = THREE.MathUtils.lerp(zStart, zEnd, t);
      const sp = sampleAtZ(z);
      rPos.setXYZ(s * 2, sp.centerX - sp.rightX * halfW, sp.y, z - sp.rightZ * halfW);
      rPos.setXYZ(s * 2 + 1, sp.centerX + sp.rightX * halfW, sp.y, z + sp.rightZ * halfW);
    }
    rPos.needsUpdate = true;
    chunk.roadMesh.geometry.computeVertexNormals();
    chunk.roadMesh.geometry.computeBoundingSphere();

    // 2. Update Corrugated Steel Guardrails & Smooth Roadside Curbs
    const gPos = chunk.guardMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const cPos = chunk.curbMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let gv = 0;
    let cv = 0;
    for (const side of [-1, 1]) {
      for (let s = 0; s <= roadSegs; s++) {
        const t = s / roadSegs;
        const z = THREE.MathUtils.lerp(zStart, zEnd, t);
        const sp = sampleAtZ(z);
        const ox = sp.centerX + sp.rightX * side * (SCENIC_HALF_DRIVE_WIDTH + 0.85);
        const oz = z + sp.rightZ * side * (SCENIC_HALF_DRIVE_WIDTH + 0.85);
        gPos.setXYZ(gv++, ox, sp.y + 0.24, oz);
        gPos.setXYZ(gv++, ox, sp.y + 0.78, oz);

        const cx = sp.centerX + sp.rightX * side * (SCENIC_HALF_DRIVE_WIDTH + 0.66);
        const cz = z + sp.rightZ * side * (SCENIC_HALF_DRIVE_WIDTH + 0.66);
        cPos.setXYZ(cv++, cx, sp.y - 0.04, cz);
        cPos.setXYZ(cv++, cx, sp.y + 0.22, cz);
      }
    }
    gPos.needsUpdate = true;
    chunk.guardMesh.geometry.computeVertexNormals();
    chunk.guardMesh.geometry.computeBoundingSphere();
    cPos.needsUpdate = true;
    chunk.curbMesh.geometry.computeVertexNormals();
    chunk.curbMesh.geometry.computeBoundingSphere();

    // 3. Update Biome-Blended Textured Terrain Skirt (with world-locked UVs!)
    const tPos = chunk.terrainMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tCol = chunk.terrainMesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    const tUv = chunk.terrainMesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    let tv = 0;
    for (let s = 0; s <= roadSegs; s++) {
      const t = s / roadSegs;
      const z = THREE.MathUtils.lerp(zStart, zEnd, t);
      const sp = sampleAtZ(z);
      for (let c = 0; c <= terrCols; c++) {
        const u = (c / terrCols) * 2 - 1;
        const sideDist = Math.abs(u);
        const lat = u * terrainHalfSpan;
        const clearLat =
          Math.abs(lat) < halfW + 0.15 ? Math.sign(u || 1) * (halfW + 0.15) : lat;
        const wx = sp.centerX + sp.rightX * clearLat;
        const wz = z + sp.rightZ * clearLat;

        const { yOff, duneCrest, hillCrest } = sampleTerrainOffsetY(
          wx,
          wz,
          clearLat,
          halfW,
          sideDist,
          sp.desertWeight,
          sp.plainsWeight,
          sp.mountainWeight,
        );

        const edgeDip = Math.abs(clearLat) < halfW + 1.0 ? -0.34 : 0;
        tPos.setXYZ(tv, wx, sp.y + yOff + edgeDip, wz);
        // World-space UV scaling so seamless sand/grass normal maps stay crisp & swim-free!
        tUv.setXY(tv, wx / 24, wz / 24);

        tmpD.copy(desertTroughCol).lerp(desertCrestCol, duneCrest);
        tmpP.copy(plainsTroughCol).lerp(plainsCrestCol, hillCrest);
        const mCol = yOff > 12 ? cliffWetCol : rockCol;

        tmpCol.setRGB(
          tmpD.r * sp.desertWeight + tmpP.r * sp.plainsWeight + mCol.r * sp.mountainWeight,
          tmpD.g * sp.desertWeight + tmpP.g * sp.plainsWeight + mCol.g * sp.mountainWeight,
          tmpD.b * sp.desertWeight + tmpP.b * sp.plainsWeight + mCol.b * sp.mountainWeight,
        );

        // Textured gravel shoulder blend directly beside the highway asphalt
        const shoulderBlend = THREE.MathUtils.clamp((Math.abs(clearLat) - (halfW + 0.6)) / 5.2, 0, 1);
        tmpCol.lerp(shoulderCol, (1 - shoulderBlend) * 0.72);

        tCol.setXYZ(tv, tmpCol.r, tmpCol.g, tmpCol.b);
        tv++;
      }
    }
    tPos.needsUpdate = true;
    tCol.needsUpdate = true;
    tUv.needsUpdate = true;
    chunk.terrainMesh.geometry.computeVertexNormals();
    chunk.terrainMesh.geometry.computeBoundingSphere();

    // 4. Populate GPU-Instanced Foliage, Bushes, Cacti, Textured Rocks, Grass & Reflector Posts
    let pCnt = 0;
    let dCnt = 0;
    let bCnt = 0;
    let cCnt = 0;
    let rCnt = 0;
    let gCnt = 0;
    let postCnt = 0;

    for (let k = 0; k < 34; k++) {
      const z = zStart - hash2(idx, k * 7 + 1) * CHUNK_LEN;
      const sp = sampleAtZ(z);
      const side = hash2(idx, k * 7 + 2) < 0.5 ? -1 : 1;
      const distOut = halfW + 4.8 + hash2(idx, k * 7 + 3) * 44;
      const px = sp.centerX + sp.rightX * side * distOut;
      const pz = z + sp.rightZ * side * distOut;
      const { yOff } = sampleTerrainOffsetY(
        px,
        pz,
        side * distOut,
        halfW,
        distOut / terrainHalfSpan,
        sp.desertWeight,
        sp.plainsWeight,
        sp.mountainWeight,
      );
      const approxY = sp.y + yOff;
      const sc = 0.76 + hash2(idx, k * 7 + 4) * 0.68;
      const tintT = hash2(idx, k * 7 + 9);

      dummy.position.set(px, approxY - 0.32, pz);
      dummy.rotation.set(0, hash2(idx, k * 7 + 5) * Math.PI * 2, 0);

      if (sp.desertWeight > 0.5) {
        if (k % 3 === 0 && cCnt < 12) {
          dummy.scale.set(sc, sc * (0.85 + hash2(idx, k * 3) * 0.48), sc);
          dummy.updateMatrix();
          chunk.cactusInst.setMatrixAt(cCnt, dummy.matrix);
          tmpCol.copy(cactusTintA).lerp(cactusTintB, tintT);
          chunk.cactusInst.setColorAt(cCnt, tmpCol);
          cCnt++;
        } else if (k % 3 === 1 && rCnt < 16) {
          dummy.scale.set(sc * 1.45, sc * 0.85, sc * 1.3);
          dummy.updateMatrix();
          chunk.rockInst.setMatrixAt(rCnt, dummy.matrix);
          tmpCol.copy(desertRockTint).multiplyScalar(0.84 + tintT * 0.32);
          chunk.rockInst.setColorAt(rCnt, tmpCol);
          rCnt++;
        } else if (bCnt < 16) {
          dummy.scale.setScalar(sc * 0.92);
          dummy.updateMatrix();
          chunk.bushInst.setMatrixAt(bCnt, dummy.matrix);
          tmpCol.copy(bushTintB).multiplyScalar(0.85 + tintT * 0.3);
          chunk.bushInst.setColorAt(bCnt, tmpCol);
          bCnt++;
        }
      } else if (sp.plainsWeight > 0.45) {
        if (k % 3 === 0 && dCnt < 14) {
          dummy.scale.setScalar(sc * 1.08);
          dummy.updateMatrix();
          chunk.decidTrunkInst.setMatrixAt(dCnt, dummy.matrix);
          chunk.decidCrownInst.setMatrixAt(dCnt, dummy.matrix);
          tmpCol.copy(decidTintA).lerp(decidTintB, tintT);
          chunk.decidCrownInst.setColorAt(dCnt, tmpCol);
          dCnt++;
        } else if (k % 3 === 1 && pCnt < 14) {
          dummy.scale.setScalar(sc * 0.98);
          dummy.updateMatrix();
          chunk.pineTrunkInst.setMatrixAt(pCnt, dummy.matrix);
          chunk.pineCrownInst.setMatrixAt(pCnt, dummy.matrix);
          tmpCol.copy(pineTintA).lerp(pineTintB, tintT);
          chunk.pineCrownInst.setColorAt(pCnt, tmpCol);
          pCnt++;
        } else if (bCnt < 16) {
          dummy.scale.setScalar(sc * 1.15);
          dummy.updateMatrix();
          chunk.bushInst.setMatrixAt(bCnt, dummy.matrix);
          tmpCol.copy(bushTintA).lerp(decidTintB, tintT * 0.45);
          chunk.bushInst.setColorAt(bCnt, tmpCol);
          bCnt++;
        }
      } else {
        if (k % 3 !== 0 && pCnt < 14) {
          dummy.scale.setScalar(sc * 1.12);
          dummy.updateMatrix();
          chunk.pineTrunkInst.setMatrixAt(pCnt, dummy.matrix);
          chunk.pineCrownInst.setMatrixAt(pCnt, dummy.matrix);
          tmpCol.copy(pineTintA).lerp(pineTintB, tintT * 0.7);
          chunk.pineCrownInst.setColorAt(pCnt, tmpCol);
          pCnt++;
        } else if (rCnt < 16) {
          dummy.scale.set(sc * 2.0, sc * 1.3, sc * 1.7);
          dummy.updateMatrix();
          chunk.rockInst.setMatrixAt(rCnt, dummy.matrix);
          tmpCol.copy(mtnRockTint).multiplyScalar(0.82 + tintT * 0.34);
          chunk.rockInst.setColorAt(rCnt, tmpCol);
          rCnt++;
        }
      }
    }

    // Lush roadside grass tufts clustered along Plains & Mountain shoulders
    const midSample = sampleAtZ((zStart + zEnd) * 0.5);
    if (midSample.plainsWeight > 0.2 || midSample.mountainWeight > 0.25) {
      for (let g = 0; g < 44 && gCnt < 44; g++) {
        const z = zStart - hash2(idx, g * 11 + 31) * CHUNK_LEN;
        const sp = sampleAtZ(z);
        const side = g % 2 === 0 ? -1 : 1;
        const off = halfW + 1.6 + hash2(idx, g * 11 + 32) * 16;
        const gx = sp.centerX + sp.rightX * side * off;
        const gz = z + sp.rightZ * side * off;
        const { yOff } = sampleTerrainOffsetY(
          gx,
          gz,
          side * off,
          halfW,
          off / terrainHalfSpan,
          sp.desertWeight,
          sp.plainsWeight,
          sp.mountainWeight,
        );
        dummy.position.set(gx, sp.y + yOff - 0.08, gz);
        dummy.rotation.set(0, hash2(idx, g * 11 + 33) * Math.PI * 2, 0);
        dummy.scale.setScalar(0.75 + hash2(idx, g * 11 + 34) * 0.65);
        dummy.updateMatrix();
        chunk.grassInst.setMatrixAt(gCnt, dummy.matrix);
        tmpCol.copy(grassTintA).lerp(grassTintB, hash2(idx, g * 11 + 37));
        chunk.grassInst.setColorAt(gCnt, tmpCol);
        gCnt++;
      }
    }

    // Roadside glowing amber reflector posts along sweeping curves
    for (let s = 0; s < 4; s++) {
      const z = zStart - s * (CHUNK_LEN / 4) - 8;
      const sp = sampleAtZ(z);
      for (const side of [-1, 1]) {
        dummy.position.set(
          sp.centerX + sp.rightX * side * (SCENIC_HALF_DRIVE_WIDTH + 1.0),
          sp.y + 0.56,
          z + sp.rightZ * side * (SCENIC_HALF_DRIVE_WIDTH + 1.0),
        );
        dummy.rotation.set(0, Math.atan2(-sp.forwardX, -sp.forwardZ), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.postInst.setMatrixAt(postCnt++, dummy.matrix);
      }
    }

    // Warm glowing highway streetlamps lining both sides (GPU-instanced with soft tarmac light pools!)
    let lampCnt = 0;
    for (let s = 0; s < 2; s++) {
      const z = zStart - s * 32 - 16;
      const sp = sampleAtZ(z);
      const yaw = Math.atan2(-sp.forwardX, -sp.forwardZ);
      for (const side of [-1, 1]) {
        const poleX = sp.centerX + sp.rightX * side * (SCENIC_HALF_DRIVE_WIDTH + 1.35);
        const poleZ = z + sp.rightZ * side * (SCENIC_HALF_DRIVE_WIDTH + 1.35);
        dummy.position.set(poleX, sp.y, poleZ);
        dummy.rotation.set(0, yaw + (side === 1 ? 0 : Math.PI), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.lampPoleInst.setMatrixAt(lampCnt, dummy.matrix);

        const bulbX = sp.centerX + sp.rightX * side * (SCENIC_HALF_DRIVE_WIDTH - 0.85);
        const bulbZ = z + sp.rightZ * side * (SCENIC_HALF_DRIVE_WIDTH - 0.85);
        dummy.position.set(bulbX, sp.y + 7.15, bulbZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.lampBulbInst.setMatrixAt(lampCnt, dummy.matrix);

        // Soft warm emissive pool hugging the wet asphalt surface beneath each lamp
        const poolX = sp.centerX + sp.rightX * side * (SCENIC_HALF_DRIVE_WIDTH - 2.6);
        const poolZ = z + sp.rightZ * side * (SCENIC_HALF_DRIVE_WIDTH - 2.6);
        dummy.position.set(poolX, sp.y + 0.018, poolZ);
        dummy.rotation.set(-Math.PI / 2, 0, Math.atan(-sp.dyDz));
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chunk.lampPoolInst.setMatrixAt(lampCnt, dummy.matrix);
        lampCnt++;
      }
    }

    // Dramatic Desert Mesas / Buttes & towering Craggy Mountain Peaks flanking both sides!
    let mCnt = 0;
    let pkCnt = 0;
    for (let f = 0; f < 4; f++) {
      const fz = zStart - (f + 0.5) * (CHUNK_LEN / 4);
      const sp = sampleAtZ(fz);
      const side = f % 2 === 0 ? -1 : 1;
      const distOut = 58 + hash2(idx, f * 17 + 5) * 64;
      const fx = sp.centerX + sp.rightX * side * distOut;
      const pz = fz + sp.rightZ * side * distOut;
      const { yOff } = sampleTerrainOffsetY(
        fx,
        pz,
        side * distOut,
        halfW,
        distOut / terrainHalfSpan,
        sp.desertWeight,
        sp.plainsWeight,
        sp.mountainWeight,
      );
      const rScale = 16 + hash2(idx, f * 17 + 7) * 18;
      const hScale = 22 + hash2(idx, f * 17 + 8) * 34;
      const tintT = hash2(idx, f * 17 + 9);
      dummy.position.set(fx, sp.y + yOff - 5.5, pz);
      dummy.rotation.set(0, hash2(idx, f * 17 + 11) * Math.PI * 2, 0);

      if (sp.desertWeight > 0.35 && f % 2 === 0 && mCnt < 4) {
        dummy.scale.set(rScale * 1.18, hScale * 0.85, rScale * 0.92);
        dummy.updateMatrix();
        chunk.mesaInst.setMatrixAt(mCnt, dummy.matrix);
        tmpCol.copy(mesaTintA).lerp(mesaTintB, tintT);
        chunk.mesaInst.setColorAt(mCnt, tmpCol);
        mCnt++;
      } else if ((sp.desertWeight > 0.25 || sp.mountainWeight > 0.25) && pkCnt < 4) {
        dummy.scale.set(rScale * 1.55, hScale * 1.45, rScale * 1.35);
        dummy.updateMatrix();
        chunk.peakInst.setMatrixAt(pkCnt, dummy.matrix);
        tmpCol
          .copy(sp.desertWeight > 0.5 ? mesaTintB : peakTintA)
          .lerp(sp.desertWeight > 0.5 ? desertRockTint : peakTintB, tintT);
        chunk.peakInst.setColorAt(pkCnt, tmpCol);
        pkCnt++;
      }
    }

    // Highway Overhead Gantry Signs every 4 chunks
    const wantGantry = Math.abs(idx) % 4 === 2;
    chunk.gantryGroup.visible = wantGantry;
    if (wantGantry) {
      const gz = (zStart + zEnd) * 0.5;
      const sp = sampleAtZ(gz);
      chunk.gantryGroup.position.set(sp.centerX, sp.y, gz);
      chunk.gantryGroup.rotation.y = Math.atan2(-sp.forwardX, -sp.forwardZ);
      const signIdx = ((Math.abs(Math.floor(idx / 4)) % gantrySignMats.length) + gantrySignMats.length) % gantrySignMats.length;
      chunk.gantrySignMesh.material = gantrySignMats[signIdx];
    }

    chunk.pineTrunkInst.count = pCnt;
    chunk.pineCrownInst.count = pCnt;
    chunk.decidTrunkInst.count = dCnt;
    chunk.decidCrownInst.count = dCnt;
    chunk.bushInst.count = bCnt;
    chunk.cactusInst.count = cCnt;
    chunk.rockInst.count = rCnt;
    chunk.mesaInst.count = mCnt;
    chunk.peakInst.count = pkCnt;
    chunk.grassInst.count = gCnt;
    chunk.postInst.count = postCnt;
    chunk.lampPoleInst.count = lampCnt;
    chunk.lampBulbInst.count = lampCnt;
    chunk.lampPoolInst.count = lampCnt;

    for (const inst of [
      chunk.pineTrunkInst,
      chunk.pineCrownInst,
      chunk.decidTrunkInst,
      chunk.decidCrownInst,
      chunk.bushInst,
      chunk.cactusInst,
      chunk.rockInst,
      chunk.mesaInst,
      chunk.peakInst,
      chunk.grassInst,
      chunk.postInst,
      chunk.lampPoleInst,
      chunk.lampBulbInst,
      chunk.lampPoolInst,
    ]) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    }

    // 5. Mountain Pass Animated Waterfalls cascading down flanking wet rock cliffs
    const wantWaterfall = midSample.mountainWeight > 0.55 && Math.abs(idx) % 2 === 1;
    chunk.waterfalls.forEach((wf, wi) => {
      if (!wantWaterfall || wi > 0) {
        wf.group.visible = false;
        return;
      }
      const side = idx % 4 === 0 ? -1 : 1;
      const wfZ = (zStart + zEnd) * 0.5;
      const sp = sampleAtZ(wfZ);
      const distOut = SCENIC_HALF_DRIVE_WIDTH + 10.5;
      wf.position.set(
        sp.centerX + sp.rightX * side * distOut,
        sp.y - 0.8,
        wfZ + sp.rightZ * side * distOut,
      );
      wf.group.position.copy(wf.position);
      wf.group.rotation.y = Math.atan2(-sp.rightX * side, -sp.rightZ * side);
      wf.group.visible = true;
    });
  };

  // Prebuild reusable chunk pool (13 active chunks covering 832m continuously)
  const totalChunks = ACTIVE_BACK + ACTIVE_AHEAD + 1;
  const chunks: ScenicChunk[] = [];
  const cliffBackGeo = new THREE.BoxGeometry(11.5, 28, 3.2);
  const wfSheetGeo = new THREE.PlaneGeometry(7.2, 27);
  const poolGeo = new THREE.CircleGeometry(6.5, 16);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshStandardMaterial({
    color: '#1b3f54',
    roughness: 0.08,
    metalness: 0.35,
  });

  // Shared GPU-instanced warm highway streetlamp assets + concrete curb material
  const curbMat = new THREE.MeshStandardMaterial({
    color: '#525b68',
    roughness: 0.72,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const lampPoleParts: THREE.BufferGeometry[] = [];
  const lMast = new THREE.CylinderGeometry(0.08, 0.13, 7.2, 6);
  lMast.translate(0, 3.6, 0);
  lampPoleParts.push(lMast);
  const lArm = new THREE.BoxGeometry(2.3, 0.085, 0.085);
  lArm.translate(-1.12, 7.15, 0);
  lampPoleParts.push(lArm);
  const lpPos: number[] = [];
  const lpNorm: number[] = [];
  for (const part of lampPoleParts) appendGeometry(part, lpPos, lpNorm);
  const lampPoleGeo = new THREE.BufferGeometry();
  lampPoleGeo.setAttribute('position', new THREE.Float32BufferAttribute(lpPos, 3));
  lampPoleGeo.setAttribute('normal', new THREE.Float32BufferAttribute(lpNorm, 3));
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#27303f', metalness: 0.72, roughness: 0.42 });

  const lampBulbGeo = new THREE.BoxGeometry(0.56, 0.12, 0.24);
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#ffd89a' });

  const lampPoolGeo = new THREE.PlaneGeometry(11.5, 11.5);
  const lampPoolMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: '#ffc97a',
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const makeEmptyChunk = (idx: number): ScenicChunk => {
    const cg = new THREE.Group();

    const rVerts = (roadSegs + 1) * 2;
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rVerts * 3), 3));
    const rUvs = new Float32Array(rVerts * 2);
    const rIdx: number[] = [];
    for (let s = 0; s <= roadSegs; s++) {
      rUvs[s * 4] = 0;
      rUvs[s * 4 + 1] = s / roadSegs;
      rUvs[s * 4 + 2] = 1;
      rUvs[s * 4 + 3] = s / roadSegs;
      if (s < roadSegs) {
        const a = s * 2;
        rIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    rGeo.setAttribute('uv', new THREE.BufferAttribute(rUvs, 2));
    rGeo.setIndex(rIdx);
    const roadMesh = new THREE.Mesh(rGeo, roadMat);
    roadMesh.receiveShadow = true;

    const gVerts = (roadSegs + 1) * 4;
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gVerts * 3), 3));
    const gUvs = new Float32Array(gVerts * 2);
    const gIdx: number[] = [];
    for (let side = 0; side < 2; side++) {
      const base = side * (roadSegs + 1) * 2;
      for (let s = 0; s <= roadSegs; s++) {
        gUvs[(base + s * 2) * 2] = s / roadSegs;
        gUvs[(base + s * 2) * 2 + 1] = 0;
        gUvs[(base + s * 2 + 1) * 2] = s / roadSegs;
        gUvs[(base + s * 2 + 1) * 2 + 1] = 1;
      }
      for (let s = 0; s < roadSegs; s++) {
        const a = base + s * 2;
        gIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    gGeo.setAttribute('uv', new THREE.BufferAttribute(gUvs, 2));
    gGeo.setIndex(gIdx);
    const guardMesh = new THREE.Mesh(gGeo, guardMat);

    const tVerts = (roadSegs + 1) * (terrCols + 1);
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tVerts * 3), 3));
    tGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tVerts * 3), 3));
    tGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tVerts * 2), 2));
    const tIdx: number[] = [];
    const stride = terrCols + 1;
    for (let s = 0; s < roadSegs; s++) {
      for (let c = 0; c < terrCols; c++) {
        const a = s * stride + c;
        tIdx.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
      }
    }
    tGeo.setIndex(tIdx);
    const terrainMesh = new THREE.Mesh(tGeo, terrainMat);
    terrainMesh.receiveShadow = true;

    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gVerts * 3), 3));
    curbGeo.setIndex(gIdx);
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;

    const pineTrunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, 14);
    const pineCrownInst = new THREE.InstancedMesh(pineCrownGeo, pineMat, 14);
    const decidTrunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, 14);
    const decidCrownInst = new THREE.InstancedMesh(decidCrownGeo, decidMat, 14);
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, 16);
    const cactusInst = new THREE.InstancedMesh(cactusGeo, cactusMat, 12);
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 16);
    const mesaInst = new THREE.InstancedMesh(mesaGeo, mesaMat, 4);
    const peakInst = new THREE.InstancedMesh(peakGeo, peakMat, 4);
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, 44);
    const postInst = new THREE.InstancedMesh(postGeo, postMat, 8);
    const lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, lampPoleMat, 4);
    const lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, lampBulbMat, 4);
    const lampPoolInst = new THREE.InstancedMesh(lampPoolGeo, lampPoolMat, 4);
    lampPoolInst.renderOrder = 1;

    // Composite Highway Overhead Gantry Truss (legs + beam + glowing interstate sign + twin flood lamps)
    const gantryGroup = new THREE.Group();
    gantryGroup.visible = false;
    const gLeftLeg = new THREE.Mesh(gantryPillarGeo, gantrySteelMat);
    gLeftLeg.position.set(-10.1, 4.1, 0);
    const gRightLeg = new THREE.Mesh(gantryPillarGeo, gantrySteelMat);
    gRightLeg.position.set(10.1, 4.1, 0);
    const gBeam = new THREE.Mesh(gantryBeamGeo, gantrySteelMat);
    gBeam.position.set(0, 8.2, 0);
    const gantrySignMesh = new THREE.Mesh(gantryPanelGeo, gantrySignMats[0]);
    gantrySignMesh.position.set(0, 8.25, 0.34);
    const gBulbL = new THREE.Mesh(gantryBulbGeo, gantryBulbMat);
    gBulbL.position.set(-3.2, 6.62, 0.85);
    const gBulbR = new THREE.Mesh(gantryBulbGeo, gantryBulbMat);
    gBulbR.position.set(3.2, 6.62, 0.85);
    gantryGroup.add(gLeftLeg, gRightLeg, gBeam, gantrySignMesh, gBulbL, gBulbR);

    // Waterfall slot per chunk (visible only on Mountain Pass odd chunks)
    const wfGroup = new THREE.Group();
    wfGroup.visible = false;
    const cliff = new THREE.Mesh(cliffBackGeo, wetCliffMat);
    cliff.position.set(0, 14, -2.0);
    const sheet = new THREE.Mesh(wfSheetGeo, waterfallMat);
    sheet.position.set(0, 13.5, 0.2);
    const splashPool = new THREE.Mesh(poolGeo, poolMat);
    splashPool.position.set(0, 0.25, 2.2);
    wfGroup.add(cliff, sheet, splashPool);

    const mistSprites: WaterfallInstance['mistSprites'] = [];
    for (let m = 0; m < 6; m++) {
      const spMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: '#d8f1ff',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spMat);
      const bx = (m - 2.5) * 1.45;
      const by = 1.6 + (m % 3) * 0.9;
      const bz = 1.4 + (m % 2) * 1.1;
      sprite.position.set(bx, by, bz);
      sprite.scale.set(5.5, 4.2, 1);
      wfGroup.add(sprite);
      mistSprites.push({ sprite, phase: m * 1.1, baseX: bx, baseY: by, baseZ: bz });
    }

    cg.add(
      roadMesh,
      guardMesh,
      curbMesh,
      terrainMesh,
      pineTrunkInst,
      pineCrownInst,
      decidTrunkInst,
      decidCrownInst,
      bushInst,
      cactusInst,
      rockInst,
      mesaInst,
      peakInst,
      grassInst,
      postInst,
      lampPoleInst,
      lampBulbInst,
      lampPoolInst,
      gantryGroup,
      wfGroup,
    );
    group.add(cg);

    const chunk: ScenicChunk = {
      chunkIndex: idx,
      group: cg,
      roadMesh,
      terrainMesh,
      guardMesh,
      curbMesh,
      pineTrunkInst,
      pineCrownInst,
      decidTrunkInst,
      decidCrownInst,
      bushInst,
      cactusInst,
      rockInst,
      mesaInst,
      peakInst,
      grassInst,
      postInst,
      lampPoleInst,
      lampBulbInst,
      lampPoolInst,
      gantryGroup,
      gantrySignMesh,
      waterfalls: [{ group: wfGroup, position: new THREE.Vector3(), mistSprites }],
    };
    populateChunk(chunk, idx);
    return chunk;
  };

  for (let i = 0; i < totalChunks; i++) {
    chunks.push(makeEmptyChunk(ACTIVE_BACK - i));
  }

  // Sleek scenic highway traffic fleet (both directions along curved highway)
  const shadowTex = createContactShadowTexture();
  const sBodyGeo = buildSculptedBodyGeometry();
  const sCanopyGeo = buildFastbackCanopyGeometry();
  const sharedGeos = createSharedVehicleGeometries(sBodyGeo, sCanopyGeo);
  const colors = ['#2b3445', '#4b5563', '#6b7280', '#1e3a5f', '#7f1d1d', '#14532d', '#cbd5e1'];
  const kinds: SleekVehicleKind[] = ['sedan', 'suv', 'sports'];

  const trafficCars: ScenicTrafficCar[] = [];
  for (let i = 0; i < 12; i++) {
    const mesh = buildSleekTrafficMesh(kinds[i % kinds.length], colors[i % colors.length], sharedGeos, shadowTex);
    group.add(mesh.group);
    const dir: 1 | -1 = i % 2 === 0 ? -1 : 1;
    const lat = dir === -1 ? -4.2 : 4.2;
    const zPos = -40 - i * 48;
    const sp = sampleAtZ(zPos);
    const pos = new THREE.Vector3(sp.centerX + sp.rightX * lat, sp.y, zPos + sp.rightZ * lat);
    const travelSign = dir === -1 ? 1 : -1;
    const yaw = Math.atan2(-sp.forwardX * travelSign, -sp.forwardZ * travelSign);
    mesh.group.position.copy(pos);
    mesh.group.rotation.y = yaw;
    mesh.group.rotation.x = THREE.MathUtils.clamp(Math.atan(-sp.dyDz) * travelSign, -0.22, 0.22);

    trafficCars.push({
      group: mesh.group,
      position: pos,
      yaw,
      zPos,
      lateral: lat,
      dir,
      speedMs: 18 + (i % 4) * 3.5,
      halfWidth: mesh.halfW,
      halfLength: mesh.halfL,
      nearMissed: false,
    });
  }

  let currentBaseChunk = 0;

  const reset = () => {
    currentBaseChunk = 0;
    for (let i = 0; i < chunks.length; i++) {
      populateChunk(chunks[i], ACTIVE_BACK - i);
    }
    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      tc.zPos = -55 - i * 52;
      tc.nearMissed = false;
      const sp = sampleAtZ(tc.zPos);
      tc.position.set(sp.centerX + sp.rightX * tc.lateral, sp.y, tc.zPos + sp.rightZ * tc.lateral);
      const travelSign = tc.dir === -1 ? 1 : -1;
      tc.yaw = Math.atan2(-sp.forwardX * travelSign, -sp.forwardZ * travelSign);
      tc.group.position.copy(tc.position);
      tc.group.rotation.y = tc.yaw;
      tc.group.rotation.x = THREE.MathUtils.clamp(Math.atan(-sp.dyDz) * travelSign, -0.22, 0.22);
    }
  };

  const getNearestWaterfallDist = (pos: THREE.Vector3): number => {
    let best = 9999;
    for (let i = 0; i < chunks.length; i++) {
      const wf = chunks[i].waterfalls[0];
      if (!wf || !wf.group.visible) continue;
      const d = Math.hypot(wf.position.x - pos.x, wf.position.z - pos.z);
      if (d < best) best = d;
    }
    return best;
  };

  const update = (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    onNearMiss: () => void,
  ) => {
    waterfallTex.offset.y += dt * 1.35;
    // Keep 360° distant mountain range panorama centered around the player horizon
    horizonGroup.position.set(playerPos.x, playerPos.y - 4.0, playerPos.z);

    const playerChunk = Math.floor(playerPos.z / CHUNK_LEN);
    if (playerChunk !== currentBaseChunk) {
      currentBaseChunk = playerChunk;
      const minIdx = currentBaseChunk - ACTIVE_AHEAD;
      const maxIdx = currentBaseChunk + ACTIVE_BACK;
      const used = new Set<number>();
      for (const ch of chunks) {
        if (ch.chunkIndex >= minIdx && ch.chunkIndex <= maxIdx) used.add(ch.chunkIndex);
      }
      const missing: number[] = [];
      for (let idx = maxIdx; idx >= minIdx; idx--) {
        if (!used.has(idx)) missing.push(idx);
      }
      let mPtr = 0;
      for (const ch of chunks) {
        if (ch.chunkIndex < minIdx || ch.chunkIndex > maxIdx) {
          if (mPtr < missing.length) populateChunk(ch, missing[mPtr++]);
        }
      }
    }

    for (let i = 0; i < chunks.length; i++) {
      const wf = chunks[i].waterfalls[0];
      if (!wf || !wf.group.visible) continue;
      for (let m = 0; m < wf.mistSprites.length; m++) {
        const ms = wf.mistSprites[m];
        const wave = 0.5 + 0.5 * Math.sin(time * 2.2 + ms.phase);
        ms.sprite.position.y = ms.baseY + wave * 1.8;
        ms.sprite.scale.setScalar(4.8 + wave * 2.2);
        (ms.sprite.material as THREE.SpriteMaterial).opacity = 0.18 + (1 - wave) * 0.24;
      }
    }

    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      tc.zPos += tc.dir * tc.speedMs * dt;
      if (tc.zPos > playerPos.z + 140) {
        tc.zPos = playerPos.z - 420 - (i % 5) * 40;
        tc.nearMissed = false;
      } else if (tc.zPos < playerPos.z - 520) {
        tc.zPos = playerPos.z + 80 + (i % 4) * 30;
        tc.nearMissed = false;
      }
      const sp = sampleAtZ(tc.zPos);
      tc.position.set(sp.centerX + sp.rightX * tc.lateral, sp.y, tc.zPos + sp.rightZ * tc.lateral);
      const travelSign = tc.dir === -1 ? 1 : -1;
      tc.yaw = Math.atan2(-sp.forwardX * travelSign, -sp.forwardZ * travelSign);
      tc.group.position.copy(tc.position);
      tc.group.rotation.y = tc.yaw;
      tc.group.rotation.x = THREE.MathUtils.clamp(Math.atan(-sp.dyDz) * travelSign, -0.22, 0.22);

      const dSq =
        (tc.position.x - playerPos.x) ** 2 + (tc.position.z - playerPos.z) ** 2;
      if (dSq < 26 && dSq > 7 && playerSpeedMs > 24 && !tc.nearMissed) {
        tc.nearMissed = true;
        onNearMiss();
      } else if (dSq > 300) {
        tc.nearMissed = false;
      }
    }
  };

  const dispose = () => {
    asphaltTex.map.dispose();
    asphaltTex.normalMap.dispose();
    asphaltTex.roughnessMap.dispose();
    terrainTex.map.dispose();
    terrainTex.normalMap.dispose();
    terrainTex.roughnessMap.dispose();
    guardTex.map.dispose();
    guardTex.normalMap.dispose();
    guardTex.roughnessMap.dispose();
    rockTex.map.dispose();
    rockTex.normalMap.dispose();
    rockTex.roughnessMap.dispose();
    waterfallTex.dispose();
    glowTex.dispose();
    shadowTex.dispose();
    sBodyGeo.dispose();
    sCanopyGeo.dispose();
    sharedGeos.dispose();
    roadMat.dispose();
    terrainMat.dispose();
    guardMat.dispose();
    waterfallMat.dispose();
    wetCliffMat.dispose();
    poolMat.dispose();
    cliffBackGeo.dispose();
    wfSheetGeo.dispose();
    poolGeo.dispose();
    trunkGeo.dispose();
    pineCrownGeo.dispose();
    decidCrownGeo.dispose();
    bushGeo.dispose();
    cactusGeo.dispose();
    rockGeo.dispose();
    mesaGeo.dispose();
    peakGeo.dispose();
    grassGeo.dispose();
    postGeo.dispose();
    barkMat.dispose();
    pineMat.dispose();
    decidMat.dispose();
    bushMat.dispose();
    cactusMat.dispose();
    rockMat.dispose();
    mesaMat.dispose();
    peakMat.dispose();
    grassMat.dispose();
    postMat.dispose();
    curbMat.dispose();
    innerRangeGeo.dispose();
    outerRangeGeo.dispose();
    innerRangeMat.dispose();
    outerRangeMat.dispose();
    gantrySignTextures.forEach((t) => t.dispose());
    gantrySignMats.forEach((m) => m.dispose());
    gantrySteelMat.dispose();
    gantryPillarGeo.dispose();
    gantryBeamGeo.dispose();
    gantryPanelGeo.dispose();
    gantryBulbGeo.dispose();
    gantryBulbMat.dispose();
    lampPoleGeo.dispose();
    lampPoleMat.dispose();
    lampBulbGeo.dispose();
    lampBulbMat.dispose();
    lampPoolGeo.dispose();
    lampPoolMat.dispose();
    chunks.forEach((ch) => {
      ch.roadMesh.geometry.dispose();
      ch.guardMesh.geometry.dispose();
      ch.curbMesh.geometry.dispose();
      ch.terrainMesh.geometry.dispose();
      ch.waterfalls.forEach((wf) =>
        wf.mistSprites.forEach((m) => (m.sprite.material as THREE.SpriteMaterial).dispose()),
      );
    });
  };

  return {
    group,
    trafficCars,
    sampleAtZ,
    getNearestWaterfallDist,
    reset,
    update,
    dispose,
  };
}
