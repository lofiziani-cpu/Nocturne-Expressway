import * as THREE from 'three';

export interface CarMaterialSet {
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  carbonMat: THREE.MeshStandardMaterial;
  trimDarkMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  interiorMat: THREE.MeshStandardMaterial;
  titaniumMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  wellMat: THREE.MeshBasicMaterial;
}

export interface CarBodyBuildResult {
  group: THREE.Group;
  steeringWheel: THREE.Object3D;
  exhaustGlowMats: THREE.MeshBasicMaterial[];
  exhaustFlames: THREE.Mesh[];
}

interface LoftStation {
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

function buildLoftedHull(
  stations: LoftStation[],
  frontCapY: number,
  frontCapZ: number,
  rearCapY: number,
  rearCapZ: number,
): THREE.BufferGeometry {
  const ringPoints = (s: LoftStation): Array<[number, number, number]> => [
    [0, s.yCrown, s.z],
    [s.wDeck * 0.45, s.yCrown * 0.88 + s.yBelt * 0.12, s.z],
    [s.wDeck, s.yCrown * 0.56 + s.yBelt * 0.44 + 0.012, s.z],
    [s.wShoulder * 0.98, s.yBelt + 0.008, s.z],
    [s.wShoulder * 0.68 + s.wMid * 0.34, s.yBelt - 0.036, s.z],
    [s.wMid, s.yMid + 0.10, s.z],
    [s.wMid * 1.01, s.yMid, s.z],
    [s.wMid * 0.975, s.yMid - 0.12, s.z],
    [s.wBot, s.yBot + 0.04, s.z],
    [s.wBot * 0.5, s.yBot, s.z],
    [0, s.yBot, s.z],
    [-s.wBot * 0.5, s.yBot, s.z],
    [-s.wBot, s.yBot + 0.04, s.z],
    [-s.wMid * 0.975, s.yMid - 0.12, s.z],
    [-s.wMid * 1.01, s.yMid, s.z],
    [-s.wMid, s.yMid + 0.10, s.z],
    [-(s.wShoulder * 0.68 + s.wMid * 0.34), s.yBelt - 0.036, s.z],
    [-s.wShoulder * 0.98, s.yBelt + 0.008, s.z],
    [-s.wDeck, s.yCrown * 0.56 + s.yBelt * 0.44 + 0.012, s.z],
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
  positions.push(0, frontCapY, frontCapZ);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringCount; j++) {
    indices.push(frontCenter, j, (j + 1) % ringCount);
  }

  const rearCenter = positions.length / 3;
  const lastRow = (stations.length - 1) * ringCount;
  positions.push(0, rearCapY, rearCapZ);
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

interface CanopyStation {
  z: number;
  wBase: number;
  wTop: number;
  yBase: number;
  yTop: number;
}

function buildLoftedCanopy(stations: CanopyStation[]): THREE.BufferGeometry {
  const ringCount = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const pts: Array<[number, number, number]> = [
      [0, s.yTop, s.z],
      [s.wTop * 0.56, s.yTop - 0.008, s.z],
      [s.wTop, s.yTop - 0.04, s.z],
      [s.wTop * 0.35 + s.wBase * 0.65, s.yTop * 0.48 + s.yBase * 0.52, s.z],
      [s.wBase, s.yBase, s.z],
      [s.wBase * 0.4, s.yBase - 0.01, s.z],
      [0, s.yBase - 0.01, s.z],
      [-s.wBase * 0.4, s.yBase - 0.01, s.z],
      [-s.wBase, s.yBase, s.z],
      [-(s.wTop * 0.35 + s.wBase * 0.65), s.yTop * 0.48 + s.yBase * 0.52, s.z],
      [-s.wTop, s.yTop - 0.04, s.z],
      [-s.wTop * 0.56, s.yTop - 0.008, s.z],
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

function addWheelWells(
  group: THREE.Group,
  coords: Array<[number, number]>,
  y: number,
  radius: number,
  width: number,
  wellMat: THREE.MeshBasicMaterial,
) {
  const geo = new THREE.CylinderGeometry(radius, radius, width, 16);
  geo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of coords) {
    const liner = new THREE.Mesh(geo, wellMat);
    liner.position.set(wx, y, wz);
    group.add(liner);
  }
}

function addInterior(
  group: THREE.Group,
  mats: CarMaterialSet,
  dashY: number,
  dashZ: number,
  seatY: number,
  seatZ: number,
  steerX: number,
  steerY: number,
  steerZ: number,
  gaugeColor: string,
): THREE.Object3D {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 0.36), mats.interiorMat);
  dash.position.set(0, dashY, dashZ);
  group.add(dash);

  for (const sx of [-0.3, 0.3]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.12), mats.interiorMat);
    seatBack.position.set(sx, seatY, seatZ);
    seatBack.rotation.x = -0.2;
    group.add(seatBack);
  }

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.017, 8, 16), mats.carbonMat);
  steeringWheel.position.set(steerX, steerY, steerZ);
  steeringWheel.rotation.x = 0.36;
  group.add(steeringWheel);

  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.12, 0.025),
    new THREE.MeshBasicMaterial({ color: gaugeColor }),
  );
  screen.position.set(0, dashY + 0.08, dashZ - 0.1);
  group.add(screen);

  return steeringWheel;
}

