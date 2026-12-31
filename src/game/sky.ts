import * as THREE from 'three';

export interface NightSkySystem {
  group: THREE.Group;
  setAtmosphere: (zenith: THREE.Color, horizon: THREE.Color, moonTint: THREE.Color) => void;
  update: (dt: number, anchorPos: THREE.Vector3) => void;
  dispose: () => void;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * High-resolution (512x512) photorealistic waning-gibbous / crescent-kissed Moon disc
 * with soft lunar maria shading, crater rims, and subtle warm earthshine on the dark limb.
 */
function createMoonTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(2049);

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;

  // Clip strictly to the moon disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Base illuminated lunar regolith gradient
  const baseGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.2, r * 0.08, cx, cy, r * 1.05);
  baseGrad.addColorStop(0, '#fffdf7');
  baseGrad.addColorStop(0.55, '#eef3fb');
  baseGrad.addColorStop(0.88, '#c6d2e6');
  baseGrad.addColorStop(1, '#98a9c4');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft lunar maria (dark basaltic plains)
  const maria: Array<[number, number, number, number, number]> = [
    [cx - 64, cy - 42, 74, 52, 0.20],
    [cx + 42, cy - 12, 62, 48, 0.16],
    [cx - 18, cy + 56, 68, 44, 0.15],
    [cx - 95, cy + 36, 46, 42, 0.14],
    [cx + 78, cy - 68, 38, 34, 0.15],
    [cx + 12, cy - 82, 54, 30, 0.13],
    [cx + 58, cy + 72, 48, 34, 0.12],
  ];
  for (const [mx, my, rx, ry, a] of maria) {
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, rx);
    mg.addColorStop(0, `rgba(92, 108, 134, ${a})`);
    mg.addColorStop(0.65, `rgba(104, 120, 146, ${a * 0.6})`);
    mg.addColorStop(1, 'rgba(104, 120, 146, 0)');
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(1, ry / rx);
    ctx.translate(-mx, -my);
    ctx.fillStyle = mg;
    ctx.fillRect(mx - rx, my - rx, rx * 2, rx * 2);
    ctx.restore();
  }

  // Fine craters with subtle shadow & sunlit edge
  for (let i = 0; i < 42; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * r * 0.88;
    const x = cx + Math.cos(ang) * dist;
    const y = cy + Math.sin(ang) * dist;
    const cr = 4 + rng() * 14;
    ctx.fillStyle = `rgba(88, 104, 128, ${0.06 + rng() * 0.08})`;
    ctx.beginPath();
    ctx.arc(x, y, cr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.08 + rng() * 0.08})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x - cr * 0.12, y - cr * 0.12, cr * 0.92, Math.PI * 0.8, Math.PI * 1.85);
    ctx.stroke();
  }

  // Subtle crescent/gibbous shadow terminator for sculptural night realism
  const shadowGrad = ctx.createRadialGradient(cx + r * 0.86, cy + r * 0.24, r * 0.12, cx + r * 0.68, cy + r * 0.18, r * 1.02);
  shadowGrad.addColorStop(0, 'rgba(8, 14, 28, 0.88)');
  shadowGrad.addColorStop(0.55, 'rgba(12, 20, 38, 0.54)');
  shadowGrad.addColorStop(0.84, 'rgba(18, 28, 52, 0.14)');
  shadowGrad.addColorStop(1, 'rgba(18, 28, 52, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft anti-aliased limb feather inside disc
  const limb = ctx.createRadialGradient(cx, cy, r * 0.86, cx, cy, r);
  limb.addColorStop(0, 'rgba(255,255,255,0)');
  limb.addColorStop(1, 'rgba(210,226,255,0.22)');
  ctx.fillStyle = limb;
  ctx.fillRect(0, 0, size, size);

  ctx.restore();

  // Ultra-soft outer anti-aliased edge
  const edge = ctx.createRadialGradient(cx, cy, r * 0.96, cx, cy, r * 1.06);
  edge.addColorStop(0, 'rgba(220,235,255,0.25)');
  edge.addColorStop(1, 'rgba(220,235,255,0)');
  ctx.fillStyle = edge;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.06, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function createHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(225, 238, 255, 0.42)');
  grad.addColorStop(0.24, 'rgba(156, 188, 235, 0.18)');
  grad.addColorStop(0.55, 'rgba(72, 108, 170, 0.05)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft wispy layered cirrus/stratus night clouds with zero hard edges.
 */
function createCloudTexture(seed: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(seed);

  for (let i = 0; i < 24; i++) {
    const x = 110 + rng() * (w - 220);
    const y = 78 + rng() * (h - 156);
    const rx = 55 + rng() * 95;
    const ry = 22 + rng() * 38;
    const alpha = 0.06 + rng() * 0.09;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    g.addColorStop(0, `rgba(148, 172, 210, ${alpha})`);
    g.addColorStop(0.55, `rgba(92, 118, 162, ${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(20, 30, 52, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createNightSky(): NightSkySystem {
  const group = new THREE.Group();

  // 1. Smooth deep night-sky gradient dome (eliminates flat black sky & banding)
  const skyDomeGeo = new THREE.SphereGeometry(1280, 32, 20);
  const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color('#040814') },
      uMid: { value: new THREE.Color('#0a1529') },
      uHorizon: { value: new THREE.Color('#18243a') },
      uMoonDir: { value: new THREE.Vector3(140, 265, -620).normalize() },
      uMoonTint: { value: new THREE.Color('#c8ddff') },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonTint;
      varying vec3 vWorldDir;

      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        // Smooth atmospheric horizon scattering curve
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.85, h));

        // Subtle atmospheric moon glow wash across surrounding night sky
        float moonDot = max(dot(normalize(vWorldDir), uMoonDir), 0.0);
        float glowWide = pow(moonDot, 6.0) * 0.14;
        float glowTight = pow(moonDot, 42.0) * 0.22;
        col += uMoonTint * (glowWide + glowTight);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.renderOrder = -10;
  group.add(skyDome);

  // 2. Photorealistic Moon & soft atmospheric halo
  const moonTex = createMoonTexture();
  const moonHaloTex = createHaloTexture();
  const cloudTexA = createCloudTexture(5101);
  const cloudTexB = createCloudTexture(8821);

  const moonAnchor = new THREE.Group();
  moonAnchor.position.set(165, 258, -680);

  const moonMat = new THREE.SpriteMaterial({
    map: moonTex,
    color: '#fffdf7',
    transparent: true,
    fog: false,
    depthWrite: false,
  });
  const moonSprite = new THREE.Sprite(moonMat);
  moonSprite.scale.set(78, 78, 1);
  moonSprite.renderOrder = -8;
  moonAnchor.add(moonSprite);

  const moonHaloMat = new THREE.SpriteMaterial({
    map: moonHaloTex,
    color: '#c8ddff',
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.72,
    fog: false,
    depthWrite: false,
  });
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.scale.set(270, 270, 1);
  moonHalo.renderOrder = -9;
  moonAnchor.add(moonHalo);

  group.add(moonAnchor);

  // 3. Soft circular anti-aliased twinkling stars (custom ShaderMaterial — ZERO square pixel boxes!)
  const rng = mulberry32(1337);
  const starCount = 1150;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starPhase = new Float32Array(starCount);
  const starColor = new Float32Array(starCount * 3);

  const palette = [
    new THREE.Color('#dbeafe'), // cool blue-white
    new THREE.Color('#f8fafc'), // crisp white
    new THREE.Color('#fef3c7'), // soft warm star
    new THREE.Color('#bfdbfe'), // pale sapphire
  ];

  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.06 + Math.pow(rng(), 0.78) * 0.94); // gently denser toward horizon arc
    const r = 1040 + rng() * 140;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    // Most stars are tiny pinpoint glints; a few are slightly brighter anchor stars
    const mag = rng();
    starSize[i] = mag > 0.94 ? 3.8 + rng() * 1.6 : mag > 0.75 ? 2.4 + rng() * 1.1 : 1.4 + rng() * 0.9;
    starPhase[i] = rng() * Math.PI * 2;

    const c = palette[Math.floor(rng() * palette.length)];
    const bright = mag > 0.9 ? 1.0 : 0.45 + rng() * 0.45;
    starColor[i * 3] = c.r * bright;
    starColor[i * 3 + 1] = c.g * bright;
    starColor[i * 3 + 2] = c.b * bright;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColor, 3));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.25) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vHorizFade;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        // Soft pinpoint size scaled cleanly by pixel ratio (never chunky blocks)
        float twinkle = 0.72 + 0.28 * sin(uTime * (0.9 + fract(aPhase) * 1.8) + aPhase * 6.2831);
        gl_PointSize = clamp(aSize * uPixelRatio * (0.88 + 0.16 * twinkle), 1.0, 6.0);
        vColor = aColor;
        vTwinkle = twinkle;
        vHorizFade = smoothstep(20.0, 210.0, position.y);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vHorizFade;

      void main() {
        // Perfectly round anti-aliased Gaussian star disc (zero hard square pixels!)
        vec2 d = gl_PointCoord - vec2(0.5);
        float dist = length(d) * 2.0;
        if (dist > 1.0) discard;
        float core = exp(-dist * dist * 6.8);
        float halo = smoothstep(1.0, 0.0, dist) * 0.28;
        float alpha = (core + halo) * vTwinkle * vHorizFade * 0.92;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  group.add(stars);

  // 4. Subtle drifting translucent night clouds illuminated lightly by moonlight
  interface CloudEntry {
    sprite: THREE.Sprite;
    speed: number;
    baseX: number;
    baseY: number;
    baseZ: number;
  }
  const clouds: CloudEntry[] = [];
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.SpriteMaterial({
      map: i % 2 === 0 ? cloudTexA : cloudTexB,
      color: '#a8bddf',
      transparent: true,
      opacity: 0.22 + rng() * 0.16,
      fog: false,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const bx = (rng() - 0.5) * 1240;
    const by = 225 + rng() * 125;
    const bz = -280 - rng() * 640;
    const scale = 280 + rng() * 240;
    sp.scale.set(scale * 2.1, scale * 0.55, 1);
    sp.position.set(bx, by, bz);
    sp.renderOrder = -7;
    group.add(sp);
    clouds.push({
      sprite: sp,
      speed: 2.2 + rng() * 3.8,
      baseX: bx,
      baseY: by,
      baseZ: bz,
    });
  }

  let timeAccum = 0;

  const setAtmosphere = (zenith: THREE.Color, horizon: THREE.Color, moonTint: THREE.Color) => {
    skyDomeMat.uniforms.uZenith.value.copy(zenith);
    skyDomeMat.uniforms.uMid.value.copy(zenith).lerp(horizon, 0.48);
    skyDomeMat.uniforms.uHorizon.value.copy(horizon);
    skyDomeMat.uniforms.uMoonTint.value.copy(moonTint);
    moonHaloMat.color.copy(moonTint);
  };

  const update = (dt: number, anchorPos: THREE.Vector3) => {
    timeAccum += dt;
    starMat.uniforms.uTime.value = timeAccum;
    group.position.set(anchorPos.x, anchorPos.y * 0.2, anchorPos.z);
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.baseX += c.speed * dt;
      if (c.baseX > 760) c.baseX = -760;
      c.sprite.position.set(c.baseX, c.baseY, c.baseZ);
    }
  };

  const dispose = () => {
    skyDomeGeo.dispose();
    skyDomeMat.dispose();
    moonTex.dispose();
    moonHaloTex.dispose();
    cloudTexA.dispose();
    cloudTexB.dispose();
    starGeo.dispose();
    starMat.dispose();
    group.traverse((obj) => {
      const sp = obj as THREE.Sprite;
      if (sp.isSprite) sp.material.dispose();
    });
  };

  return { group, setAtmosphere, update, dispose };
}
