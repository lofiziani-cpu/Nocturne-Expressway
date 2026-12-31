import * as THREE from 'three';
import {
  createAsphaltTextures,
  createBillboardTexture,
  createBuildingFacadeSet,
  createConcreteTextures,
  createGlowSpriteTexture,
  createGuardrailTextures,
} from './textures.ts';

export const ROAD_WIDTH = 18.4; // 4 wide highway lanes (4.6 m each)
export const LANE_CENTERS = [-6.5, -2.2, 2.2, 6.5];
export const HALF_DRIVE_WIDTH = ROAD_WIDTH * 0.5 - 1.25;

export interface TrackSample {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  u: number;
  distance: number;
}

export interface NightTrack {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  roadMesh: THREE.Mesh;
  totalLength: number;
  samples: TrackSample[];
  reflectionTarget: THREE.WebGLRenderTarget | null;
  reflectionCamera: THREE.PerspectiveCamera | null;
  updatePlanarReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
  ) => void;
  getNearestPointInfo: (
    pos: THREE.Vector3,
    hintIndex?: number,
  ) => { sample: TrackSample; index: number; lateral: number; distSq: number };
  sampleAtU: (u: number, outPos: THREE.Vector3, outTan: THREE.Vector3, outRight: THREE.Vector3) => void;
  dispose: () => void;
}

function createRNG(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates a sweeping, high-speed closed urban expressway loop on y = 0
 * so real planar reflections work accurately across the entire wet tarmac circuit.
 */
function buildHighwayCurve(): THREE.CatmullRomCurve3 {
  const controlPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -240),
    new THREE.Vector3(24, 0, -490),
    new THREE.Vector3(145, 0, -700),
    new THREE.Vector3(365, 0, -770),
    new THREE.Vector3(595, 0, -685),
    new THREE.Vector3(730, 0, -490),
    new THREE.Vector3(765, 0, -230),
    new THREE.Vector3(690, 0, 40),
    new THREE.Vector3(575, 0, 260),
    new THREE.Vector3(375, 0, 395),
    new THREE.Vector3(140, 0, 365),
    new THREE.Vector3(18, 0, 215),
  ];
  return new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
}

/**
 * Builds the flat continuous wet asphalt ribbon mesh matching the spline.
 */
function buildRoadGeometry(curve: THREE.CatmullRomCurve3, segments: number, width: number): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u % 1, pt);
    curve.getTangentAt(u % 1, tan).normalize();
    right.crossVectors(tan, up).normalize();

    const lx = pt.x - right.x * halfW;
    const lz = pt.z - right.z * halfW;
    const rx = pt.x + right.x * halfW;
    const rz = pt.z + right.z * halfW;

    positions.push(lx, 0, lz, rx, 0, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, u, 1, u);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds the outer dark wet ground plane & curb skirt extending beyond the city skyline
 * so the world never floats in an empty void.
 */
function buildGroundApron(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(4200, 4200);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: '#070a10',
    roughness: 0.92,
    metalness: 0.08,
  });
  const ground = new THREE.Mesh(geo, mat);
  ground.position.set(360, -0.35, -200);
  ground.receiveShadow = false;
  return ground;
}

