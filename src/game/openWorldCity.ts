import * as THREE from 'three';
import {
  createAsphaltTextures,
  createBillboardTexture,
  createBuildingFacadeSet,
  createConcreteTextures,
  createContactShadowTexture,
  createGlowSpriteTexture,
} from './textures.ts';
import { buildFastbackCanopyGeometry, buildSculptedBodyGeometry } from './carModel.ts';
import { buildSleekTrafficMesh, createSharedVehicleGeometries, SleekVehicleKind } from './vehicleMeshes.ts';
import { createPedestrianCrowd } from './pedestrians.ts';
import { testOBBOverlap, makeOBB } from './collision.ts';

export const CITY_BLOCK_STEP = 104;   // center-to-center spacing of intersections
export const CITY_AVENUE_WIDTH = 20;  // wide multi-lane avenues
export const CITY_SIDEWALK_WIDTH = 5.4;
export const CITY_CHUNK_RADIUS = 2;   // 5×5 streaming active neighborhood (25 blocks recycled infinitely!)

export interface CityBlockAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CityTrafficCar {
  group: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  roadCoord: number;
  speedMs: number;
  baseSpeedMs: number;
  halfWidth: number;
  halfLength: number;
  tailLightMat: THREE.MeshBasicMaterial;
  lastTurnNodeKey: string;
  nearMissed: boolean;
}

interface CityChunk {
  gx: number;
  gz: number;
  group: THREE.Group;
  towers: THREE.Mesh[];
  ledges: THREE.Mesh[];
  antennas: THREE.Mesh[];
  beacons: THREE.Mesh[];
  storefronts: THREE.Mesh[];
  board: THREE.Mesh;
  lamps: Array<{ bulb: THREE.Mesh; halo: THREE.Sprite }>;
  bridge: THREE.Group;
}

export interface OpenWorldCity {
  group: THREE.Group;
  roadMesh: THREE.Mesh;
  blockColliders: CityBlockAABB[];
  trafficCars: CityTrafficCar[];
  updatePlanarReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
  ) => void;
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    onNearMiss: () => void,
  ) => void;
  resetTraffic: () => void;
  dispose: () => void;
}