/**
 * 1. Tesla Model S Plaid — ultra-sleek minimalist electric fastback sedan
 * Flush grille-less nose, panoramic glass roof, flush door handles, full-width rear light bar.
 */
export function buildTeslaModelS(mats: CarMaterialSet): CarBodyBuildResult {
  const group = new THREE.Group();

  const stations: LoftStation[] = [
    { z: -2.44, wBot: 0.62, wMid: 0.72, wShoulder: 0.64, wDeck: 0.42, yBot: 0.16, yMid: 0.36, yBelt: 0.56, yCrown: 0.60 },
    { z: -2.24, wBot: 0.80, wMid: 0.90, wShoulder: 0.82, wDeck: 0.66, yBot: 0.15, yMid: 0.42, yBelt: 0.66, yCrown: 0.69 },
    { z: -1.86, wBot: 0.88, wMid: 0.96, wShoulder: 0.89, wDeck: 0.74, yBot: 0.15, yMid: 0.48, yBelt: 0.76, yCrown: 0.76 },
    { z: -1.48, wBot: 0.90, wMid: 0.985, wShoulder: 0.92, wDeck: 0.78, yBot: 0.15, yMid: 0.50, yBelt: 0.82, yCrown: 0.80 },
    { z: -0.96, wBot: 0.90, wMid: 0.97, wShoulder: 0.91, wDeck: 0.78, yBot: 0.15, yMid: 0.50, yBelt: 0.86, yCrown: 0.84 },
    { z: -0.25, wBot: 0.91, wMid: 0.96, wShoulder: 0.90, wDeck: 0.78, yBot: 0.15, yMid: 0.50, yBelt: 0.89, yCrown: 0.87 },
    { z: 0.55, wBot: 0.91, wMid: 0.97, wShoulder: 0.91, wDeck: 0.78, yBot: 0.15, yMid: 0.52, yBelt: 0.92, yCrown: 0.90 },
    { z: 1.46, wBot: 0.91, wMid: 0.99, wShoulder: 0.92, wDeck: 0.79, yBot: 0.16, yMid: 0.54, yBelt: 0.96, yCrown: 0.93 },
    { z: 2.04, wBot: 0.86, wMid: 0.94, wShoulder: 0.86, wDeck: 0.74, yBot: 0.20, yMid: 0.56, yBelt: 0.95, yCrown: 0.92 },
    { z: 2.38, wBot: 0.76, wMid: 0.86, wShoulder: 0.78, wDeck: 0.66, yBot: 0.26, yMid: 0.58, yBelt: 0.90, yCrown: 0.89 },
  ];

  const body = new THREE.Mesh(buildLoftedHull(stations, 0.36, -2.47, 0.62, 2.41), mats.bodyPaintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Full panoramic dark-tinted glass canopy sweeping cleanly to the liftback tail
  const canopy = new THREE.Mesh(
    buildLoftedCanopy([
      { z: -0.96, wBase: 0.78, wTop: 0.66, yBase: 0.84, yTop: 0.86 },
      { z: -0.45, wBase: 0.8, wTop: 0.64, yBase: 0.88, yTop: 1.24 },
      { z: 0.1, wBase: 0.8, wTop: 0.63, yBase: 0.9, yTop: 1.38 },
      { z: 0.72, wBase: 0.79, wTop: 0.61, yBase: 0.92, yTop: 1.34 },
      { z: 1.38, wBase: 0.76, wTop: 0.58, yBase: 0.95, yTop: 1.15 },
      { z: 1.98, wBase: 0.7, wTop: 0.52, yBase: 0.94, yTop: 0.96 },
    ]),
    mats.glassMat,
  );
  canopy.castShadow = true;
  group.add(canopy);

  // Sleek front aero lower intake slot (iconic clean Tesla face — no big grille)
  const lowerLip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.14), mats.trimDarkMat);
  lowerLip.position.set(0, 0.24, -2.39);
  group.add(lowerLip);

  const frontBadge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.025), mats.chromeMat);
  frontBadge.position.set(0, 0.56, -2.38);
  frontBadge.rotation.x = -0.35;
  group.add(frontBadge);

  // Slim razor-horizontal LED headlights
  for (const sx of [-0.66, 0.66]) {
    const sideSign = sx > 0 ? 1 : -1;
    const hMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.1), mats.headMat);
    hMesh.position.set(sx, 0.67, -2.23);
    hMesh.rotation.y = sideSign * -0.26;
    group.add(hMesh);

    // Side flush dark aero mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.08, 0.14), mats.bodyPaintMat);
    mirror.position.set(sx * 1.45, 0.93, -0.58);
    group.add(mirror);

    // Sleek flush door handles
    for (const hz of [-0.12, 0.78]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.028, 0.18), mats.trimDarkMat);
      handle.position.set(sideSign * 0.965, 0.78, hz);
      group.add(handle);
    }

    // Minimalist side skirt trim
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 2.45), mats.carbonMat);
    skirt.position.set(sideSign * 0.91, 0.16, 0);
    group.add(skirt);
  }

  // Subtle carbon ducktail lip spoiler
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.032, 0.16), mats.carbonMat);
  lip.position.set(0, 0.935, 2.26);
  group.add(lip);

  // Signature full-width wraparound crimson rear lightbar
  const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.038, 0.04), mats.trimDarkMat);
  rearTrim.position.set(0, 0.84, 2.4);
  group.add(rearTrim);
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.036), mats.brakeLightMat);
  lightBar.position.set(0, 0.84, 2.415);
  group.add(lightBar);

  // Clean rear EV diffuser (no exhaust pipes!)
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.18, 0.24), mats.carbonMat);
  diffuser.position.set(0, 0.28, 2.32);
  diffuser.rotation.x = 0.2;
  group.add(diffuser);

  const reverseLed = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.028), mats.reverseLightMat);
  reverseLed.position.set(0, 0.64, 2.4);
  group.add(reverseLed);

  // Subtle cyan Plaid electric boost glow strips inside diffuser
  const exhaustGlowMats: THREE.MeshBasicMaterial[] = [];
  const exhaustFlames: THREE.Mesh[] = [];
  const glowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  exhaustGlowMats.push(glowMat);
  const evStrip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 0.03), glowMat);
  evStrip.position.set(0, 0.24, 2.42);
  group.add(evStrip);

  const pulseGeo = new THREE.ConeGeometry(0.09, 0.65, 12);
  pulseGeo.rotateX(Math.PI / 2);
  pulseGeo.translate(0, 0, 0.32);
  for (const fx of [-0.36, 0.36]) {
    const fMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(pulseGeo, fMat);
    flame.position.set(fx, 0.24, 2.42);
    group.add(flame);
    exhaustFlames.push(flame);
  }

  addWheelWells(group, [[-0.76, -1.48], [0.76, -1.48], [-0.78, 1.46], [0.78, 1.46]], 0.35, 0.34, 0.16, mats.wellMat);
  const steeringWheel = addInterior(group, mats, 0.84, -0.45, 0.88, 0.14, -0.32, 0.92, -0.26, '#38bdf8');

  return { group, steeringWheel, exhaustGlowMats, exhaustFlames };
}

