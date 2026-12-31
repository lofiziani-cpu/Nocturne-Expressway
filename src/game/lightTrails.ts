import * as THREE from 'three';

interface TrailRibbon {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  points: Float32Array;
  posAttr: THREE.BufferAttribute;
  history: THREE.Vector3[];
  activeColor: THREE.Color;
}

const SEGMENTS = 14;

function createTrailMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: 0.0 },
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
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        // vUv.x goes from 0 (newest at taillight) to 1 (faded tail)
        float along = pow(max(0.0, 1.0 - vUv.x), 2.1);
        float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
        float core = pow(max(0.0, edge), 1.6);
        float alpha = along * core * uIntensity;
        gl_FragColor = vec4(uColor * (1.1 + along * 0.9), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createRibbon(colorHex: string, halfHeight: number): TrailRibbon {
  const vertCount = SEGMENTS * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let i = 0; i < SEGMENTS; i++) {
    const u = i / (SEGMENTS - 1);
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < SEGMENTS - 1) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = createTrailMaterial(colorHex);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;

  const history = Array.from({ length: SEGMENTS }, () => new THREE.Vector3(0, -100, 0));
  mesh.userData.halfHeight = halfHeight;
  return {
    mesh,
    mat,
    points: positions,
    posAttr,
    history,
    activeColor: new THREE.Color(colorHex),
  };
}

export interface LightTrailSystem {
  group: THREE.Group;
  setPlayerColor: (hex: string) => void;
  resetPlayer: (worldLeft: THREE.Vector3, worldRight: THREE.Vector3) => void;
  updatePlayer: (
    worldLeft: THREE.Vector3,
    worldRight: THREE.Vector3,
    speedKmh: number,
    nitroActive: boolean,
    braking: boolean,
  ) => void;
  updateStreakPair: (
    slot: number,
    worldLeft: THREE.Vector3,
    worldRight: THREE.Vector3,
    dirBackX: number,
    dirBackZ: number,
    length: number,
    intensity: number,
  ) => void;
  hideAllStreaks: () => void;
  dispose: () => void;
}

/**
 * Lightweight pooled additive red taillight trails for player car (real curved ribbon history)
 * plus stretched speed streaks for nearby traffic cars at high speed.
 */
export function createLightTrailSystem(maxTrafficStreaks = 10): LightTrailSystem {
  const group = new THREE.Group();

  // Player twin curved ribbon trails
  const pLeft = createRibbon('#ff1c2f', 0.056);
  const pRight = createRibbon('#ff1c2f', 0.056);
  group.add(pLeft.mesh, pRight.mesh);

  // Lightweight pooled straight quad streaks for fast traffic cars (single plane per taillight)
  const streakGeo = new THREE.PlaneGeometry(0.14, 1);
  streakGeo.rotateX(-Math.PI / 2);
  streakGeo.translate(0, 0, 0.5);
  const streakPairs: Array<{ l: THREE.Mesh; r: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  for (let i = 0; i < maxTrafficStreaks; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#ff1f33',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const l = new THREE.Mesh(streakGeo, mat);
    const r = new THREE.Mesh(streakGeo, mat);
    l.visible = false;
    r.visible = false;
    group.add(l, r);
    streakPairs.push({ l, r, mat });
  }

  const pushHistory = (ribbon: TrailRibbon, pt: THREE.Vector3) => {
    for (let i = SEGMENTS - 1; i > 0; i--) {
      ribbon.history[i].copy(ribbon.history[i - 1]);
    }
    ribbon.history[0].copy(pt);
    const hh = (ribbon.mesh.userData.halfHeight as number) ?? 0.08;
    const arr = ribbon.points;
    for (let i = 0; i < SEGMENTS; i++) {
      const p = ribbon.history[i];
      const base = i * 6;
      const taper = 1 - i / (SEGMENTS * 1.15);
      arr[base] = p.x;
      arr[base + 1] = p.y - hh * taper;
      arr[base + 2] = p.z;
      arr[base + 3] = p.x;
      arr[base + 4] = p.y + hh * taper;
      arr[base + 5] = p.z;
    }
    ribbon.posAttr.needsUpdate = true;
  };

  const resetPlayer = (worldLeft: THREE.Vector3, worldRight: THREE.Vector3) => {
    for (let i = 0; i < SEGMENTS; i++) {
      pLeft.history[i].copy(worldLeft);
      pRight.history[i].copy(worldRight);
    }
    pLeft.mat.uniforms.uIntensity.value = 0;
    pRight.mat.uniforms.uIntensity.value = 0;
  };

  const setPlayerColor = (hex: string) => {
    pLeft.mat.uniforms.uColor.value.set(hex);
    pRight.mat.uniforms.uColor.value.set(hex);
  };

  const updatePlayer = (
    worldLeft: THREE.Vector3,
    worldRight: THREE.Vector3,
    speedKmh: number,
    nitroActive: boolean,
    braking: boolean,
  ) => {
    pushHistory(pLeft, worldLeft);
    pushHistory(pRight, worldRight);
    const speedFade = THREE.MathUtils.smoothstep(speedKmh, 70, 225);
    const target = Math.min(0.76, speedFade * 0.44 + (nitroActive ? 0.28 : 0) + (braking ? 0.16 : 0));
    pLeft.mat.uniforms.uIntensity.value = target;
    pRight.mat.uniforms.uIntensity.value = target;
  };

  const updateStreakPair = (
    slot: number,
    worldLeft: THREE.Vector3,
    worldRight: THREE.Vector3,
    dirBackX: number,
    dirBackZ: number,
    length: number,
    intensity: number,
  ) => {
    if (slot < 0 || slot >= streakPairs.length) return;
    const pair = streakPairs[slot];
    if (intensity <= 0.02) {
      pair.l.visible = false;
      pair.r.visible = false;
      return;
    }
    const yaw = Math.atan2(dirBackX, dirBackZ);
    pair.mat.opacity = intensity;
    pair.l.visible = true;
    pair.r.visible = true;
    pair.l.position.copy(worldLeft);
    pair.l.rotation.y = yaw;
    pair.l.scale.set(1, 1, length);
    pair.r.position.copy(worldRight);
    pair.r.rotation.y = yaw;
    pair.r.scale.set(1, 1, length);
  };

  const hideAllStreaks = () => {
    for (let i = 0; i < streakPairs.length; i++) {
      streakPairs[i].l.visible = false;
      streakPairs[i].r.visible = false;
    }
  };

  const dispose = () => {
    pLeft.mesh.geometry.dispose();
    pLeft.mat.dispose();
    pRight.mesh.geometry.dispose();
    pRight.mat.dispose();
    streakGeo.dispose();
    streakPairs.forEach((p) => p.mat.dispose());
  };

  return {
    group,
    setPlayerColor,
    resetPlayer,
    updatePlayer,
    updateStreakPair,
    hideAllStreaks,
    dispose,
  };
}
