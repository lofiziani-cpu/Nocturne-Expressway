import * as THREE from 'three';

export interface LoftStation {
  z: number;
  wBot: number;
  wMid: number;
  wTop: number;
  yBot: number;
  yMid: number;
  yBelt: number;
  yCrown: number;
}

/**
 * Generates a smooth, outward-facing closed lofted vehicle shell from cross-section stations.
 * Forward is -Z, Rear is +Z, Up is +Y, Right is +X.
 */
function loftBodyStations(stations: LoftStation[]): THREE.BufferGeometry {
  const ringPts = (s: LoftStation): Array<[number, number, number]> => [
    [0, s.yCrown, s.z],
    [s.wTop * 0.56, (s.yCrown + s.yBelt) * 0.5 + 0.014, s.z],
    [s.wTop, s.yBelt, s.z],
    [(s.wTop + s.wMid) * 0.52, s.yBelt - 0.045, s.z],
    [s.wMid, s.yMid + 0.08, s.z],
    [s.wMid * 0.99, s.yMid - 0.11, s.z],
    [s.wBot, s.yBot + 0.04, s.z],
    [s.wBot * 0.5, s.yBot, s.z],
    [0, s.yBot, s.z],
    [-s.wBot * 0.5, s.yBot, s.z],
    [-s.wBot, s.yBot + 0.04, s.z],
    [-s.wMid * 0.99, s.yMid - 0.11, s.z],
    [-s.wMid, s.yMid + 0.08, s.z],
    [-(s.wTop + s.wMid) * 0.52, s.yBelt - 0.045, s.z],
    [-s.wTop, s.yBelt, s.z],
    [-s.wTop * 0.56, (s.yCrown + s.yBelt) * 0.5 + 0.014, s.z],
  ];

  const ringCount = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const pts = ringPts(stations[i]);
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

  // Front cap (-Z outward)
  const frontS = stations[0];
  const fIdx = positions.length / 3;
  positions.push(0, (frontS.yBot + frontS.yCrown) * 0.5, frontS.z - 0.03);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringCount; j++) {
    indices.push(fIdx, j, (j + 1) % ringCount);
  }

  // Rear cap (+Z outward)
  const rearS = stations[stations.length - 1];
  const rIdx = positions.length / 3;
  const lastRow = (stations.length - 1) * ringCount;
  positions.push(0, (rearS.yBot + rearS.yCrown) * 0.5, rearS.z + 0.03);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringCount; j++) {
    indices.push(rIdx, lastRow + ((j + 1) % ringCount), lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface CanopyStation {
  z: number;
  wBase: number;
  wTop: number;
  yBase: number;
  yTop: number;
}

function loftCanopyStations(stations: CanopyStation[]): THREE.BufferGeometry {
  const ringCount = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const pts: Array<[number, number, number]> = [
      [0, s.yTop, s.z],
      [s.wTop * 0.62, s.yTop - 0.01, s.z],
      [s.wTop, s.yTop - 0.04, s.z],
      [(s.wTop + s.wBase) * 0.54, (s.yTop + s.yBase) * 0.52, s.z],
      [s.wBase, s.yBase, s.z],
      [0, s.yBase, s.z],
      [-s.wBase, s.yBase, s.z],
      [-(s.wTop + s.wBase) * 0.54, (s.yTop + s.yBase) * 0.52, s.z],
      [-s.wTop, s.yTop - 0.04, s.z],
      [-s.wTop * 0.62, s.yTop - 0.01, s.z],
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

export function createSedanBodyGeometry(): THREE.BufferGeometry {
  return loftBodyStations([
    { z: -2.26, wBot: 0.72, wMid: 0.78, wTop: 0.52, yBot: 0.19, yMid: 0.36, yBelt: 0.56, yCrown: 0.59 },
    { z: -1.96, wBot: 0.84, wMid: 0.90, wTop: 0.72, yBot: 0.18, yMid: 0.44, yBelt: 0.70, yCrown: 0.73 },
    { z: -1.36, wBot: 0.86, wMid: 0.94, wTop: 0.76, yBot: 0.18, yMid: 0.48, yBelt: 0.80, yCrown: 0.79 },
    { z: -0.78, wBot: 0.86, wMid: 0.92, wTop: 0.76, yBot: 0.18, yMid: 0.49, yBelt: 0.84, yCrown: 0.84 },
    { z: 0.0, wBot: 0.87, wMid: 0.92, wTop: 0.75, yBot: 0.18, yMid: 0.50, yBelt: 0.86, yCrown: 0.86 },
    { z: 0.92, wBot: 0.87, wMid: 0.93, wTop: 0.75, yBot: 0.18, yMid: 0.51, yBelt: 0.89, yCrown: 0.88 },
    { z: 1.44, wBot: 0.86, wMid: 0.94, wTop: 0.76, yBot: 0.19, yMid: 0.53, yBelt: 0.90, yCrown: 0.89 },
    { z: 1.96, wBot: 0.82, wMid: 0.88, wTop: 0.72, yBot: 0.24, yMid: 0.56, yBelt: 0.87, yCrown: 0.88 },
    { z: 2.24, wBot: 0.68, wMid: 0.76, wTop: 0.62, yBot: 0.30, yMid: 0.56, yBelt: 0.82, yCrown: 0.83 },
  ]);
}

export function createSedanCanopyGeometry(): THREE.BufferGeometry {
  return loftCanopyStations([
    { z: -0.84, wBase: 0.76, wTop: 0.64, yBase: 0.81, yTop: 0.84 },
    { z: -0.44, wBase: 0.74, wTop: 0.60, yBase: 0.84, yTop: 1.24 },
    { z: 0.05, wBase: 0.74, wTop: 0.59, yBase: 0.86, yTop: 1.38 },
    { z: 0.64, wBase: 0.74, wTop: 0.58, yBase: 0.87, yTop: 1.36 },
    { z: 1.18, wBase: 0.73, wTop: 0.55, yBase: 0.88, yTop: 1.12 },
    { z: 1.56, wBase: 0.69, wTop: 0.51, yBase: 0.89, yTop: 0.91 },
  ]);
}

export function createSuvBodyGeometry(): THREE.BufferGeometry {
  return loftBodyStations([
    { z: -2.32, wBot: 0.80, wMid: 0.86, wTop: 0.64, yBot: 0.26, yMid: 0.52, yBelt: 0.78, yCrown: 0.82 },
    { z: -1.96, wBot: 0.90, wMid: 0.96, wTop: 0.80, yBot: 0.25, yMid: 0.58, yBelt: 0.92, yCrown: 0.95 },
    { z: -1.36, wBot: 0.92, wMid: 1.01, wTop: 0.84, yBot: 0.25, yMid: 0.62, yBelt: 1.02, yCrown: 1.00 },
    { z: -0.78, wBot: 0.92, wMid: 0.99, wTop: 0.85, yBot: 0.25, yMid: 0.62, yBelt: 1.04, yCrown: 1.04 },
    { z: 0.20, wBot: 0.93, wMid: 0.99, wTop: 0.85, yBot: 0.25, yMid: 0.63, yBelt: 1.06, yCrown: 1.06 },
    { z: 1.24, wBot: 0.93, wMid: 1.01, wTop: 0.85, yBot: 0.26, yMid: 0.64, yBelt: 1.08, yCrown: 1.08 },
    { z: 1.98, wBot: 0.88, wMid: 0.95, wTop: 0.81, yBot: 0.30, yMid: 0.68, yBelt: 1.08, yCrown: 1.07 },
    { z: 2.34, wBot: 0.76, wMid: 0.84, wTop: 0.72, yBot: 0.36, yMid: 0.68, yBelt: 1.02, yCrown: 1.01 },
  ]);
}

export function createSuvCanopyGeometry(): THREE.BufferGeometry {
  return loftCanopyStations([
    { z: -0.82, wBase: 0.84, wTop: 0.72, yBase: 1.02, yTop: 1.06 },
    { z: -0.40, wBase: 0.83, wTop: 0.68, yBase: 1.04, yTop: 1.56 },
    { z: 0.45, wBase: 0.83, wTop: 0.68, yBase: 1.06, yTop: 1.69 },
    { z: 1.55, wBase: 0.82, wTop: 0.67, yBase: 1.07, yTop: 1.66 },
    { z: 2.04, wBase: 0.78, wTop: 0.63, yBase: 1.07, yTop: 1.48 },
    { z: 2.26, wBase: 0.74, wTop: 0.58, yBase: 1.04, yTop: 1.06 },
  ]);
}

export type SleekVehicleKind = 'sedan' | 'suv' | 'sports';

export interface SharedTrafficGeometries {
  sedanBody: THREE.BufferGeometry;
  sedanCanopy: THREE.BufferGeometry;
  suvBody: THREE.BufferGeometry;
  suvCanopy: THREE.BufferGeometry;
  sportsBody: THREE.BufferGeometry;
  sportsCanopy: THREE.BufferGeometry;
  wheelTire: THREE.BufferGeometry;
  wheelRim: THREE.BufferGeometry;
  suvTire: THREE.BufferGeometry;
  suvRim: THREE.BufferGeometry;
  dispose: () => void;
}

export function createSharedVehicleGeometries(
  sportsBodyGeo: THREE.BufferGeometry,
  sportsCanopyGeo: THREE.BufferGeometry,
): SharedTrafficGeometries {
  const wheelTire = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 18);
  wheelTire.rotateZ(Math.PI / 2);
  const wheelRim = new THREE.CylinderGeometry(0.21, 0.21, 0.25, 14);
  wheelRim.rotateZ(Math.PI / 2);

  const suvTire = new THREE.CylinderGeometry(0.39, 0.39, 0.28, 18);
  suvTire.rotateZ(Math.PI / 2);
  const suvRim = new THREE.CylinderGeometry(0.25, 0.25, 0.29, 14);
  suvRim.rotateZ(Math.PI / 2);

  const sedanBody = createSedanBodyGeometry();
  const sedanCanopy = createSedanCanopyGeometry();
  const suvBody = createSuvBodyGeometry();
  const suvCanopy = createSuvCanopyGeometry();

  return {
    sedanBody,
    sedanCanopy,
    suvBody,
    suvCanopy,
    sportsBody: sportsBodyGeo,
    sportsCanopy: sportsCanopyGeo,
    wheelTire,
    wheelRim,
    suvTire,
    suvRim,
    dispose: () => {
      sedanBody.dispose();
      sedanCanopy.dispose();
      suvBody.dispose();
      suvCanopy.dispose();
      wheelTire.dispose();
      wheelRim.dispose();
      suvTire.dispose();
      suvRim.dispose();
    },
  };
}

/**
 * Builds a sleek, aerodynamic, non-boxy 3D vehicle (sedan, SUV, or sports coupe)
 * complete with curved fenders, sloped windshield, side mirrors, wheels/rims,
 * rear spoiler/trim, glowing dual exhausts, headlights, and red taillights.
 */
export function buildSleekTrafficMesh(
  kind: SleekVehicleKind,
  colorHex: string,
  geos: SharedTrafficGeometries,
  shadowTex: THREE.Texture,
): { group: THREE.Group; tailLightMat: THREE.MeshBasicMaterial; halfW: number; halfL: number } {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  const isSuv = kind === 'suv';
  const isSports = kind === 'sports';
  const halfW = isSuv ? 1.02 : isSports ? 1.04 : 0.96;
  const halfL = isSuv ? 2.38 : isSports ? 2.36 : 2.28;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: isSports ? 0.8 : 0.45,
    roughness: isSports ? 0.26 : 0.44,
    clearcoat: isSports ? 0.9 : 0.55,
    clearcoatRoughness: 0.16,
    envMapIntensity: isSports ? 1.1 : 0.65,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#070e18',
    metalness: 0.25,
    roughness: 0.14,
    envMapIntensity: 0.68,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#11161f',
    metalness: 0.35,
    roughness: 0.52,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#8896a8',
    metalness: 0.78,
    roughness: 0.32,
    envMapIntensity: 0.65,
  });

  const body = new THREE.Mesh(
    isSuv ? geos.suvBody : isSports ? geos.sportsBody : geos.sedanBody,
    paintMat,
  );
  body.castShadow = false;
  body.receiveShadow = true;
  group.add(body);

  const canopy = new THREE.Mesh(
    isSuv ? geos.suvCanopy : isSports ? geos.sportsCanopy : geos.sedanCanopy,
    glassMat,
  );
  group.add(canopy);

  // Side mirrors
  const mirrorY = isSuv ? 1.08 : isSports ? 0.86 : 0.88;
  const mirrorX = isSuv ? 0.94 : 0.88;
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.085, 0.12), paintMat);
    m.position.set(sx * mirrorX, mirrorY, -0.44);
    group.add(m);
  }

  // Rear spoiler for sports / sleek lip for sedan / roof rails for SUV
  if (isSports) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.045, 0.28), trimMat);
    wing.position.set(0, 1.16, 2.12);
    wing.rotation.x = 0.08;
    group.add(wing);
    for (const sx of [-0.46, 0.46]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.18), trimMat);
      p.position.set(sx, 1.0, 2.04);
      group.add(p);
    }
  } else if (isSuv) {
    for (const sx of [-0.56, 0.56]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 2.2), trimMat);
      rail.position.set(sx, 1.72, 0.72);
      group.add(rail);
    }
  } else {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.05, 0.14), trimMat);
    lip.position.set(0, 0.9, 2.1);
    group.add(lip);
  }

  // Dual chrome exhaust tips
  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.42, 0.42]) {
    const pipe = new THREE.Mesh(exhaustGeo, rimMat);
    pipe.position.set(ex, isSuv ? 0.38 : 0.28, isSuv ? 2.34 : 2.28);
    group.add(pipe);
  }

  // 4 sculpted wheels & alloy rims
  const wr = isSuv ? 0.39 : 0.32;
  const wx = isSuv ? 0.93 : isSports ? 0.94 : 0.88;
  const wzF = isSuv ? -1.42 : -1.36;
  const wzR = isSuv ? 1.44 : 1.38;
  const tGeo = isSuv ? geos.suvTire : geos.wheelTire;
  const rGeo = isSuv ? geos.suvRim : geos.wheelRim;
  for (const wz of [wzF, wzR]) {
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(tGeo, tireMat);
      w.position.set(sx * wx, wr, wz);
      const r = new THREE.Mesh(rGeo, rimMat);
      r.position.set(sx * wx, wr, wz);
      group.add(w, r);
    }
  }

  // Soft realistic twin headlights (-Z forward) — recessed LED optics, zero harsh glare
  const headMat = new THREE.MeshBasicMaterial({ color: '#b4c9df' });
  const hlY = isSuv ? 0.82 : isSports ? 0.56 : 0.62;
  const hlZ = isSuv ? -2.26 : isSports ? -2.14 : -2.16;
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.08), headMat);
    hl.position.set(sx * (halfW * 0.62), hlY, hlZ);
    hl.rotation.y = sx > 0 ? -0.26 : 0.26;
    group.add(hl);
  }

  // Crisp subtle crimson OLED taillight bar (+Z rear) inside dark bezel
  const tailLightMat = new THREE.MeshBasicMaterial({ color: '#c4182b' });
  const tlY = isSuv ? 0.92 : isSports ? 0.72 : 0.74;
  const tlZ = isSuv ? 2.34 : isSports ? 2.34 : 2.24;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.48, 0.095, 0.045), trimMat);
  bezel.position.set(0, tlY, tlZ - 0.01);
  group.add(bezel);
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.38, 0.036, 0.032), tailLightMat);
  tailBar.position.set(0, tlY, tlZ + 0.012);
  group.add(tailBar);

  // Tight grounded contact shadow directly beneath body & tires
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2.38, halfL * 2.18),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.014;
  shadow.renderOrder = 1;
  group.add(shadow);

  return { group, tailLightMat, halfW, halfL };
}