/**
 * 2. BMW M4 Competition — muscular wide-fender coupe
 * Iconic twin vertical kidney grilles, quad angled halo headlights, power-dome hood, quad exhausts.
 */
export function buildBmwM4(mats: CarMaterialSet): CarBodyBuildResult {
  const group = new THREE.Group();

  const stations: LoftStation[] = [
    { z: -2.34, wBot: 0.68, wMid: 0.78, wShoulder: 0.72, wDeck: 0.56, yBot: 0.14, yMid: 0.38, yBelt: 0.62, yCrown: 0.64 },
    { z: -2.08, wBot: 0.82, wMid: 0.92, wShoulder: 0.85, wDeck: 0.70, yBot: 0.14, yMid: 0.44, yBelt: 0.72, yCrown: 0.74 },
    { z: -1.42, wBot: 0.89, wMid: 0.99, wShoulder: 0.92, wDeck: 0.78, yBot: 0.14, yMid: 0.49, yBelt: 0.82, yCrown: 0.82 },
    { z: -0.78, wBot: 0.89, wMid: 0.95, wShoulder: 0.89, wDeck: 0.77, yBot: 0.14, yMid: 0.48, yBelt: 0.86, yCrown: 0.86 },
    { z: -0.1, wBot: 0.89, wMid: 0.95, wShoulder: 0.89, wDeck: 0.76, yBot: 0.14, yMid: 0.49, yBelt: 0.88, yCrown: 0.88 },
    { z: 0.68, wBot: 0.90, wMid: 0.99, wShoulder: 0.92, wDeck: 0.78, yBot: 0.14, yMid: 0.51, yBelt: 0.92, yCrown: 0.90 },
    { z: 1.40, wBot: 0.91, wMid: 1.01, wShoulder: 0.93, wDeck: 0.79, yBot: 0.15, yMid: 0.53, yBelt: 0.94, yCrown: 0.92 },
    { z: 2.04, wBot: 0.85, wMid: 0.94, wShoulder: 0.87, wDeck: 0.75, yBot: 0.19, yMid: 0.56, yBelt: 0.92, yCrown: 0.90 },
    { z: 2.34, wBot: 0.78, wMid: 0.88, wShoulder: 0.81, wDeck: 0.70, yBot: 0.25, yMid: 0.57, yBelt: 0.88, yCrown: 0.87 },
  ];

  const body = new THREE.Mesh(buildLoftedHull(stations, 0.36, -2.37, 0.6, 2.37), mats.bodyPaintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Muscular M4 power-dome hood bulge + carbon roof cap
  const dome = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.055, 1.3), mats.bodyPaintMat);
  dome.position.set(0, 0.83, -1.42);
  dome.rotation.x = -0.1;
  group.add(dome);

  const canopy = new THREE.Mesh(
    buildLoftedCanopy([
      { z: -0.78, wBase: 0.78, wTop: 0.66, yBase: 0.84, yTop: 0.86 },
      { z: -0.35, wBase: 0.79, wTop: 0.64, yBase: 0.87, yTop: 1.24 },
      { z: 0.18, wBase: 0.78, wTop: 0.63, yBase: 0.89, yTop: 1.34 },
      { z: 0.78, wBase: 0.77, wTop: 0.6, yBase: 0.91, yTop: 1.3 },
      { z: 1.38, wBase: 0.74, wTop: 0.56, yBase: 0.93, yTop: 1.06 },
      { z: 1.72, wBase: 0.7, wTop: 0.52, yBase: 0.92, yTop: 0.94 },
    ]),
    mats.glassMat,
  );
  canopy.castShadow = true;
  group.add(canopy);

  const carbonRoof = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.038, 1.08), mats.carbonMat);
  carbonRoof.position.set(0, 1.335, 0.25);
  group.add(carbonRoof);

  // Iconic BMW M4 twin vertical Kidney Grilles!
  for (const gx of [-0.21, 0.21]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.07), mats.trimDarkMat);
    bezel.position.set(gx, 0.46, -2.35);
    bezel.rotation.x = 0.08;
    group.add(bezel);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.47, 0.03), mats.chromeMat);
    frame.position.set(gx, 0.46, -2.34);
    group.add(frame);

    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.022, 0.045), mats.carbonMat);
      slat.position.set(gx, 0.30 + s * 0.078, -2.375);
      group.add(slat);
    }
  }

  // Aggressive lower corner front bumper intakes & carbon splitter
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.042, 0.34), mats.carbonMat);
  splitter.position.set(0, 0.145, -2.26);
  group.add(splitter);

  for (const sx of [-0.62, 0.62]) {
    const sideSign = sx > 0 ? 1 : -1;
    const cornerIntake = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.08), mats.trimDarkMat);
    cornerIntake.position.set(sx, 0.3, -2.26);
    cornerIntake.rotation.y = sideSign * -0.22;
    group.add(cornerIntake);

    // Quad BMW Angel-Eye / Laser LED headlights (twin signature arcs per side)
    const hBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.1), mats.trimDarkMat);
    hBox.position.set(sx, 0.68, -2.18);
    hBox.rotation.y = sideSign * -0.22;
    group.add(hBox);
    for (const dx of [-0.1, 0.1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 6, 14), mats.headMat);
      ring.position.set(sx + dx, 0.68, -2.23);
      ring.rotation.y = sideSign * -0.22;
      group.add(ring);
    }

    // Iconic M twin-stalk aerodynamic mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.15), mats.carbonMat);
    mirror.position.set(sideSign * 0.96, 0.92, -0.48);
    group.add(mirror);

    // Lower M carbon side skirts
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 2.38), mats.carbonMat);
    skirt.position.set(sideSign * 0.91, 0.15, 0);
    group.add(skirt);

    // L-shaped BMW sculpted crimson taillights
    const tOuter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.095, 0.045), mats.brakeLightMat);
    tOuter.position.set(sideSign * 0.62, 0.84, 2.355);
    group.add(tOuter);
  }

  // Trunk-lid carbon M Performance lip spoiler
  const trunkLip = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.14), mats.carbonMat);
  trunkLip.position.set(0, 0.925, 2.26);
  group.add(trunkLip);

  // Rear diffuser + quad angled BMW M exhausts
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.28), mats.carbonMat);
  diffuser.position.set(0, 0.29, 2.28);
  group.add(diffuser);

  const rev = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.03), mats.reverseLightMat);
  rev.position.set(0, 0.84, 2.36);
  group.add(rev);

  const exhaustGlowMats: THREE.MeshBasicMaterial[] = [];
  const exhaustFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.055, 0.68, 12);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.34);

  for (const ex of [-0.52, -0.36, 0.36, 0.52]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 12), mats.titaniumMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.26, 2.38);
    group.add(pipe);
    const gm = new THREE.MeshBasicMaterial({ color: '#ff5c1a' });
    exhaustGlowMats.push(gm);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.04, 10), gm);
    core.position.set(ex, 0.26, 2.472);
    group.add(core);
  }
  for (const fx of [-0.44, 0.44]) {
    const fMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(flameGeo, fMat);
    flame.position.set(fx, 0.26, 2.46);
    group.add(flame);
    exhaustFlames.push(flame);
  }

  addWheelWells(group, [[-0.76, -1.42], [0.76, -1.42], [-0.78, 1.4], [0.78, 1.4]], 0.35, 0.34, 0.16, mats.wellMat);
  const steeringWheel = addInterior(group, mats, 0.85, -0.4, 0.88, 0.16, -0.32, 0.93, -0.22, '#f59e0b');

  return { group, steeringWheel, exhaustGlowMats, exhaustFlames };
}