export function createNightTrack(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): NightTrack {
  const group = new THREE.Group();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const rng = createRNG(2026);

  const curve = buildHighwayCurve();
  const totalLength = curve.getLength();
  const roadSegments = 480;

  // Pre-sample lookup ring for super-fast zero-GC nearest-track queries
  const sampleCount = 640;
  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < sampleCount; i++) {
    const u = i / sampleCount;
    const point = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({ point, tangent, right, u, distance: u * totalLength });
  }

  // Ground apron extending to horizon fog
  group.add(buildGroundApron());

  // 1. Wet Cracked Asphalt Road with Real Planar Reflections on GPU
  const asphaltTex = createAsphaltTextures(maxAniso);
  const repeatAlong = Math.round(totalLength / 32);
  asphaltTex.map.repeat.set(1, repeatAlong);
  asphaltTex.normalMap.repeat.set(1, repeatAlong);
  asphaltTex.roughnessMap.repeat.set(1, repeatAlong);
  asphaltTex.puddleMask.repeat.set(1, repeatAlong);

  // Planar mirror reflection setup (real-time reflection of lights, billboards, skyline & car!)
  const reflectionEnabled = !isSoftwareGl;
  const reflWidth = 640;
  const reflHeight = 360;
  const reflectionTarget = reflectionEnabled
    ? new THREE.WebGLRenderTarget(reflWidth, reflHeight, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      })
    : null;
  const reflectionCamera = reflectionEnabled ? new THREE.PerspectiveCamera() : null;
  const mirrorMatrix = new THREE.Matrix4();

  const roadMat = new THREE.MeshPhysicalMaterial({
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.65,
  });

  const shaderUniforms = {
    uReflectionTex: { value: reflectionTarget?.texture ?? null },
    uMirrorMatrix: { value: mirrorMatrix },
    uPuddleMask: { value: asphaltTex.puddleMask },
    uPuddleRepeat: { value: new THREE.Vector2(1, repeatAlong) },
    uHasPlanar: { value: reflectionEnabled ? 1.0 : 0.0 },
  };

  if (reflectionEnabled) {
    roadMat.onBeforeCompile = (shader) => {
      shader.uniforms.uReflectionTex = shaderUniforms.uReflectionTex;
      shader.uniforms.uMirrorMatrix = shaderUniforms.uMirrorMatrix;
      shader.uniforms.uPuddleMask = shaderUniforms.uPuddleMask;
      shader.uniforms.uPuddleRepeat = shaderUniforms.uPuddleRepeat;
      shader.uniforms.uHasPlanar = shaderUniforms.uHasPlanar;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `
          #include <common>
          uniform mat4 uMirrorMatrix;
          varying vec4 vReflCoord;
          varying vec3 vRoadWorldPos;
          varying vec2 vRoadUvRaw;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vec4 roadWp = modelMatrix * vec4(transformed, 1.0);
          vRoadWorldPos = roadWp.xyz;
          vReflCoord = uMirrorMatrix * roadWp;
          vRoadUvRaw = uv;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `
          #include <common>
          uniform sampler2D uReflectionTex;
          uniform sampler2D uPuddleMask;
          uniform vec2 uPuddleRepeat;
          uniform float uHasPlanar;
          varying vec4 vReflCoord;
          varying vec3 vRoadWorldPos;
          varying vec2 vRoadUvRaw;
          `,
        )
        .replace(
          '#include <dithering_fragment>',
          `
          if (uHasPlanar > 0.5 && vReflCoord.w > 0.001) {
            vec2 rUv = vReflCoord.xy / vReflCoord.w;
            rUv = clamp(rUv, vec2(0.002), vec2(0.998));

            float puddle = texture2D(uPuddleMask, vRoadUvRaw * uPuddleRepeat).r;
            // Subtle wet asphalt ripple distortion in rougher patches, razor-sharp in puddles
            float distAmt = mix(0.014, 0.0016, puddle);
            float micro = sin(vRoadWorldPos.x * 4.5 + vRoadWorldPos.z * 3.1) * 0.5 +
                          cos(vRoadWorldPos.x * 11.2 - vRoadWorldPos.z * 7.8) * 0.5;
            rUv.x += micro * distAmt;
            rUv.y += micro * distAmt * 0.6;

            vec3 reflCol = texture2D(uReflectionTex, clamp(rUv, vec2(0.002), vec2(0.998))).rgb;

            vec3 viewDirW = normalize(cameraPosition - vRoadWorldPos);
            float ndv = clamp(viewDirW.y, 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 3.0) * 0.85 + 0.15;
            float blendAmt = clamp(fresnel * mix(0.28, 0.78, puddle), 0.0, 0.72);

            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.65 + reflCol * 1.18, blendAmt);
          }
          #include <dithering_fragment>
          `,
        );
    };
  }

  const roadGeo = buildRoadGeometry(curve, roadSegments, ROAD_WIDTH);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'WetHighwayRoad';
  group.add(roadMesh);

  // Start / Finish luminous checkered gantry line decal
  const startLineMat = new THREE.MeshBasicMaterial({
    color: '#e2e8f0',
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const startPt = curve.getPointAt(0);
  const startTan = curve.getTangentAt(0).normalize();
  const startAngle = Math.atan2(-startTan.x, -startTan.z);
  const startStrip = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH - 1.2, 1.1), startLineMat);
  startStrip.rotation.x = -Math.PI / 2;
  startStrip.rotation.z = startAngle;
  startStrip.position.set(startPt.x, 0.018, startPt.z);
  group.add(startStrip);

  // 2. INSTANCED Concrete Jersey Barriers & Steel Guardrails along both sides
  const concreteTex = createConcreteTextures(maxAniso);
  const barrierMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    normalMap: concreteTex.normalMap,
    roughnessMap: concreteTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.06,
  });

  const railTex = createGuardrailTextures(maxAniso);
  const railMat = new THREE.MeshStandardMaterial({
    map: railTex.map,
    normalMap: railTex.normalMap,
    roughnessMap: railTex.roughnessMap,
    roughness: 0.42,
    metalness: 0.85,
  });

  const postMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.55,
    metalness: 0.8,
  });

  const barrierSegCount = 320;
  const barrierSegLen = totalLength / barrierSegCount;
  const barrierGeo = new THREE.BoxGeometry(0.58, 0.88, barrierSegLen + 0.25);
  const railGeo = new THREE.BoxGeometry(0.14, 0.34, barrierSegLen + 0.25);
  const postGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);

  const barriersInst = new THREE.InstancedMesh(barrierGeo, barrierMat, barrierSegCount * 2);
  const railsInst = new THREE.InstancedMesh(railGeo, railMat, barrierSegCount * 2);
  const postsInst = new THREE.InstancedMesh(postGeo, postMat, barrierSegCount * 2);
  barriersInst.castShadow = !isSoftwareGl;
  barriersInst.receiveShadow = true;
  railsInst.castShadow = false;
  railsInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();

  let bIdx = 0;
  for (let i = 0; i < barrierSegCount; i++) {
    const u = i / barrierSegCount;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const yaw = Math.atan2(tan.x, tan.z);

    for (const side of [-1, 1]) {
      const dist = ROAD_WIDTH * 0.5 + 0.35;
      dummy.position.set(pt.x + right.x * side * dist, 0.44, pt.z + right.z * side * dist);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barriersInst.setMatrixAt(bIdx, dummy.matrix);

      // Corrugated steel W-beam guardrail mounted slightly above outer concrete shoulder
      dummy.position.set(pt.x + right.x * side * (dist - 0.32), 1.04, pt.z + right.z * side * (dist - 0.32));
      dummy.updateMatrix();
      railsInst.setMatrixAt(bIdx, dummy.matrix);

      // Support post
      dummy.position.set(pt.x + right.x * side * (dist - 0.24), 0.72, pt.z + right.z * side * (dist - 0.24));
      dummy.updateMatrix();
      postsInst.setMatrixAt(bIdx, dummy.matrix);

      bIdx++;
    }
  }
  barriersInst.instanceMatrix.needsUpdate = true;
  railsInst.instanceMatrix.needsUpdate = true;
  postsInst.instanceMatrix.needsUpdate = true;
  barriersInst.computeBoundingSphere();
  railsInst.computeBoundingSphere();
  postsInst.computeBoundingSphere();
  group.add(barriersInst, railsInst, postsInst);

  // Subtle reflective road delineator cones/bollards along inner curves
  const coneCount = 80;
  const coneGeo = new THREE.ConeGeometry(0.18, 0.58, 12);
  const coneMat = new THREE.MeshStandardMaterial({
    color: '#ea580c',
    emissive: '#7c2d12',
    emissiveIntensity: 0.45,
    roughness: 0.45,
  });
  const conesInst = new THREE.InstancedMesh(coneGeo, coneMat, coneCount);
  for (let i = 0; i < coneCount; i++) {
    const u = ((i / coneCount) + 0.005) % 1;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const side = i % 2 === 0 ? -1 : 1;
    const dist = ROAD_WIDTH * 0.5 - 0.25;
    dummy.position.set(pt.x + right.x * side * dist, 0.29, pt.z + right.z * side * dist);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    conesInst.setMatrixAt(i, dummy.matrix);
  }
  conesInst.instanceMatrix.needsUpdate = true;
  conesInst.computeBoundingSphere();
  group.add(conesInst);

  // 3. INSTANCED Modern Highway Streetlamps + Glowing Emissive Heads & Halo Sprites
  const lampCount = 72;
  const poleMat = new THREE.MeshStandardMaterial({
    color: '#2d3748',
    metalness: 0.85,
    roughness: 0.38,
  });
  const bulbWarmMat = new THREE.MeshStandardMaterial({
    color: '#fff5e0',
    emissive: new THREE.Color('#ffbd63'),
    emissiveIntensity: 4.5,
    roughness: 0.2,
  });
  const bulbCoolMat = new THREE.MeshStandardMaterial({
    color: '#eef6ff',
    emissive: new THREE.Color('#a5dcff'),
    emissiveIntensity: 4.2,
    roughness: 0.2,
  });

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 10.5, 8);
  const armGeo = new THREE.BoxGeometry(3.4, 0.14, 0.16);
  const headGeo = new THREE.BoxGeometry(1.15, 0.12, 0.36);

  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const armsInst = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const headsWarmInst = new THREE.InstancedMesh(headGeo, bulbWarmMat, Math.ceil(lampCount / 2));
  const headsCoolInst = new THREE.InstancedMesh(headGeo, bulbCoolMat, Math.floor(lampCount / 2));

  const glowTex = createGlowSpriteTexture();
  let warmIdx = 0;
  let coolIdx = 0;
  const lampPositions: Array<{ pos: THREE.Vector3; isCool: boolean }> = [];

  for (let i = 0; i < lampCount; i++) {
    const u = i / lampCount;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const side = i % 2 === 0 ? -1 : 1;
    const yaw = Math.atan2(right.x, right.z);

    const poleX = pt.x + right.x * side * (ROAD_WIDTH * 0.5 + 1.05);
    const poleZ = pt.z + right.z * side * (ROAD_WIDTH * 0.5 + 1.05);

    dummy.position.set(poleX, 5.25, poleZ);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(i, dummy.matrix);

    const armX = poleX - right.x * side * 1.6;
    const armZ = poleZ - right.z * side * 1.6;
    dummy.position.set(armX, 10.4, armZ);
    dummy.rotation.set(0, Math.atan2(tan.x, tan.z) + Math.PI * 0.5, 0);
    dummy.updateMatrix();
    armsInst.setMatrixAt(i, dummy.matrix);

    const headX = poleX - right.x * side * 3.05;
    const headZ = poleZ - right.z * side * 3.05;
    dummy.position.set(headX, 10.28, headZ);
    dummy.updateMatrix();

    const isCool = i % 4 === 0 || i % 4 === 1;
    if (isCool && coolIdx < headsCoolInst.count) {
      headsCoolInst.setMatrixAt(coolIdx++, dummy.matrix);
    } else if (warmIdx < headsWarmInst.count) {
      headsWarmInst.setMatrixAt(warmIdx++, dummy.matrix);
    }

    lampPositions.push({ pos: new THREE.Vector3(headX, 10.1, headZ), isCool });

    // Subtle atmospheric haze glow halo sprite at each luminaire (cheap & stunning in wet reflections!)
    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: isCool ? '#bce6ff' : '#ffd08a',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(headX, 10.05, headZ);
    halo.scale.set(9.5, 9.5, 1);
    group.add(halo);
  }
  polesInst.instanceMatrix.needsUpdate = true;
  armsInst.instanceMatrix.needsUpdate = true;
  headsWarmInst.instanceMatrix.needsUpdate = true;
  headsCoolInst.instanceMatrix.needsUpdate = true;
  polesInst.computeBoundingSphere();
  armsInst.computeBoundingSphere();
  headsWarmInst.computeBoundingSphere();
  headsCoolInst.computeBoundingSphere();
  group.add(polesInst, armsInst, headsWarmInst, headsCoolInst);

  // Sparse real PointLights pooled along the road near player? Even better: place a couple along the start straight + let engine move 4 dynamic streetlamp pools with the player for zero extra draw overhead!
  // Plus emissive ground reflection pools painted subtly onto the asphalt isn't needed with planar mirror + dynamic lights!

  // 4. INSTANCED Urban Skyscrapers & Multi-Tier Skyline Buildings
  const facadeA = createBuildingFacadeSet(maxAniso, 101);
  const facadeB = createBuildingFacadeSet(maxAniso, 204);

  const bldgMatA = new THREE.MeshStandardMaterial({
    map: facadeA.map,
    emissive: new THREE.Color('#fff7e6'),
    emissiveMap: facadeA.emissiveMap,
    emissiveIntensity: 2.15,
    roughnessMap: facadeA.roughnessMap,
    roughness: 0.9,
    metalness: 0.45,
  });

  const bldgMatB = new THREE.MeshStandardMaterial({
    map: facadeB.map,
    emissive: new THREE.Color('#eef7ff'),
    emissiveMap: facadeB.emissiveMap,
    emissiveIntensity: 2.25,
    roughnessMap: facadeB.roughnessMap,
    roughness: 0.85,
    metalness: 0.5,
  });

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const crownBox = new THREE.BoxGeometry(0.68, 0.22, 0.68);
  const bldgCountA = 140;
  const bldgCountB = 140;

  const towersA = new THREE.InstancedMesh(unitBox, bldgMatA, bldgCountA);
  const towersB = new THREE.InstancedMesh(unitBox, bldgMatB, bldgCountB);
  const crownsInst = new THREE.InstancedMesh(
    crownBox,
    new THREE.MeshStandardMaterial({ color: '#0d131d', roughness: 0.6, metalness: 0.6 }),
    bldgCountA + bldgCountB,
  );

  // Rooftop aviation red warning beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
  const beaconGeo = new THREE.SphereGeometry(0.55, 8, 8);
  const beaconsInst = new THREE.InstancedMesh(beaconGeo, beaconMat, 80);

  let idxA = 0;
  let idxB = 0;
  let cIdx = 0;
  let beaconIdx = 0;
  const placedBuildings: Array<{ x: number; z: number; r: number }> = [];

  // Ensure buildings never clip the highway spline
  const isClearOfRoad = (cx: number, cz: number, minPad: number): boolean => {
    const padSq = minPad * minPad;
    for (let s = 0; s < sampleCount; s += 3) {
      const sp = samples[s].point;
      const dx = cx - sp.x;
      const dz = cz - sp.z;
      if (dx * dx + dz * dz < padSq) return false;
    }
    return true;
  };

  for (let i = 0; i < bldgCountA + bldgCountB; i++) {
    let bx = 0;
    let bz = 0;
    let bw = 20;
    let bd = 20;
    let bh = 60;
    let placed = false;

    for (let attempt = 0; attempt < 24; attempt++) {
      const u = rng();
      curve.getPointAt(u, pt);
      curve.getTangentAt(u, tan).normalize();
      right.crossVectors(tan, up).normalize();
      const side = rng() < 0.5 ? -1 : 1;
      const dist = 34 + rng() * 145;
      bx = pt.x + right.x * side * dist;
      bz = pt.z + right.z * side * dist;
      bw = 18 + rng() * 28;
      bd = 18 + rng() * 28;
      bh = dist > 75 ? 55 + rng() * 145 : 32 + rng() * 88;

      if (isClearOfRoad(bx, bz, Math.max(bw, bd) * 0.65 + ROAD_WIDTH * 0.72)) {
        let overlap = false;
        for (const p of placedBuildings) {
          const dx = bx - p.x;
          const dz = bz - p.z;
          const minD = p.r + Math.max(bw, bd) * 0.42;
          if (dx * dx + dz * dz < minD * minD) {
            overlap = true;
            break;
          }
        }
        if (!overlap) {
          placed = true;
          break;
        }
      }
    }

    if (!placed) continue;
    placedBuildings.push({ x: bx, z: bz, r: Math.max(bw, bd) * 0.45 });

    const yaw = Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.14;
    dummy.position.set(bx, bh * 0.5 - 0.5, bz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();

    const tint = new THREE.Color().setHSL(0.58 + (rng() - 0.5) * 0.08, 0.18, 0.78 + rng() * 0.22);
    if (i % 2 === 0 && idxA < bldgCountA) {
      towersA.setMatrixAt(idxA, dummy.matrix);
      towersA.setColorAt(idxA, tint);
      idxA++;
    } else if (idxB < bldgCountB) {
      towersB.setMatrixAt(idxB, dummy.matrix);
      towersB.setColorAt(idxB, tint);
      idxB++;
    }

    // Setback mechanical penthouse crown
    dummy.position.set(bx, bh - 0.5 + bh * 0.06, bz);
    dummy.scale.set(bw, Math.min(22, bh * 0.5), bd);
    dummy.updateMatrix();
    crownsInst.setMatrixAt(cIdx++, dummy.matrix);

    if (bh > 82 && beaconIdx < 80) {
      dummy.position.set(bx, bh + Math.min(22, bh * 0.5) * 0.15 + 1.4, bz);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      beaconsInst.setMatrixAt(beaconIdx++, dummy.matrix);
    }
  }
  towersA.count = idxA;
  towersB.count = idxB;
  crownsInst.count = cIdx;
  beaconsInst.count = beaconIdx;
  towersA.instanceMatrix.needsUpdate = true;
  towersB.instanceMatrix.needsUpdate = true;
  if (towersA.instanceColor) towersA.instanceColor.needsUpdate = true;
  if (towersB.instanceColor) towersB.instanceColor.needsUpdate = true;
  crownsInst.instanceMatrix.needsUpdate = true;
  beaconsInst.instanceMatrix.needsUpdate = true;
  towersA.computeBoundingSphere();
  towersB.computeBoundingSphere();
  crownsInst.computeBoundingSphere();
  beaconsInst.computeBoundingSphere();
  group.add(towersA, towersB, crownsInst, beaconsInst);

  // 5. INSTANCED Dark Wet Urban Trees lining outer expressway shoulders
  const treeCount = 120;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.4, 7);
  const canopyGeo = new THREE.DodecahedronGeometry(2.3, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#1b1613', roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#102218', roughness: 0.85, metalness: 0.05 });

  const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopiesInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  let tIdx = 0;
  for (let i = 0; i < treeCount; i++) {
    const u = ((i / treeCount) + rng() * 0.008) % 1;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const side = rng() < 0.5 ? -1 : 1;
    const dist = ROAD_WIDTH * 0.5 + 4.8 + rng() * 6.5;
    const tx = pt.x + right.x * side * dist;
    const tz = pt.z + right.z * side * dist;
    const s = 0.82 + rng() * 0.55;

    dummy.position.set(tx, 1.45 * s, tz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunksInst.setMatrixAt(tIdx, dummy.matrix);

    dummy.position.set(tx, 4.15 * s, tz);
    dummy.scale.set(s * (0.9 + rng() * 0.25), s * (0.85 + rng() * 0.35), s * (0.9 + rng() * 0.25));
    dummy.updateMatrix();
    canopiesInst.setMatrixAt(tIdx, dummy.matrix);
    canopiesInst.setColorAt(tIdx, new THREE.Color().setHSL(0.38, 0.26, 0.14 + rng() * 0.06));
    tIdx++;
  }
  trunksInst.count = tIdx;
  canopiesInst.count = tIdx;
  trunksInst.instanceMatrix.needsUpdate = true;
  canopiesInst.instanceMatrix.needsUpdate = true;
  if (canopiesInst.instanceColor) canopiesInst.instanceColor.needsUpdate = true;
  trunksInst.computeBoundingSphere();
  canopiesInst.computeBoundingSphere();
  group.add(trunksInst, canopiesInst);

  // 6. Glowing Overhead Highway Gantries & Neon Billboards (reflect gorgeously on wet road!)
  const billboardSpecs: Array<[string, string, string, boolean]> = [
    ['NOCTURNE', 'BAYSHORE EXPRESSWAY · 04', '#06b6d4', false],
    ['APEX GT', 'MIDNIGHT LOOP · 3.8 KM', '#f59e0b', false],
    ['WANGAN', 'SPEED LIMIT ∞ · SECTOR B', '#ef4444', false],
    ['KINETIC', 'NIGHT CIRCUIT · WET TRACK', '#38bdf8', false],
    ['SHUTO', 'EXPRESS SOUTH', '#f59e0b', true],
    ['TURBO', 'GARAGE 09', '#06b6d4', true],
    ['DRIFT', 'SECTOR 03', '#ef4444', true],
    ['METRO', 'SKYLINE BLVD', '#a855f7', true],
  ];

  const gantryMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.85, roughness: 0.42 });

  // Place 8 dramatic overhead steel highway sign gantries spanning all 4 lanes
  for (let i = 0; i < 8; i++) {
    const u = (i / 8 + 0.035) % 1;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const yaw = Math.atan2(-tan.x, -tan.z);

    const gantry = new THREE.Group();
    gantry.position.set(pt.x, 0, pt.z);
    gantry.rotation.y = yaw;

    const span = ROAD_WIDTH + 3.2;
    const pillarGeo = new THREE.BoxGeometry(0.65, 8.6, 0.65);
    const pL = new THREE.Mesh(pillarGeo, gantryMat);
    pL.position.set(-span * 0.5, 4.3, 0);
    const pR = pL.clone();
    pR.position.x = span * 0.5;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.62, 0.62), gantryMat);
    beam.position.set(0, 8.3, 0);
    gantry.add(pL, pR, beam);

    const spec = billboardSpecs[i % 4];
    const tex = createBillboardTexture(spec[0], spec[1], spec[2], maxAniso, false);
    const signMat = new THREE.MeshBasicMaterial({ map: tex });
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 3.6), signMat);
    signMesh.position.set(0, 8.5, 0.36);
    const signBack = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 3.6), signMat);
    signBack.position.set(0, 8.5, -0.36);
    signBack.rotation.y = Math.PI;
    gantry.add(signMesh, signBack);

    // Subtle colored road wash strip lights underneath gantry
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(span - 2.4, 0.14, 0.24),
      new THREE.MeshBasicMaterial({ color: spec[2] }),
    );
    strip.position.set(0, 7.9, 0);
    gantry.add(strip);

    group.add(gantry);
  }

  // Place 18 vertical roadside neon billboards for crisp lateral parallax & puddle reflections
  for (let i = 0; i < 18; i++) {
    const u = ((i / 18) + 0.018) % 1;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const side = i % 2 === 0 ? 1 : -1;
    const spec = billboardSpecs[4 + (i % 4)];
    const tex = createBillboardTexture(spec[0], spec[1], spec[2], maxAniso, true);
    const boardMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 11.2), boardMat);
    const bx = pt.x + right.x * side * (ROAD_WIDTH * 0.5 + 8.5);
    const bz = pt.z + right.z * side * (ROAD_WIDTH * 0.5 + 8.5);
    board.position.set(bx, 11.5, bz);
    board.rotation.y = Math.atan2(-tan.x, -tan.z);
    group.add(board);
  }

  // Real-time planar reflection pass (reflects entire night scene cleanly across y=0 wet asphalt)
  const _biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );
  const _mirrorLook = new THREE.Vector3();
  const _camForward = new THREE.Vector3();

  const updatePlanarReflection = (
    rend: THREE.WebGLRenderer,
    scn: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
  ) => {
    if (!reflectionTarget || !reflectionCamera) return;

    reflectionCamera.fov = mainCam.fov;
    reflectionCamera.aspect = mainCam.aspect;
    reflectionCamera.near = mainCam.near;
    reflectionCamera.far = mainCam.far;
    reflectionCamera.position.set(mainCam.position.x, -mainCam.position.y, mainCam.position.z);

    mainCam.getWorldDirection(_camForward);
    _mirrorLook.set(
      reflectionCamera.position.x + _camForward.x * 100,
      reflectionCamera.position.y - _camForward.y * 100,
      reflectionCamera.position.z + _camForward.z * 100,
    );
    reflectionCamera.up.set(0, 1, 0);
    reflectionCamera.lookAt(_mirrorLook);
    reflectionCamera.updateMatrixWorld();
    reflectionCamera.updateProjectionMatrix();

    mirrorMatrix.copy(_biasMatrix);
    mirrorMatrix.multiply(reflectionCamera.projectionMatrix);
    mirrorMatrix.multiply(reflectionCamera.matrixWorldInverse);

    roadMesh.visible = false;
    const prevTarget = rend.getRenderTarget();
    rend.setRenderTarget(reflectionTarget);
    rend.clear();
    rend.render(scn, reflectionCamera);
    rend.setRenderTarget(prevTarget);
    roadMesh.visible = true;
  };

  // Fast nearest-sample lookup along highway spline
  const getNearestPointInfo = (pos: THREE.Vector3, hintIndex?: number) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex !== undefined) {
      const window = 28;
      for (let offset = -window; offset <= window; offset++) {
        const idx = (hintIndex + offset + sampleCount) % sampleCount;
        const p = samples[idx].point;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > 1600) {
      for (let idx = 0; idx < sampleCount; idx++) {
        const p = samples[idx].point;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const sample = samples[bestIdx];
    const lateral =
      (pos.x - sample.point.x) * sample.right.x + (pos.z - sample.point.z) * sample.right.z;
    return { sample, index: bestIdx, lateral, distSq: bestDistSq };
  };

  const sampleAtU = (
    u: number,
    outPos: THREE.Vector3,
    outTan: THREE.Vector3,
    outRight: THREE.Vector3,
  ) => {
    const wrapped = ((u % 1) + 1) % 1;
    curve.getPointAt(wrapped, outPos);
    curve.getTangentAt(wrapped, outTan).normalize();
    outRight.crossVectors(outTan, up).normalize();
  };

  const dispose = () => {
    reflectionTarget?.dispose();
    asphaltTex.map.dispose();
    asphaltTex.normalMap.dispose();
    asphaltTex.roughnessMap.dispose();
    asphaltTex.puddleMask.dispose();
    concreteTex.map.dispose();
    concreteTex.normalMap.dispose();
    concreteTex.roughnessMap.dispose();
    railTex.map.dispose();
    railTex.normalMap.dispose();
    railTex.roughnessMap.dispose();
    facadeA.map.dispose();
    facadeA.emissiveMap.dispose();
    facadeA.roughnessMap.dispose();
    facadeB.map.dispose();
    facadeB.emissiveMap.dispose();
    facadeB.roughnessMap.dispose();
    glowTex.dispose();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
  };

  return {
    group,
    curve,
    roadMesh,
    totalLength,
    samples,
    reflectionTarget,
    reflectionCamera,
    updatePlanarReflection,
    getNearestPointInfo,
    sampleAtU,
    dispose,
  };
}
