import * as THREE from 'three';

export interface AsphaltTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  puddleMask: THREE.CanvasTexture;
}

export interface MaterialTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface BuildingFacadeSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

// Fast deterministic PRNG for crisp procedural textures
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

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalCanvas(
  heightData: Float32Array,
  size: number,
  strength: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const tl = heightData[yPrev * size + xPrev];
      const t = heightData[yPrev * size + x];
      const tr = heightData[yPrev * size + xNext];
      const l = heightData[y * size + xPrev];
      const r = heightData[y * size + xNext];
      const bl = heightData[yNext * size + xPrev];
      const b = heightData[yNext * size + x];
      const br = heightData[yNext * size + xNext];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Generates seamless wet cracked asphalt with 4-lane highway markings,
 * tire wear tracks, standing puddle masks, roughness & tangent-space normal maps.
 */
export function createAsphaltTextures(maxAnisotropy: number): AsphaltTextures {
  const size = 1024;
  const rng = mulberry32(4091);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const puddleCanvas = document.createElement('canvas');
  puddleCanvas.width = size;
  puddleCanvas.height = size;
  const pctx = puddleCanvas.getContext('2d')!;

  // Base dark wet tarmac
  actx.fillStyle = '#15181f';
  actx.fillRect(0, 0, size, size);

  // Subtle aggregate grain + height field for normal map
  const heightField = new Float32Array(size * size);
  const aImg = actx.getImageData(0, 0, size, size);
  const ad = aImg.data;

  // Low-frequency puddle map using layered trigonometric field (tileable!)
  const puddleField = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const p1 = Math.sin(u * 2 + 0.4) * Math.cos(v * 1 - 0.7);
      const p2 = Math.sin(u * 3 - v * 2 + 1.1) * 0.55;
      const p3 = Math.cos(u * 5 + v * 3 - 0.3) * 0.25;
      const p4 = Math.sin(v * 4 + 2.0) * 0.35;
      const puddleVal = (p1 + p2 + p3 + p4) * 0.5 + 0.52;
      const idx = y * size + x;
      puddleField[idx] = puddleVal;

      const grain = (rng() - 0.5) * 26;
      const fine = (rng() > 0.92 ? 14 : 0) - (rng() > 0.94 ? 12 : 0);
      heightField[idx] = 0.5 + grain * 0.008 + fine * 0.01;

      // Darken wet tarmac where puddles gather
      const wetFactor = THREE.MathUtils.smoothstep(puddleVal, 0.38, 0.75);
      const baseR = 26 - wetFactor * 11;
      const baseG = 29 - wetFactor * 12;
      const baseB = 36 - wetFactor * 12;

      const px = idx * 4;
      ad[px] = Math.max(6, Math.min(255, baseR + grain * 0.38 + fine * 0.35));
      ad[px + 1] = Math.max(7, Math.min(255, baseG + grain * 0.4 + fine * 0.35));
      ad[px + 2] = Math.max(10, Math.min(255, baseB + grain * 0.44 + fine * 0.38));
      ad[px + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);

  // Subtle longitudinal tire wear polish strips across 4 lanes
  const laneCenters = [0.16, 0.385, 0.615, 0.84];
  for (const lc of laneCenters) {
    for (const wheelOffset of [-0.045, 0.045]) {
      const cx = (lc + wheelOffset) * size;
      const grad = actx.createLinearGradient(cx - 26, 0, cx + 26, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(4,6,10,0.42)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      actx.fillStyle = grad;
      actx.fillRect(cx - 26, 0, 52, size);
    }
  }

  // Hairline tarmac cracks (tileable vertical wrapping feel)
  actx.strokeStyle = 'rgba(5, 6, 9, 0.72)';
  actx.lineCap = 'round';
  for (let c = 0; c < 18; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    actx.lineWidth = 1.0 + rng() * 1.4;
    actx.beginPath();
    actx.moveTo(cx, cy);
    const steps = 10 + Math.floor(rng() * 14);
    for (let s = 0; s < steps; s++) {
      cx += (rng() - 0.5) * 44;
      cy += 12 + rng() * 28;
      actx.lineTo(cx, cy);
      // Carve crack into heightField for crisp normal catch
      const ix = ((Math.round(cx) % size) + size) % size;
      const iy = ((Math.round(cy) % size) + size) % size;
      heightField[iy * size + ix] -= 0.38;
    }
    actx.stroke();
  }

  // Crisp highway road markings: 4 lanes -> outer solid yellow/white edge + center double amber + dashed white lane dividers
  // Outer left & right white edge lines + rumble shoulder shading
  const shoulderW = 46;
  const leftShoulder = actx.createLinearGradient(0, 0, shoulderW + 18, 0);
  leftShoulder.addColorStop(0, 'rgba(10,12,16,0.55)');
  leftShoulder.addColorStop(1, 'rgba(10,12,16,0)');
  actx.fillStyle = leftShoulder;
  actx.fillRect(0, 0, shoulderW + 18, size);

  const rightShoulder = actx.createLinearGradient(size - shoulderW - 18, 0, size, 0);
  rightShoulder.addColorStop(0, 'rgba(10,12,16,0)');
  rightShoulder.addColorStop(1, 'rgba(10,12,16,0.55)');
  actx.fillStyle = rightShoulder;
  actx.fillRect(size - shoulderW - 18, 0, shoulderW + 18, size);

  // Solid high-contrast edge lines
  actx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  actx.fillRect(40, 0, 12, size);
  actx.fillRect(size - 52, 0, 12, size);

  // Inner dashed lane lines separating lane 1/2 and lane 3/4
  actx.fillStyle = 'rgba(248, 252, 255, 0.96)';
  const dashPositions = [size * 0.275, size * 0.725];
  for (const dx of dashPositions) {
    for (let y = 0; y < size; y += 256) {
      actx.fillRect(dx - 5.5, y + 32, 11, 134);
    }
  }

  // Double amber highway median divider lines
  actx.fillStyle = 'rgba(255, 179, 44, 0.98)';
  actx.fillRect(size * 0.5 - 13, 0, 8, size);
  actx.fillRect(size * 0.5 + 5, 0, 8, size);

  // Subtle weathered speckles over markings
  actx.fillStyle = 'rgba(16, 18, 24, 0.14)';
  for (let i = 0; i < 420; i++) {
    actx.fillRect(rng() * size, rng() * size, 2 + rng() * 3, 2 + rng() * 4);
  }

  // Roughness & puddle mask maps
  const rImg = rctx.createImageData(size, size);
  const pImg = pctx.createImageData(size, size);
  const rd = rImg.data;
  const pd = pImg.data;

  for (let y = 0; y < size; y++) {
    const uNorm = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const xFrac = x / size;

      // Increase wetness slightly inside tire tracks & near edges
      let trackWet = 0;
      for (const lc of laneCenters) {
        const d1 = Math.abs(xFrac - (lc - 0.045));
        const d2 = Math.abs(xFrac - (lc + 0.045));
        const dt = Math.min(d1, d2);
        if (dt < 0.04) trackWet = Math.max(trackWet, (1 - dt / 0.04) * 0.42);
      }

      const rawPuddle = puddleField[idx] + trackWet * 0.35 + Math.sin(uNorm * 2) * 0.06;
      // Stronger matte-vs-puddle breakup so reflections look organic instead of a solid mirror
      const mirrorFactor = THREE.MathUtils.clamp(
        THREE.MathUtils.smoothstep(rawPuddle, 0.54, 0.80),
        0,
        1,
      );

      // Matte damp patches (roughness ~ 0.72) contrast starkly with glossy puddles (0.04)
      const grainRough = (rng() - 0.5) * 0.08;
      const roughVal = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(0.74, 0.04, mirrorFactor) + grainRough,
        0.03,
        0.86,
      );
      const rByte = Math.round(roughVal * 255);
      const pByte = Math.round(THREE.MathUtils.clamp(mirrorFactor, 0.04, 1.0) * 255);

      // Flatten height slightly inside standing water puddles so normal map shows smooth reflection pools
      heightField[idx] = THREE.MathUtils.lerp(heightField[idx], 0.5, mirrorFactor * 0.85);

      const px = idx * 4;
      rd[px] = rByte;
      rd[px + 1] = rByte;
      rd[px + 2] = rByte;
      rd[px + 3] = 255;

      pd[px] = pByte;
      pd[px + 1] = pByte;
      pd[px + 2] = pByte;
      pd[px + 3] = 255;
    }
  }
  rctx.putImageData(rImg, 0, 0);
  pctx.putImageData(pImg, 0, 0);

  const normalCanvas = heightToNormalCanvas(heightField, size, 2.2);

  return {
    map: configureTexture(albedoCanvas, true, maxAnisotropy, 1, 90),
    normalMap: configureTexture(normalCanvas, false, maxAnisotropy, 1, 90),
    roughnessMap: configureTexture(roughCanvas, false, maxAnisotropy, 1, 90),
    puddleMask: configureTexture(puddleCanvas, false, maxAnisotropy, 1, 90),
  };
}