/**
 * 3. Peugeot 207 GT — compact nimble European hatchback
 * Short stubby wheelbase, steep bubbly hatchback roof, wide grinning lower bumper grille,
 * swept-back teardrop headlights, rear hatch roof spoiler, stacked ruby taillights.
 */
export function buildPeugeot207(mats: CarMaterialSet): CarBodyBuildResult {
  const group = new THREE.Group();

  const stations: LoftStation[] = [
    { z: -2.02, wBot: 0.62, wMid: 0.72, wShoulder: 0.66, wDeck: 0.54, yBot: 0.14, yMid: 0.36, yBelt: 0.60, yCrown: 0.62 },
    { z: -1.78, wBot: 0.78, wMid: 0.86, wShoulder: 0.80, wDeck: 0.68, yBot: 0.14, yMid: 0.44, yBelt: 0.72, yCrown: 0.74 },
    { z: -1.26, wBot: 0.83, wMid: 0.90, wShoulder: 0.84, wDeck: 0.74, yBot: 0.14, yMid: 0.48, yBelt: 0.83, yCrown: 0.83 },
    { z: -0.68, wBot: 0.83, wMid: 0.88, wShoulder: 0.84, wDeck: 0.76, yBot: 0.14, yMid: 0.48, yBelt: 0.89, yCrown: 0.90 },
    { z: 0.15, wBot: 0.84, wMid: 0.89, wShoulder: 0.85, wDeck: 0.76, yBot: 0.14, yMid: 0.49, yBelt: 0.92, yCrown: 0.92 },
    { z: 0.96, wBot: 0.84, wMid: 0.90, wShoulder: 0.86, wDeck: 0.76, yBot: 0.14, yMid: 0.51, yBelt: 0.96, yCrown: 0.95 },
    { z: 1.56, wBot: 0.82, wMid: 0.89, wShoulder: 0.84, wDeck: 0.72, yBot: 0.17, yMid: 0.52, yBelt: 0.97, yCrown: 0.96 },
    { z: 1.98, wBot: 0.74, wMid: 0.83, wShoulder: 0.76, wDeck: 0.66, yBot: 0.24, yMid: 0.54, yBelt: 0.92, yCrown: 0.91 },
  ];

  const body = new THREE.Mesh(buildLoftedHull(stations, 0.34, -2.06, 0.58, 2.01), mats.bodyPaintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Bubbly tall French hatchback greenhouse dipping abruptly at rear hatch
  const canopy = new THREE.Mesh(
    buildLoftedCanopy([
      { z: -0.92, wBase: 0.75, wTop: 0.64, yBase: 0.86, yTop: 0.88 },
      { z: -0.45, wBase: 0.76, wTop: 0.63, yBase: 0.9, yTop: 1.32 },
      { z: 0.16, wBase: 0.76, wTop: 0.63, yBase: 0.92, yTop: 1.46 },
      { z: 0.88, wBase: 0.76, wTop: 0.62, yBase: 0.95, yTop: 1.46 },
      { z: 1.52, wBase: 0.73, wTop: 0.59, yBase: 0.96, yTop: 1.38 },
      { z: 1.88, wBase: 0.67, wTop: 0.55, yBase: 0.95, yTop: 0.98 },
    ]),
    mats.glassMat,
  );
  canopy.castShadow = true;
  group.add(canopy);

  // Body-colored hatchback roof cap + sporty GT rear hatch spoiler
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.055, 1.84), mats.bodyPaintMat);
  roof.position.set(0, 1.45, 0.64);
  group.add(roof);

  const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.24), mats.bodyPaintMat);
  roofSpoiler.position.set(0, 1.425, 1.66);
  roofSpoiler.rotation.x = 0.16;
  group.add(roofSpoiler);

  // Iconic Peugeot 207 grinning wide lower bumper grille with horizontal chrome bar
  const bigGrille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.09), mats.trimDarkMat);
  bigGrille.position.set(0, 0.34, -1.99);
  group.add(bigGrille);

  const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.035, 0.05), mats.chromeMat);
  chromeBar.position.set(0, 0.34, -2.035);
  group.add(chromeBar);

  // Large iconic swept-back teardrop Peugeot headlights wrapping up fenders
  for (const sx of [-0.59, 0.59]) {
    const sideSign = sx > 0 ? 1 : -1;
    const hMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.44), mats.headMat);
    hMesh.position.set(sx, 0.69, -1.7);
    hMesh.rotation.x = 0.36;
    hMesh.rotation.y = sideSign * -0.22;
    group.add(hMesh);

    // Recessed round chrome fog light pods
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), mats.headMat);
    fog.rotation.x = Math.PI / 2;
    fog.position.set(sx * 1.12, 0.32, -1.96);
    group.add(fog);

    // Black protective hatch door moldings
    const molding = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 1.55), mats.trimDarkMat);
    molding.position.set(sideSign * 0.895, 0.5, 0.04);
    group.add(molding);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.14), mats.bodyPaintMat);
    mirror.position.set(sideSign * 0.9, 0.96, -0.5);
    group.add(mirror);

    // Ruby-red vertical hatch boomerang taillights
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.08), mats.brakeLightMat);
    tail.position.set(sideSign * 0.64, 0.88, 1.945);
    tail.rotation.z = sideSign * 0.1;
    group.add(tail);
  }

  // Rear hatch wiper arm + chrome reverse bar + twin sporty hatch exhaust
  const rev = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.03), mats.reverseLightMat);
  rev.position.set(0, 0.54, 2.0);
  group.add(rev);

  const exhaustGlowMats: THREE.MeshBasicMaterial[] = [];
  const exhaustFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.048, 0.58, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.29);

  for (const ex of [-0.46, -0.34]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 12), mats.titaniumMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.24, 1.99);
    group.add(pipe);
    const gm = new THREE.MeshBasicMaterial({ color: '#ff5c1a' });
    exhaustGlowMats.push(gm);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), gm);
    core.position.set(ex, 0.24, 2.072);
    group.add(core);
  }
  const fMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flame = new THREE.Mesh(flameGeo, fMat);
  flame.position.set(-0.4, 0.24, 2.06);
  group.add(flame);
  exhaustFlames.push(flame);

  addWheelWells(group, [[-0.7, -1.26], [0.7, -1.26], [-0.7, 1.25], [0.7, 1.25]], 0.32, 0.31, 0.15, mats.wellMat);
  const steeringWheel = addInterior(group, mats, 0.88, -0.42, 0.94, 0.18, -0.28, 0.96, -0.22, '#ef4444');

  return { group, steeringWheel, exhaustGlowMats, exhaustFlames };
}