function createStorefrontTexture(title: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090f1a';
  ctx.fillRect(0, 0, w, h);

  const winGrad = ctx.createLinearGradient(0, 68, 0, h);
  winGrad.addColorStop(0, `${accent}55`);
  winGrad.addColorStop(1, 'rgba(255, 214, 150, 0.25)');
  ctx.fillStyle = winGrad;
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(20 + i * 122, 74, 106, 72);
  }

  ctx.fillStyle = accent;
  ctx.fillRect(0, 58, w, 6);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 36px "Chakra Petch", sans-serif';
  ctx.fillText(title, w / 2, 32);

  ctx.fillStyle = accent;
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, w / 2, 112);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRNG(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashGrid(gx: number, gz: number, salt: number): number {
  let h = Math.imul(gx, 374761393) ^ Math.imul(gz, 668265263) ^ Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createOpenWorldCity(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): OpenWorldCity {
  const group = new THREE.Group();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const rng = createRNG(88421);

  const blockColliders: CityBlockAABB[] = [];
  const reflectionEnabled = !isSoftwareGl;
  const reflectionTarget = reflectionEnabled
    ? new THREE.WebGLRenderTarget(512, 288, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      })
    : null;
  const reflectionCamera = reflectionEnabled ? new THREE.PerspectiveCamera() : null;
  const mirrorMatrix = new THREE.Matrix4();

  // 1. Massive Continuous Wet Asphalt Plane that seamlessly follows player forever (zero seams!)
  const asphaltTex = createAsphaltTextures(maxAniso);
  const worldSpan = 624; // 6 × CITY_BLOCK_STEP
  const repeatTiles = 30;
  asphaltTex.map.repeat.set(repeatTiles, repeatTiles);
  asphaltTex.normalMap.repeat.set(repeatTiles, repeatTiles);
  asphaltTex.roughnessMap.repeat.set(repeatTiles, repeatTiles);
  asphaltTex.puddleMask.repeat.set(repeatTiles, repeatTiles);

  const roadMat = new THREE.MeshPhysicalMaterial({
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.55,
  });

  const shaderUniforms = {
    uReflectionTex: { value: reflectionTarget?.texture ?? null },
    uMirrorMatrix: { value: mirrorMatrix },
    uPuddleMask: { value: asphaltTex.puddleMask },
    uPuddleRepeat: { value: new THREE.Vector2(repeatTiles, repeatTiles) },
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
          varying vec3 vCityWorldPos;
          varying vec2 vCityUvRaw;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vec4 cWp = modelMatrix * vec4(transformed, 1.0);
          vCityWorldPos = cWp.xyz;
          vReflCoord = uMirrorMatrix * cWp;
          vCityUvRaw = uv;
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
          varying vec3 vCityWorldPos;
          varying vec2 vCityUvRaw;
          `,
        )
        .replace(
          '#include <dithering_fragment>',
          `
          if (uHasPlanar > 0.5 && vReflCoord.w > 0.001) {
            vec2 rUv = vReflCoord.xy / vReflCoord.w;
            rUv = clamp(rUv, vec2(0.002), vec2(0.998));
            float puddle = texture2D(uPuddleMask, vCityUvRaw * uPuddleRepeat).r;
            float distAmt = mix(0.012, 0.0015, puddle);
            float micro = sin(vCityWorldPos.x * 4.5 + vCityWorldPos.z * 3.1) * 0.5 +
                          cos(vCityWorldPos.x * 11.2 - vCityWorldPos.z * 7.8) * 0.5;
            rUv += vec2(micro * distAmt, micro * distAmt * 0.6);
            vec3 reflCol = texture2D(uReflectionTex, clamp(rUv, vec2(0.002), vec2(0.998))).rgb;
            vec3 viewDirW = normalize(cameraPosition - vCityWorldPos);
            float fresnel = pow(1.0 - clamp(viewDirW.y, 0.0, 1.0), 3.0) * 0.85 + 0.15;
            float blendAmt = clamp(fresnel * mix(0.26, 0.72, puddle), 0.0, 0.68);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.68 + reflCol * 1.15, blendAmt);
          }
          #include <dithering_fragment>
          `,
        );
    };
  }

  const roadGeo = new THREE.PlaneGeometry(worldSpan, worldSpan);
  roadGeo.rotateX(-Math.PI / 2);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'CityWetGround';
  group.add(roadMesh);

  // Dark horizon ground skirt following player infinitely
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(2800, 2800),
    new THREE.MeshStandardMaterial({ color: '#05080f', roughness: 0.96 }),
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.18;
  group.add(outerGround);

  // 2. Shared Geometries & Materials for Streaming City Block Chunks (ultra-lean draw states!)
  const blockSpan = CITY_BLOCK_STEP - CITY_AVENUE_WIDTH; // 84m
  const innerHalf = blockSpan * 0.5 - CITY_SIDEWALK_WIDTH; // 36.6m

  const concreteTex = createConcreteTextures(maxAniso);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    normalMap: concreteTex.normalMap,
    roughnessMap: concreteTex.roughnessMap,
    roughness: 0.85,
    metalness: 0.06,
  });

  const facadeA = createBuildingFacadeSet(maxAniso, 311);
  const facadeB = createBuildingFacadeSet(maxAniso, 419);
  const bldgMatA = new THREE.MeshStandardMaterial({
    map: facadeA.map,
    emissive: new THREE.Color('#fff7e6'),
    emissiveMap: facadeA.emissiveMap,
    emissiveIntensity: 2.2,
    roughnessMap: facadeA.roughnessMap,
    roughness: 0.85,
    metalness: 0.4,
  });
  const bldgMatB = new THREE.MeshStandardMaterial({
    map: facadeB.map,
    emissive: new THREE.Color('#eef7ff'),
    emissiveMap: facadeB.emissiveMap,
    emissiveIntensity: 2.35,
    roughnessMap: facadeB.roughnessMap,
    roughness: 0.82,
    metalness: 0.45,
  });

  const ledgeMat = new THREE.MeshStandardMaterial({ color: '#111722', roughness: 0.72, metalness: 0.38 });
  const antMat = new THREE.MeshStandardMaterial({ color: '#3a4659', roughness: 0.42, metalness: 0.85 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff2b3a' });

  const storefrontMats = [
    new THREE.MeshBasicMaterial({ map: createStorefrontTexture('NOCTURNE CAFE', 'OPEN 24 HOURS', '#f59e0b') }),
    new THREE.MeshBasicMaterial({ map: createStorefrontTexture('MIDNIGHT GARAGE', 'TUNING & PARTS', '#06b6d4') }),
    new THREE.MeshBasicMaterial({ map: createStorefrontTexture('ARCADE 09', 'NEON LOUNGE', '#f43f5e') }),
    new THREE.MeshBasicMaterial({ map: createStorefrontTexture('KINETIC CINEMA', 'LATE SHOWINGS', '#38bdf8') }),
  ];

  const billboardMats = [
    new THREE.MeshBasicMaterial({ map: createBillboardTexture('APEX', 'NIGHT DISTRICT', '#06b6d4', maxAniso, true), side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ map: createBillboardTexture('SHUTO', 'MIDNIGHT LOOP', '#f59e0b', maxAniso, true), side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ map: createBillboardTexture('METRO', 'OPEN ROADS', '#f43f5e', maxAniso, true), side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ map: createBillboardTexture('WANGAN', 'STREET CLUB', '#38bdf8', maxAniso, true), side: THREE.DoubleSide }),
  ];

  const lineWhiteMat = new THREE.MeshBasicMaterial({ color: '#e8eef5', polygonOffset: true, polygonOffsetFactor: -1 });
  const lineAmberMat = new THREE.MeshBasicMaterial({ color: '#ffb020', polygonOffset: true, polygonOffsetFactor: -1 });
  const glowTex = createGlowSpriteTexture();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#2b3445', metalness: 0.85, roughness: 0.4 });
  const lampWarmMat = new THREE.MeshBasicMaterial({ color: '#ffcf86' });
  const lampCoolMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });
  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#1b2434', metalness: 0.65, roughness: 0.45 });
  const bridgeGlowMat = new THREE.MeshBasicMaterial({ color: '#06b6d4' });

  // Shared unit base geometries recycled across every chunk!
  const padGeo = new THREE.BoxGeometry(blockSpan, 0.24, blockSpan);
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const antGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 6);
  const beaconGeo = new THREE.SphereGeometry(0.36, 6, 6);
  const storeGeo = new THREE.PlaneGeometry(1, 4.4);
  const boardGeo = new THREE.PlaneGeometry(4.2, 10.5);
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 8.8, 7);
  const bulbGeo = new THREE.BoxGeometry(0.85, 0.14, 0.36);
  const cwBarGeo = new THREE.PlaneGeometry(0.68, 3.2);
  cwBarGeo.rotateX(-Math.PI / 2);
  const divZGeo = new THREE.PlaneGeometry(0.18, CITY_BLOCK_STEP - CITY_AVENUE_WIDTH - 8);
  divZGeo.rotateX(-Math.PI / 2);
  const divXGeo = new THREE.PlaneGeometry(CITY_BLOCK_STEP - CITY_AVENUE_WIDTH - 8, 0.18);
  divXGeo.rotateX(-Math.PI / 2);
  const bridgeDeckGeo = new THREE.BoxGeometry(CITY_AVENUE_WIDTH + 68, 1.4, 14);
  const bridgeGlowGeo = new THREE.BoxGeometry(CITY_AVENUE_WIDTH + 66, 0.22, 0.35);

  // Configure a reusable chunk to represent infinite city cell (gx, gz)
  const configureChunk = (ch: CityChunk, gx: number, gz: number) => {
    ch.gx = gx;
    ch.gz = gz;
    const cx = (gx + 0.5) * CITY_BLOCK_STEP;
    const cz = (gz + 0.5) * CITY_BLOCK_STEP;
    ch.group.position.set(cx, 0, cz);

    const distFromOrigin = Math.hypot(cx, cz);

    for (let q = 0; q < 4; q++) {
      const salt = q * 19 + 3;
      const r1 = hashGrid(gx, gz, salt);
      const r2 = hashGrid(gx, gz, salt + 1);
      const r3 = hashGrid(gx, gz, salt + 2);
      const r4 = hashGrid(gx, gz, salt + 3);

      const ox = q % 2 === 0 ? -innerHalf * 0.48 : innerHalf * 0.48;
      const oz = q < 2 ? -innerHalf * 0.48 : innerHalf * 0.48;
      const bw = innerHalf * (0.86 + r1 * 0.12);
      const bd = innerHalf * (0.86 + r2 * 0.12);
      const bh = 38 + r3 * 76 + (distFromOrigin < 220 ? 30 : r4 * 26);

      const tower = ch.towers[q];
      tower.scale.set(bw, bh, bd);
      tower.position.set(ox, bh * 0.5 + 0.24, oz);
      tower.material = (q + gx + gz) % 2 === 0 ? bldgMatA : bldgMatB;

      const ledgeH = 3.2 + r4 * 7.2;
      const topY = bh + 0.24;
      const ledge = ch.ledges[q];
      ledge.scale.set(bw * (0.58 + r1 * 0.22), ledgeH, bd * (0.58 + r2 * 0.22));
      ledge.position.set(ox, topY + ledgeH * 0.5, oz);

      const hasAnt = r3 > 0.28;
      const ant = ch.antennas[q];
      const beacon = ch.beacons[q];
      ant.visible = hasAnt;
      beacon.visible = hasAnt;
      if (hasAnt) {
        const antH = 9 + r4 * 19;
        const ax = ox + (r1 - 0.5) * bw * 0.25;
        const az = oz + (r2 - 0.5) * bd * 0.25;
        ant.scale.set(1, antH, 1);
        ant.position.set(ax, topY + ledgeH + antH * 0.5, az);
        beacon.position.set(ax, topY + ledgeH + antH + 0.25, az);
      }

      const sf = ch.storefronts[q];
      sf.scale.set(bw * 0.78, 1, 1);
      const faceZ = q < 2 ? -bd * 0.5 - 0.16 : bd * 0.5 + 0.16;
      sf.position.set(ox, 2.8, oz + faceZ);
      sf.rotation.y = q < 2 ? Math.PI : 0;
      sf.material = storefrontMats[Math.floor(r4 * storefrontMats.length) % storefrontMats.length];
    }

    // Billboard style per block
    ch.board.material = billboardMats[Math.abs(gx * 3 + gz) % billboardMats.length];

    // Alternate cool/warm streetlights per block
    for (let li = 0; li < ch.lamps.length; li++) {
      const isCool = (gx + gz + li) % 2 === 0;
      ch.lamps[li].bulb.material = isCool ? lampCoolMat : lampWarmMat;
      (ch.lamps[li].halo.material as THREE.SpriteMaterial).color.set(isCool ? '#bce6ff' : '#ffd08a');
    }

    // Occasional elevated landmark overpass spanning adjacent avenue
    ch.bridge.visible = Math.abs(gx % 3) === 0 && Math.abs(gz % 3) === 0;
  };

  const makeChunk = (gx: number, gz: number): CityChunk => {
    const cg = new THREE.Group();

    // Raised concrete sidewalk slab
    const slab = new THREE.Mesh(padGeo, sidewalkMat);
    slab.position.set(0, 0.12, 0);
    slab.receiveShadow = true;
    cg.add(slab);

    // Double amber center dividers + crosswalks on the block's -X and -Z bordering avenues
    const halfStep = CITY_BLOCK_STEP * 0.5;
    for (const off of [-0.28, 0.28]) {
      const dZ = new THREE.Mesh(divZGeo, lineAmberMat);
      dZ.position.set(-halfStep + off, 0.022, 0);
      const dX = new THREE.Mesh(divXGeo, lineAmberMat);
      dX.position.set(0, 0.022, -halfStep + off);
      cg.add(dZ, dX);
    }
    for (let b = -2.5; b <= 2.5; b += 1) {
      const cw1 = new THREE.Mesh(cwBarGeo, lineWhiteMat);
      cw1.position.set(-halfStep + b * 2.6, 0.02, -halfStep + CITY_AVENUE_WIDTH * 0.5 + 1.8);
      const cw2 = new THREE.Mesh(cwBarGeo, lineWhiteMat);
      cw2.rotation.y = Math.PI / 2;
      cw2.position.set(-halfStep + CITY_AVENUE_WIDTH * 0.5 + 1.8, 0.02, -halfStep + b * 2.6);
      cg.add(cw1, cw2);
    }

    const towers: THREE.Mesh[] = [];
    const ledges: THREE.Mesh[] = [];
    const antennas: THREE.Mesh[] = [];
    const beacons: THREE.Mesh[] = [];
    const storefronts: THREE.Mesh[] = [];

    for (let q = 0; q < 4; q++) {
      const tower = new THREE.Mesh(unitBoxGeo, bldgMatA);
      tower.receiveShadow = true;
      const ledge = new THREE.Mesh(unitBoxGeo, ledgeMat);
      const ant = new THREE.Mesh(antGeo, antMat);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      const sf = new THREE.Mesh(storeGeo, storefrontMats[0]);
      cg.add(tower, ledge, ant, beacon, sf);
      towers.push(tower);
      ledges.push(ledge);
      antennas.push(ant);
      beacons.push(beacon);
      storefronts.push(sf);
    }

    const board = new THREE.Mesh(boardGeo, billboardMats[0]);
    board.position.set(innerHalf * 0.9, 13.5, innerHalf * 0.9);
    board.rotation.y = Math.PI * 0.25;
    cg.add(board);

    const lamps: CityChunk['lamps'] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = sx * (blockSpan * 0.5 - 1.4);
        const lz = sz * (blockSpan * 0.5 - 1.4);
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(lx, 4.4, lz);
        const bulb = new THREE.Mesh(bulbGeo, lampWarmMat);
        bulb.position.set(lx - sx * 0.8, 8.85, lz);
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: '#ffd08a',
            transparent: true,
            opacity: 0.38,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        halo.position.set(lx - sx * 0.8, 8.65, lz);
        halo.scale.set(7.8, 7.8, 1);
        cg.add(pole, bulb, halo);
        lamps.push({ bulb, halo });
      }
    }

    const bridge = new THREE.Group();
    const bDeck = new THREE.Mesh(bridgeDeckGeo, bridgeMat);
    bDeck.position.set(-halfStep, 9.6, 0);
    const bGlow = new THREE.Mesh(bridgeGlowGeo, bridgeGlowMat);
    bGlow.position.set(-halfStep, 8.85, 7);
    bridge.add(bDeck, bGlow);
    cg.add(bridge);

    group.add(cg);
    const chunk: CityChunk = { gx, gz, group: cg, towers, ledges, antennas, beacons, storefronts, board, lamps, bridge };
    configureChunk(chunk, gx, gz);
    return chunk;
  };

  // Prebuild 5×5 streaming chunk pool (25 blocks recycled infinitely around player!)
  const chunks: CityChunk[] = [];
  for (let gx = -CITY_CHUNK_RADIUS; gx <= CITY_CHUNK_RADIUS; gx++) {
    for (let gz = -CITY_CHUNK_RADIUS; gz <= CITY_CHUNK_RADIUS; gz++) {
      chunks.push(makeChunk(gx, gz));
    }
  }

  let centerGx = 0;
  let centerGz = 0;

  const blockHalf = blockSpan * 0.5;
  const rebuildColliders = () => {
    blockColliders.length = 0;
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const cx = (ch.gx + 0.5) * CITY_BLOCK_STEP;
      const cz = (ch.gz + 0.5) * CITY_BLOCK_STEP;
      // Solid collider matches exact outer concrete sidewalk platform edge (protects both slab & corner light poles!)
      blockColliders.push({
        minX: cx - blockHalf,
        maxX: cx + blockHalf,
        minZ: cz - blockHalf,
        maxZ: cz + blockHalf,
      });
    }
  };
  rebuildColliders();

  // 3. Diverse Sculpted 3D Pedestrians (streaming endlessly across active chunks!)
  const avenueCoords = [-208, -104, 0, 104, 208];
  const pedestrianCrowd = createPedestrianCrowd(avenueCoords, rng, 56);
  group.add(pedestrianCrowd.group);

  // 4. Sleek Streaming City Traffic Cars (recycled smoothly around player in infinite grid)
  const shadowTex = createContactShadowTexture();
  const sportsBodyGeo = buildSculptedBodyGeometry();
  const sportsCanopyGeo = buildFastbackCanopyGeometry();
  const sharedGeos = createSharedVehicleGeometries(sportsBodyGeo, sportsCanopyGeo);
  const trafficColors = ['#222a36', '#394352', '#566070', '#1b2f45', '#541d25', '#1d352d', '#7c8796', '#141923'];
  const kinds: SleekVehicleKind[] = ['sedan', 'suv', 'sports'];

  const trafficCars: CityTrafficCar[] = [];
  const cityTrafficCount = 24;

  for (let i = 0; i < cityTrafficCount; i++) {
    const kind = kinds[i % kinds.length];
    const color = trafficColors[i % trafficColors.length];
    const mesh = buildSleekTrafficMesh(kind, color, sharedGeos, shadowTex);
    group.add(mesh.group);

    const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
    const dir: 1 | -1 = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
    const roadCoord = ((i % 5) - 2) * CITY_BLOCK_STEP;
    const laneOffset = 4.6;
    const startAlong = -160 + (i * 29) % 320;
    const pos =
      axis === 'z'
        ? new THREE.Vector3(roadCoord + dir * laneOffset, 0, startAlong)
        : new THREE.Vector3(startAlong, 0, roadCoord - dir * laneOffset);
    const yaw = axis === 'z' ? (dir === 1 ? Math.PI : 0) : (dir === 1 ? -Math.PI / 2 : Math.PI / 2);

    mesh.group.position.copy(pos);
    mesh.group.rotation.y = yaw;

    trafficCars.push({
      group: mesh.group,
      position: pos,
      yaw,
      axis,
      dir,
      roadCoord,
      speedMs: 11 + (i % 4) * 2.5,
      baseSpeedMs: 11 + (i % 4) * 2.5,
      halfWidth: mesh.halfW,
      halfLength: mesh.halfL,
      tailLightMat: mesh.tailLightMat,
      lastTurnNodeKey: '',
      nearMissed: false,
    });
  }

  const resetTraffic = () => {
    centerGx = 0;
    centerGz = 0;
    let ptr = 0;
    for (let gx = -CITY_CHUNK_RADIUS; gx <= CITY_CHUNK_RADIUS; gx++) {
      for (let gz = -CITY_CHUNK_RADIUS; gz <= CITY_CHUNK_RADIUS; gz++) {
        configureChunk(chunks[ptr++], gx, gz);
      }
    }
    rebuildColliders();
    roadMesh.position.set(0, 0, 0);
    outerGround.position.set(0, -0.18, 0);

    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const dir: 1 | -1 = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
      const roadCoord = ((i % 5) - 2) * CITY_BLOCK_STEP;
      tc.axis = axis;
      tc.dir = dir;
      tc.roadCoord = roadCoord;
      tc.speedMs = tc.baseSpeedMs;
      tc.lastTurnNodeKey = '';
      tc.nearMissed = false;
      const startAlong = -160 + (i * 29) % 320;
      if (axis === 'z') {
        tc.position.set(roadCoord + dir * 4.6, 0, startAlong);
        tc.yaw = dir === 1 ? Math.PI : 0;
      } else {
        tc.position.set(startAlong, 0, roadCoord - dir * 4.6);
        tc.yaw = dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      }
      tc.group.position.copy(tc.position);
      tc.group.rotation.y = tc.yaw;
    }
  };

  const _biasMatrix = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1,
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

  const streamRadius = CITY_BLOCK_STEP * 2.35;

  const update = (
    dt: number,
    playerPos: THREE.Vector3,
    playerSpeedMs: number,
    onNearMiss: () => void,
  ) => {
    // 1. Infinite Chunk Streaming: recycle out-of-range city blocks around player in ANY direction!
    const pGx = Math.floor(playerPos.x / CITY_BLOCK_STEP);
    const pGz = Math.floor(playerPos.z / CITY_BLOCK_STEP);
    if (pGx !== centerGx || pGz !== centerGz) {
      centerGx = pGx;
      centerGz = pGz;

      const occupied = new Set<string>();
      const outOfRange: CityChunk[] = [];
      for (const ch of chunks) {
        if (
          Math.abs(ch.gx - centerGx) <= CITY_CHUNK_RADIUS &&
          Math.abs(ch.gz - centerGz) <= CITY_CHUNK_RADIUS
        ) {
          occupied.add(`${ch.gx}_${ch.gz}`);
        } else {
          outOfRange.push(ch);
        }
      }

      let oPtr = 0;
      for (let gx = centerGx - CITY_CHUNK_RADIUS; gx <= centerGx + CITY_CHUNK_RADIUS; gx++) {
        for (let gz = centerGz - CITY_CHUNK_RADIUS; gz <= centerGz + CITY_CHUNK_RADIUS; gz++) {
          if (!occupied.has(`${gx}_${gz}`) && oPtr < outOfRange.length) {
            configureChunk(outOfRange[oPtr++], gx, gz);
          }
        }
      }
      rebuildColliders();

      // Snap continuous wet ground plane cleanly under player with matching UV offset so puddles never swim!
      const snapX = centerGx * CITY_BLOCK_STEP;
      const snapZ = centerGz * CITY_BLOCK_STEP;
      roadMesh.position.set(snapX, 0, snapZ);
      outerGround.position.set(snapX, -0.18, snapZ);
      const uvPerMeter = repeatTiles / worldSpan;
      const offX = (snapX * uvPerMeter) % 1;
      const offY = (-snapZ * uvPerMeter) % 1;
      asphaltTex.map.offset.set(offX, offY);
      asphaltTex.normalMap.offset.set(offX, offY);
      asphaltTex.roughnessMap.offset.set(offX, offY);
      asphaltTex.puddleMask.offset.set(offX, offY);
    }

    // 2. Update Streaming Diverse 3D Pedestrians on Sidewalks
    const sidewalkOffset = CITY_AVENUE_WIDTH * 0.5 + 2.4;
    pedestrianCrowd.update(dt, playerPos, sidewalkOffset, CITY_BLOCK_STEP);

    // 3. Update Autonomous Streaming City Traffic with intersection turns & solid OBB spacing
    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      let targetSpeed = tc.baseSpeedMs;
      let braking = false;

      // Recycle traffic cars that drift far behind into avenues around the player
      if (
        Math.abs(tc.position.x - playerPos.x) > streamRadius ||
        Math.abs(tc.position.z - playerPos.z) > streamRadius
      ) {
        const perp = tc.axis === 'z' ? playerPos.x : playerPos.z;
        const along = tc.axis === 'z' ? playerPos.z : playerPos.x;
        const baseNode = Math.round(perp / CITY_BLOCK_STEP);
        tc.roadCoord = (baseNode + ((i % 3) - 1)) * CITY_BLOCK_STEP;
        const spawnAlong = along + (i % 2 === 0 ? -1 : 1) * (120 + (i % 5) * 18);
        if (tc.axis === 'z') {
          tc.position.set(tc.roadCoord + tc.dir * 4.6, 0, spawnAlong);
        } else {
          tc.position.set(spawnAlong, 0, tc.roadCoord - tc.dir * 4.6);
        }
        tc.nearMissed = false;
      }

      for (let j = 0; j < trafficCars.length; j++) {
        if (i === j) continue;
        const other = trafficCars[j];
        const dx = other.position.x - tc.position.x;
        const dz = other.position.z - tc.position.z;
        const forwardDist = tc.axis === 'z' ? dz * tc.dir : dx * tc.dir;
        const latDist = tc.axis === 'z' ? Math.abs(dx) : Math.abs(dz);
        if (forwardDist > 0 && forwardDist < 14 && latDist < 3.4) {
          targetSpeed = forwardDist < 7.5 ? 0 : other.speedMs * 0.7;
          braking = true;
        }
      }

      const pdx = playerPos.x - tc.position.x;
      const pdz = playerPos.z - tc.position.z;
      const pFwd = tc.axis === 'z' ? pdz * tc.dir : pdx * tc.dir;
      const pLat = tc.axis === 'z' ? Math.abs(pdx) : Math.abs(pdz);
      if (pFwd > 0 && pFwd < 13 && pLat < 3.6) {
        targetSpeed = 0;
        braking = true;
      }

      tc.speedMs = THREE.MathUtils.damp(tc.speedMs, targetSpeed, braking ? 7 : 2.5, dt);

      if (tc.axis === 'z') tc.position.z += tc.dir * tc.speedMs * dt;
      else tc.position.x += tc.dir * tc.speedMs * dt;

      // Smooth intersection turns anywhere across the infinite city
      const along = tc.axis === 'z' ? tc.position.z : tc.position.x;
      const nearestNode = Math.round(along / CITY_BLOCK_STEP) * CITY_BLOCK_STEP;
      if (Math.abs(along - nearestNode) < 1.2) {
        const key = `${tc.axis}_${tc.roadCoord}_${nearestNode}`;
        if (tc.lastTurnNodeKey !== key) {
          tc.lastTurnNodeKey = key;
          if (Math.random() < 0.36) {
            const newAxis: 'x' | 'z' = tc.axis === 'z' ? 'x' : 'z';
            const newDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
            tc.axis = newAxis;
            tc.dir = newDir;
            tc.roadCoord = nearestNode;
            if (newAxis === 'z') tc.position.x = nearestNode + newDir * 4.6;
            else tc.position.z = nearestNode - newDir * 4.6;
          }
        }
      }

      const targetYaw =
        tc.axis === 'z' ? (tc.dir === 1 ? Math.PI : 0) : (tc.dir === 1 ? -Math.PI / 2 : Math.PI / 2);
      let diff = targetYaw - tc.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      tc.yaw += diff * Math.min(1, dt * 6);

      tc.group.position.copy(tc.position);
      tc.group.rotation.y = tc.yaw;
      tc.tailLightMat.color.set(braking ? '#ff384c' : '#e6192e');

      const distSq = pdx * pdx + pdz * pdz;
      if (distSq < 28 && distSq > 8 && playerSpeedMs > 24 && !tc.nearMissed) {
        tc.nearMissed = true;
        onNearMiss();
      } else if (distSq > 320) {
        tc.nearMissed = false;
      }
    }

    for (let i = 0; i < trafficCars.length; i++) {
      const a = trafficCars[i];
      for (let j = i + 1; j < trafficCars.length; j++) {
        const b = trafficCars[j];
        const res = testOBBOverlap(
          makeOBB(a.position.x, a.position.z, a.halfWidth, a.halfLength, a.yaw),
          makeOBB(b.position.x, b.position.z, b.halfWidth, b.halfLength, b.yaw),
        );
        if (res.collided) {
          a.position.x += res.nx * res.depth * 0.55;
          a.position.z += res.nz * res.depth * 0.55;
          b.position.x -= res.nx * res.depth * 0.55;
          b.position.z -= res.nz * res.depth * 0.55;
          a.speedMs *= 0.4;
          b.speedMs *= 0.4;
        }
      }
    }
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
    facadeA.map.dispose();
    facadeA.emissiveMap.dispose();
    facadeA.roughnessMap.dispose();
    facadeB.map.dispose();
    facadeB.emissiveMap.dispose();
    facadeB.roughnessMap.dispose();
    glowTex.dispose();
    shadowTex.dispose();
    sportsBodyGeo.dispose();
    sportsCanopyGeo.dispose();
    sharedGeos.dispose();
    padGeo.dispose();
    unitBoxGeo.dispose();
    antGeo.dispose();
    beaconGeo.dispose();
    storeGeo.dispose();
    boardGeo.dispose();
    poleGeo.dispose();
    bulbGeo.dispose();
    cwBarGeo.dispose();
    divZGeo.dispose();
    divXGeo.dispose();
    bridgeDeckGeo.dispose();
    bridgeGlowGeo.dispose();
    storefrontMats.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    billboardMats.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    group.remove(pedestrianCrowd.group);
    pedestrianCrowd.dispose();
    chunks.forEach((ch) =>
      ch.lamps.forEach((l) => (l.halo.material as THREE.SpriteMaterial).dispose()),
    );
  };

  return {
    group,
    roadMesh,
    blockColliders,
    trafficCars,
    updatePlanarReflection,
    update,
    resetTraffic,
    dispose,
  };
}