/**
 * Generates weathered wet concrete barrier PBR textures with subtle grime streaks and joint lines.
 */
export function createConcreteTextures(maxAnisotropy: number): MaterialTextures {
  const size = 512;
  const rng = mulberry32(9912);
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const actx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const aImg = actx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const dampGrad = THREE.MathUtils.smoothstep(v, 0.5, 1.0); // darker near wet road base
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = (rng() - 0.5) * 20;
      const streak = Math.sin((x / size) * Math.PI * 14) * 6 + Math.cos((x / size) * Math.PI * 6) * 8;
      const joint = x % 128 < 3 ? -32 : 0;

      const base = 108 - dampGrad * 36 + streak * 0.6 + n * 0.7 + joint;
      const px = idx * 4;
      aImg.data[px] = Math.max(20, Math.min(220, base * 0.96));
      aImg.data[px + 1] = Math.max(22, Math.min(222, base * 0.98));
      aImg.data[px + 2] = Math.max(28, Math.min(230, base * 1.04));
      aImg.data[px + 3] = 255;

      const rough = Math.round(THREE.MathUtils.clamp(0.82 - dampGrad * 0.42 + n * 0.005, 0.28, 0.95) * 255);
      rImg.data[px] = rough;
      rImg.data[px + 1] = rough;
      rImg.data[px + 2] = rough;
      rImg.data[px + 3] = 255;

      height[idx] = 0.5 + n * 0.012 + (joint < 0 ? -0.35 : 0);
    }
  }
  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Subtle amber reflective hazard markers along the barrier edge
  actx.fillStyle = 'rgba(245, 166, 35, 0.85)';
  for (let x = 32; x < size; x += 128) {
    actx.fillRect(x, Math.round(size * 0.32), 20, 14);
  }

  return {
    map: configureTexture(aCanvas, true, maxAnisotropy, 1, 1),
    normalMap: configureTexture(heightToNormalCanvas(height, size, 1.8), false, maxAnisotropy, 1, 1),
    roughnessMap: configureTexture(rCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates corrugated steel guardrail texture set.
 */
export function createGuardrailTextures(maxAnisotropy: number): MaterialTextures {
  const size = 256;
  const rng = mulberry32(3141);
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const actx = aCanvas.getContext('2d')!;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const aImg = actx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const wave = Math.sin((y / size) * Math.PI * 4) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const scratch = (rng() - 0.5) * 16;
      const lum = Math.max(60, Math.min(210, 130 + wave * 34 + scratch));
      const px = idx * 4;
      aImg.data[px] = lum * 0.94;
      aImg.data[px + 1] = lum * 0.97;
      aImg.data[px + 2] = lum * 1.03;
      aImg.data[px + 3] = 255;

      const rough = Math.round(THREE.MathUtils.clamp(0.32 + (1 - wave) * 0.14 + scratch * 0.004, 0.18, 0.62) * 255);
      rImg.data[px] = rough;
      rImg.data[px + 1] = rough;
      rImg.data[px + 2] = rough;
      rImg.data[px + 3] = 255;

      height[idx] = wave * 0.8 + scratch * 0.005;
    }
  }
  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(aCanvas, true, maxAnisotropy, 1, 1),
    normalMap: configureTexture(heightToNormalCanvas(height, size, 2.5), false, maxAnisotropy, 1, 1),
    roughnessMap: configureTexture(rCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates high-detail night urban skyscraper facade textures with lit windows & dark glass reflections.
 */
export function createBuildingFacadeSet(maxAnisotropy: number, seed: number): BuildingFacadeSet {
  const w = 512;
  const h = 1024;
  const rng = mulberry32(seed);

  const aCanvas = document.createElement('canvas');
  aCanvas.width = w;
  aCanvas.height = h;
  const actx = aCanvas.getContext('2d')!;

  const eCanvas = document.createElement('canvas');
  eCanvas.width = w;
  eCanvas.height = h;
  const ectx = eCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rctx = rCanvas.getContext('2d')!;

  // Deep architectural steel/glass frame
  actx.fillStyle = '#0f1624';
  actx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#a8a8a8';
  rctx.fillRect(0, 0, w, h);

  const cols = 10;
  const rows = 26;
  const padX = 8;
  const padY = 8;
  const cellW = w / cols;
  const cellH = h / rows;

  const palettes = ['#ffe39e', '#ffd178', '#fff4d8', '#9be2ff', '#7ccdff', '#ffbe6b', '#f8fafc'];

  for (let row = 0; row < rows; row++) {
    const isLobbyFloor = row >= rows - 2;
    const isMechFloor = !isLobbyFloor && row % 9 === 0 && row > 0;
    const floorLitBias = isLobbyFloor ? 0.88 : isMechFloor ? 0.08 : 0.42 + rng() * 0.24;

    for (let col = 0; col < cols; col++) {
      const wx = col * cellW + padX * 0.5;
      const wy = row * cellH + padY * 0.5;
      const ww = cellW - padX;
      const wh = cellH - padY;

      // Reflective glass pane
      actx.fillStyle = isMechFloor ? '#090e18' : '#121d30';
      actx.fillRect(wx, wy, ww, wh);
      rctx.fillStyle = isMechFloor ? '#8a8a8a' : '#1c1c1c';
      rctx.fillRect(wx, wy, ww, wh);

      if (rng() < floorLitBias) {
        const tint = palettes[Math.floor(rng() * palettes.length)];
        const intensity = isLobbyFloor ? 0.88 + rng() * 0.12 : 0.62 + rng() * 0.38;

        actx.fillStyle = tint;
        actx.globalAlpha = 0.68 + intensity * 0.32;
        actx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        actx.globalAlpha = 1;

        ectx.fillStyle = tint;
        ectx.globalAlpha = intensity;
        ectx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);

        // Subtle warm blind/mullion shade keeping window brightly visible
        if (!isLobbyFloor && rng() < 0.35) {
          ectx.fillStyle = '#000000';
          ectx.globalAlpha = 0.28;
          ectx.fillRect(wx + 1, wy + 1, ww * (0.2 + rng() * 0.25), wh - 2);
        }
        ectx.globalAlpha = 1;
      }
    }
  }

  // Crisp glowing architectural crown & mid-tower accent bands
  const accentColor = seed % 2 === 0 ? '#22d3ee' : '#f59e0b';
  ectx.fillStyle = accentColor;
  ectx.globalAlpha = 0.95;
  ectx.fillRect(0, 6, w, 8);
  ectx.fillRect(0, Math.round(h * 0.5), w, 4);
  ectx.globalAlpha = 1;

  return {
    map: configureTexture(aCanvas, true, maxAnisotropy, 1, 1),
    emissiveMap: configureTexture(eCanvas, true, maxAnisotropy, 1, 1),
    roughnessMap: configureTexture(rCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates glowing crisp night city billboard textures for roadside/rooftop signage.
 */
export function createBillboardTexture(
  title: string,
  subtitle: string,
  accent: string,
  maxAnisotropy: number,
  vertical = false,
): THREE.CanvasTexture {
  const w = vertical ? 256 : 640;
  const h = vertical ? 640 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich deep background with subtle directional accent wash
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, `${accent}44`);
  grad.addColorStop(0.55, 'rgba(6, 9, 16, 0.2)');
  grad.addColorStop(1, `${accent}22`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp luminous border frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = vertical ? 8 : 6;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  if (vertical) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 72px "Chakra Petch", sans-serif';
    ctx.fillText(title, 0, -14);
    ctx.fillStyle = accent;
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, 0, 44);
    ctx.restore();
  } else {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.fillRect(42, h * 0.24, 14, h * 0.52);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 84px "Chakra Petch", sans-serif';
    ctx.fillText(title, 78, h * 0.44);

    ctx.fillStyle = accent;
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, 82, h * 0.72);

    // Geometric racing stripe motif
    ctx.fillStyle = `${accent}cc`;
    ctx.beginPath();
    ctx.moveTo(w - 110, 24);
    ctx.lineTo(w - 58, 24);
    ctx.lineTo(w - 118, h - 24);
    ctx.lineTo(w - 170, h - 24);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an equirectangular night city HDR-style environment map for realistic
 * wet-road and clearcoat car paint reflections via PMREMGenerator.
 */
export function createNightCityEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(7733);

  // Night sky zenith -> indigo mid -> warm/cyan city glow horizon -> wet asphalt bounce below
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0.0, '#040710');
  sky.addColorStop(0.32, '#0a1224');
  sky.addColorStop(0.47, '#1c2b48');
  sky.addColorStop(0.505, '#2b344d');
  sky.addColorStop(0.53, '#0b101b');
  sky.addColorStop(1.0, '#05070c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft city horizon glow pools (amber + electric cyan + subtle crimson)
  const glows: Array<[number, number, number, string]> = [
    [w * 0.16, h * 0.49, 170, 'rgba(245, 166, 35, 0.34)'],
    [w * 0.48, h * 0.48, 220, 'rgba(14, 165, 233, 0.32)'],
    [w * 0.78, h * 0.49, 165, 'rgba(239, 68, 68, 0.24)'],
    [w * 0.92, h * 0.47, 150, 'rgba(255, 210, 140, 0.28)'],
  ];
  for (const [gx, gy, r, col] of glows) {
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }

  // Overhead highway streetlamp light strips reflected cleanly across the hood/roof
  for (let i = 0; i < 12; i++) {
    const x = (i / 12) * w + 18;
    const isCool = i % 3 === 0;
    const col = isCool ? '#cce8ff' : '#ffd89c';
    const g = ctx.createRadialGradient(x, h * 0.34, 2, x, h * 0.34, 34);
    g.addColorStop(0, col);
    g.addColorStop(0.28, isCool ? 'rgba(130, 200, 255, 0.45)' : 'rgba(255, 195, 105, 0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 36, h * 0.34 - 36, 72, 72);
  }

  // Crisp skyline light speckles near horizon
  for (let i = 0; i < 240; i++) {
    const sx = rng() * w;
    const sy = h * 0.42 + rng() * h * 0.08;
    const sw = 2 + rng() * 6;
    const sh = 2 + rng() * 8;
    const c = rng();
    ctx.fillStyle =
      c < 0.5
        ? 'rgba(255, 224, 168, 0.7)'
        : c < 0.85
          ? 'rgba(120, 210, 255, 0.65)'
          : 'rgba(255, 100, 100, 0.65)';
    ctx.fillRect(sx, sy, sw, sh);
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();

  return envTarget.texture;
}

/**
 * Generates a soft radial contact shadow texture for grounding cars firmly on wet asphalt.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.85, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft puff sprite texture for drifting tire smoke and rain spray.
 */
export function createSoftSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(215, 225, 240, 0.72)');
  grad.addColorStop(0.42, 'rgba(180, 198, 220, 0.34)');
  grad.addColorStop(1, 'rgba(140, 160, 190, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a glowing soft halo texture for streetlights and lens flare dots.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.18, 'rgba(255, 240, 210, 0.65)');
  grad.addColorStop(0.48, 'rgba(255, 200, 140, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless wind-rippled organic sand/grass/earth micro-detail textures
 * designed to combine cleanly with vertex biome coloring across Desert, Plains, and Cliffs.
 */
export function createTerrainDetailTextures(maxAnisotropy: number): MaterialTextures {
  const size = 512;
  const rng = mulberry32(6123);

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const actx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const aImg = actx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const idx = y * size + x;

      // Seamless multi-frequency organic wind ripples + dappled soil/foliage grain
      const ripple =
        Math.sin(u * 4 + Math.sin(v * 2) * 1.15) * 0.32 +
        Math.sin(u * 8 - v * 3 + 0.7) * 0.16 +
        Math.cos(v * 6 + u * 2) * 0.18;
      const patch =
        Math.sin(u * 2 + 0.3) * Math.cos(v * 2 - 0.5) * 0.24 +
        Math.sin(u * 5 + v * 4) * 0.12;
      const grit = (rng() - 0.5) * 0.28;
      const pebble = rng() > 0.985 ? 0.35 : rng() > 0.985 ? -0.25 : 0;

      const lum = THREE.MathUtils.clamp(0.76 + ripple * 0.12 + patch * 0.11 + grit * 0.14 + pebble * 0.18, 0.42, 1.0);
      const b = Math.round(lum * 255);
      const px = idx * 4;
      // Subtle warm-neutral luminance tint so vertex biome colors keep crisp contrast
      aImg.data[px] = b;
      aImg.data[px + 1] = b;
      aImg.data[px + 2] = Math.max(0, Math.min(255, Math.round(b * 0.97)));
      aImg.data[px + 3] = 255;

      const rough = Math.round(THREE.MathUtils.clamp(0.84 - ripple * 0.08 + grit * 0.08, 0.62, 0.98) * 255);
      rImg.data[px] = rough;
      rImg.data[px + 1] = rough;
      rImg.data[px + 2] = rough;
      rImg.data[px + 3] = 255;

      height[idx] = 0.5 + ripple * 0.35 + patch * 0.22 + grit * 0.2 + pebble * 0.4;
    }
  }
  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(aCanvas, true, maxAnisotropy, 1, 1),
    normalMap: configureTexture(heightToNormalCanvas(height, size, 2.6), false, maxAnisotropy, 1, 1),
    roughnessMap: configureTexture(rCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates seamless fractured desert sandstone / mountain rock textures.
 */
export function createRockTextures(maxAnisotropy: number): MaterialTextures {
  const size = 256;
  const rng = mulberry32(4419);

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const actx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const aImg = actx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const idx = y * size + x;
      const strata =
        Math.sin(v * 6 + Math.sin(u * 2) * 0.65) * 0.34 +
        Math.sin(v * 14 + u * 2) * 0.16 +
        Math.sin(v * 26) * 0.08;
      const crag = Math.cos(u * 4 - v * 2) * 0.24 + Math.sin(u * 7 + v * 3) * 0.1;
      const grit = (rng() - 0.5) * 0.24;
      const val = THREE.MathUtils.clamp(0.70 + strata * 0.24 + crag * 0.15 + grit * 0.18, 0.28, 1.0);
      const px = idx * 4;
      aImg.data[px] = Math.round(val * 255);
      aImg.data[px + 1] = Math.round(val * 238);
      aImg.data[px + 2] = Math.round(val * 222);
      aImg.data[px + 3] = 255;

      const rough = Math.round(THREE.MathUtils.clamp(0.88 + grit * 0.1 - strata * 0.1, 0.56, 0.98) * 255);
      rImg.data[px] = rough;
      rImg.data[px + 1] = rough;
      rImg.data[px + 2] = rough;
      rImg.data[px + 3] = 255;

      height[idx] = 0.5 + strata * 0.52 + crag * 0.36 + grit * 0.22;
    }
  }
  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(aCanvas, true, maxAnisotropy, 1, 1),
    normalMap: configureTexture(heightToNormalCanvas(height, size, 3.4), false, maxAnisotropy, 1, 1),
    roughnessMap: configureTexture(rCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates crisp reflective interstate highway overhead gantry sign textures
 * for the Desert & Mountains highway route.
 */
export function createHighwaySignTexture(
  routeCode: string,
  destination: string,
  distance: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Classic reflective interstate dark green enamel
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0d5039');
  bg.addColorStop(1, '#083a28');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle brushed aluminum edge & crisp white retroreflective border
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  // Route shield badge on the left
  const sx = 98;
  const sy = h / 2;
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(sx - 54, sy - 58, 108, 116);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(sx - 54, sy - 58, 108, 28);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 5;
  ctx.strokeRect(sx - 54, sy - 58, 108, 116);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('HWY', sx, sy - 44);
  ctx.font = '700 48px "Chakra Petch", sans-serif';
  ctx.fillText(routeCode, sx, sy + 14);

  // Destination text & distance readout
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 68px "Chakra Petch", sans-serif';
  ctx.fillText(destination, 186, sy - 16);

  ctx.fillStyle = '#fcd34d';
  ctx.font = '600 36px "JetBrains Mono", monospace';
  ctx.fillText(distance, 188, sy + 52);

  // Downward highway lane arrows on right
  ctx.fillStyle = '#f8fafc';
  for (const ax of [w - 170, w - 92]) {
    ctx.fillRect(ax - 7, sy - 46, 14, 58);
    ctx.beginPath();
    ctx.moveTo(ax - 24, sy + 6);
    ctx.lineTo(ax + 24, sy + 6);
    ctx.lineTo(ax, sy + 44);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}