/**
 * 4. Toyota Land Cruiser Prado TXL — commanding tall rugged 4x4 SUV
 * High ground clearance, boxy upright cabin, iconic chrome vertical-slat grille,
 * silver roof rails, running-board side steps, full-size tailgate-mounted spare tire!
 */
export function buildToyotaPrado(mats: CarMaterialSet): CarBodyBuildResult {
  const group = new THREE.Group();

  const stations: LoftStation[] = [
    { z: -2.36, wBot: 0.78, wMid: 0.86, wShoulder: 0.82, wDeck: 0.72, yBot: 0.36, yMid: 0.68, yBelt: 1.02, yCrown: 1.04 },
    { z: -2.02, wBot: 0.86, wMid: 0.96, wShoulder: 0.92, wDeck: 0.82, yBot: 0.34, yMid: 0.72, yBelt: 1.08, yCrown: 1.12 },
    { z: -1.42, wBot: 0.88, wMid: 0.99, wShoulder: 0.94, wDeck: 0.85, yBot: 0.34, yMid: 0.75, yBelt: 1.14, yCrown: 1.15 },
    { z: -0.76, wBot: 0.88, wMid: 0.96, wShoulder: 0.92, wDeck: 0.85, yBot: 0.34, yMid: 0.75, yBelt: 1.18, yCrown: 1.18 },
    { z: 0.35, wBot: 0.88, wMid: 0.96, wShoulder: 0.92, wDeck: 0.85, yBot: 0.34, yMid: 0.75, yBelt: 1.19, yCrown: 1.19 },
    { z: 1.40, wBot: 0.88, wMid: 0.99, wShoulder: 0.94, wDeck: 0.85, yBot: 0.34, yMid: 0.76, yBelt: 1.19, yCrown: 1.19 },
    { z: 2.24, wBot: 0.84, wMid: 0.94, wShoulder: 0.90, wDeck: 0.82, yBot: 0.38, yMid: 0.76, yBelt: 1.17, yCrown: 1.17 },
  ];

  const body = new THREE.Mesh(buildLoftedHull(stations, 0.72, -2.38, 0.78, 2.26), mats.bodyPaintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Tall commanding boxy SUV greenhouse
  const canopy = new THREE.Mesh(
    buildLoftedCanopy([
      { z: -0.82, wBase: 0.84, wTop: 0.76, yBase: 1.15, yTop: 1.18 },
      { z: -0.45, wBase: 0.84, wTop: 0.74, yBase: 1.18, yTop: 1.82 },
      { z: 0.25, wBase: 0.84, wTop: 0.74, yBase: 1.19, yTop: 1.86 },
      { z: 1.35, wBase: 0.84, wTop: 0.74, yBase: 1.19, yTop: 1.86 },
      { z: 2.02, wBase: 0.82, wTop: 0.72, yBase: 1.18, yTop: 1.82 },
      { z: 2.22, wBase: 0.80, wTop: 0.70, yBase: 1.17, yTop: 1.2 },
    ]),
    mats.glassMat,
  );
  canopy.castShadow = true;
  group.add(canopy);

  // Solid painted SUV roof panel + twin silver roof rails
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 2.58), mats.bodyPaintMat);
  roof.position.set(0, 1.86, 0.82);
  roof.castShadow = true;
  group.add(roof);

  for (const sx of [-0.66, 0.66]) {
    const sideSign = sx > 0 ? 1 : -1;
    // Roof rail bars
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 2.15), mats.chromeMat);
    rail.position.set(sx, 1.94, 0.86);
    group.add(rail);
    for (const rz of [-0.08, 0.88, 1.82]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.09), mats.trimDarkMat);
      foot.position.set(sx, 1.895, rz);
      group.add(foot);
    }

    // Rugged running-board side steps
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 1.95), mats.trimDarkMat);
    step.position.set(sideSign * 0.94, 0.34, 0);
    group.add(step);

    // Tall SUV side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.14), mats.chromeMat);
    mirror.position.set(sideSign * 1.0, 1.28, -0.56);
    group.add(mirror);

    // Squared-off Prado LED headlamps
    const hMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.12), mats.headMat);
    hMesh.position.set(sideSign * 0.68, 0.96, -2.31);
    group.add(hMesh);

    // Round lower fog lamps
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 12), mats.headMat);
    fog.rotation.x = Math.PI / 2;
    fog.position.set(sideSign * 0.68, 0.54, -2.34);
    group.add(fog);

    // Iconic tall vertical Prado rear taillights
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.09), mats.brakeLightMat);
    tail.position.set(sideSign * 0.78, 1.08, 2.25);
    group.add(tail);
  }

  // Iconic bold Prado vertical-slat chrome grille!
  const grilleBack = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 0.07), mats.trimDarkMat);
  grilleBack.position.set(0, 0.94, -2.34);
  group.add(grilleBack);
  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.42, 0.03), mats.chromeMat);
  grilleFrame.position.set(0, 0.94, -2.33);
  group.add(grilleFrame);
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.06), mats.chromeMat);
    slat.position.set(i * 0.17, 0.94, -2.365);
    group.add(slat);
  }

  // Rugged front & rear silver bash/skid plates
  const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.18, 0.18), mats.titaniumMat);
  frontSkid.position.set(0, 0.4, -2.32);
  frontSkid.rotation.x = -0.22;
  group.add(frontSkid);

  const rearSkid = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.18, 0.18), mats.titaniumMat);
  rearSkid.position.set(0, 0.42, 2.22);
  rearSkid.rotation.x = 0.2;
  group.add(rearSkid);

  // Iconic full-size rear tailgate-mounted spare tire + painted hard shell cover!
  const tireMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.85, metalness: 0.05 });
  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.28, 22), tireMat);
  spareTire.rotation.x = Math.PI / 2;
  spareTire.position.set(0.08, 1.04, 2.38);
  spareTire.castShadow = true;
  group.add(spareTire);

  const spareCover = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.39, 0.06, 22), mats.bodyPaintMat);
  spareCover.rotation.x = Math.PI / 2;
  spareCover.position.set(0.08, 1.04, 2.52);
  group.add(spareCover);

  const rev = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.03), mats.reverseLightMat);
  rev.position.set(-0.56, 0.68, 2.26);
  group.add(rev);

  // Rear high SUV roof spoiler
  const rearSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.2), mats.bodyPaintMat);
  rearSpoiler.position.set(0, 1.855, 2.15);
  group.add(rearSpoiler);

  const exhaustGlowMats: THREE.MeshBasicMaterial[] = [];
  const exhaustFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.055, 0.62, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.31);

  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 12), mats.titaniumMat);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0.56, 0.38, 2.26);
  group.add(pipe);
  const gm = new THREE.MeshBasicMaterial({ color: '#ff5c1a' });
  exhaustGlowMats.push(gm);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.042, 10), gm);
  core.position.set(0.56, 0.38, 2.362);
  group.add(core);

  const fMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flame = new THREE.Mesh(flameGeo, fMat);
  flame.position.set(0.56, 0.38, 2.35);
  group.add(flame);
  exhaustFlames.push(flame);

  addWheelWells(group, [[-0.76, -1.42], [0.76, -1.42], [-0.76, 1.4], [0.76, 1.4]], 0.44, 0.4, 0.18, mats.wellMat);
  const steeringWheel = addInterior(group, mats, 1.18, -0.45, 1.24, 0.16, -0.34, 1.26, -0.22, '#f59e0b');

  return { group, steeringWheel, exhaustGlowMats, exhaustFlames };
}
