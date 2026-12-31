import * as THREE from 'three';

export interface PedestrianAgent {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  head: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftShin: THREE.Object3D;
  rightShin: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftForearm: THREE.Object3D;
  rightForearm: THREE.Object3D;
  axis: 'x' | 'z';
  dir: 1 | -1;
  roadCoord: number;
  sideSign: 1 | -1;
  walkPos: number;
  lateralDodge: number;
  speed: number;
  phase: number;
  strideFreq: number;
  swingAmp: number;
  idleTimer: number;
  idleCooldown: number;
  idleLookPhase: number;
  walkBlend: number;
  baseBodyY: number;
  lastPauseNode: number;
}

export interface PedestrianCrowdSystem {
  group: THREE.Group;
  agents: PedestrianAgent[];
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    sidewalkOffset: number,
    halfExtent: number,
  ) => void;
  dispose: () => void;
}

type HairStyle = 'short' | 'afro' | 'ponytail' | 'cap' | 'beanie' | 'hood';
type OutfitKind = 'jacket' | 'hoodie' | 'coat';

interface FaceVariantSpec {
  skin: string;
  shade: string;
  eyeColor: string;
  eyeShape: 'round' | 'almond' | 'narrow' | 'wide';
  browShape: 'flat' | 'arch' | 'thick' | 'raised';
  mouth: 'neutral' | 'smile' | 'grin' | 'calm';
  facialHair: 'none' | 'stubble' | 'beard' | 'goatee' | 'mustache';
  glasses: 'none' | 'round' | 'square' | 'shades';
  blush: boolean;
  hairColor: string;
}

// 16 distinct stylized character faces rendered into a single 4×4 (512×512) procedural CanvasTexture atlas
const FACE_VARIANTS: FaceVariantSpec[] = [
  { skin: '#f1c7a6', shade: '#dda680', eyeColor: '#2b5876', eyeShape: 'round', browShape: 'flat', mouth: 'smile', facialHair: 'none', glasses: 'none', blush: true, hairColor: '#3b2416' },
  { skin: '#6b4226', shade: '#4e2e18', eyeColor: '#1f140d', eyeShape: 'almond', browShape: 'thick', mouth: 'grin', facialHair: 'beard', glasses: 'none', blush: false, hairColor: '#141110' },
  { skin: '#d9a47e', shade: '#bd835b', eyeColor: '#3a2b1f', eyeShape: 'narrow', browShape: 'arch', mouth: 'neutral', facialHair: 'none', glasses: 'round', blush: false, hairColor: '#1b1715' },
  { skin: '#e8bc98', shade: '#cf9b74', eyeColor: '#2e6b4e', eyeShape: 'wide', browShape: 'raised', mouth: 'smile', facialHair: 'stubble', glasses: 'none', blush: false, hairColor: '#6f4222' },
  { skin: '#8d5524', shade: '#6e3f17', eyeColor: '#26170e', eyeShape: 'round', browShape: 'thick', mouth: 'calm', facialHair: 'goatee', glasses: 'shades', blush: false, hairColor: '#181412' },
  { skin: '#f6d5be', shade: '#e0b496', eyeColor: '#4c5c68', eyeShape: 'almond', browShape: 'arch', mouth: 'smile', facialHair: 'none', glasses: 'none', blush: true, hairColor: '#b57b3c' },
  { skin: '#c68642', shade: '#a3682b', eyeColor: '#2d1c10', eyeShape: 'almond', browShape: 'flat', mouth: 'neutral', facialHair: 'mustache', glasses: 'square', blush: false, hairColor: '#1c1816' },
  { skin: '#54321c', shade: '#3c2110', eyeColor: '#1b120b', eyeShape: 'wide', browShape: 'arch', mouth: 'smile', facialHair: 'none', glasses: 'none', blush: false, hairColor: '#121010' },
  { skin: '#dfaf8d', shade: '#c48d68', eyeColor: '#4d6b53', eyeShape: 'narrow', browShape: 'thick', mouth: 'calm', facialHair: 'stubble', glasses: 'shades', blush: false, hairColor: '#2b2019' },
  { skin: '#a66b43', shade: '#84502d', eyeColor: '#24170f', eyeShape: 'round', browShape: 'raised', mouth: 'grin', facialHair: 'none', glasses: 'none', blush: false, hairColor: '#1a1513' },
  { skin: '#ecc2a6', shade: '#d19e7f', eyeColor: '#364f6b', eyeShape: 'almond', browShape: 'flat', mouth: 'calm', facialHair: 'beard', glasses: 'round', blush: false, hairColor: '#5a3a22' },
  { skin: '#e0b394', shade: '#c59270', eyeColor: '#2c1e16', eyeShape: 'narrow', browShape: 'arch', mouth: 'smile', facialHair: 'none', glasses: 'none', blush: true, hairColor: '#171516' },
  { skin: '#7a4928', shade: '#593218', eyeColor: '#1e140c', eyeShape: 'almond', browShape: 'flat', mouth: 'neutral', facialHair: 'stubble', glasses: 'square', blush: false, hairColor: '#161210' },
  { skin: '#f0cdb2', shade: '#d6a988', eyeColor: '#5c4b3b', eyeShape: 'wide', browShape: 'raised', mouth: 'neutral', facialHair: 'none', glasses: 'round', blush: true, hairColor: '#8c3b28' },
  { skin: '#b97e54', shade: '#99623b', eyeColor: '#271910', eyeShape: 'round', browShape: 'thick', mouth: 'grin', facialHair: 'goatee', glasses: 'none', blush: false, hairColor: '#201916' },
  { skin: '#d29c72', shade: '#b57c52', eyeColor: '#34495e', eyeShape: 'narrow', browShape: 'flat', mouth: 'smile', facialHair: 'mustache', glasses: 'shades', blush: false, hairColor: '#3f3834' },
];

const HAIR_STYLES: HairStyle[] = ['short', 'afro', 'ponytail', 'cap', 'beanie', 'hood'];
const OUTFIT_KINDS: OutfitKind[] = ['jacket', 'hoodie', 'coat'];

const JACKET_COLORS = [
  '#1e3a5f', '#6b1f2a', '#2d3748', '#14532d', '#7c3f18', '#4c1d95',
  '#334155', '#9f1239', '#0f4c5c', '#4a5d23', '#8b5e34', '#1d4ed8',
  '#52525b', '#701a75', '#b45309', '#374151',
];

const PANTS_COLORS = [
  '#162032', '#1e293b', '#1c1917', '#27272a',
  '#2c3e55', '#3b3029', '#1f2d28', '#3e362e',
];

const SHOE_COLORS = ['#18181b', '#27272a', '#5c2d16', '#334155', '#cbd5e1'];
const PACK_COLORS = ['#1f2937', '#3f3f46', '#7c2d12', '#1e3a5f', '#2d3b2d'];
const HAIR_COLORS = ['#141110', '#2b1d14', '#4e321e', '#7c4e24', '#b07a3b', '#6d2d22', '#47423e'];
const HAT_COLORS = ['#1e293b', '#7f1d1d', '#14532d', '#1e3a8a', '#92400e', '#3f3f46', '#6d28d9'];

function createFaceAtlasTexture(): THREE.CanvasTexture {
  const cols = 4;
  const rows = 4;
  const cellSize = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellSize;
  canvas.height = rows * cellSize;
  const ctx = canvas.getContext('2d')!;

  FACE_VARIANTS.forEach((f, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * cellSize;
    const oy = row * cellSize;
    const cx = ox + cellSize * 0.5;
    const cy = oy + cellSize * 0.5;

    ctx.fillStyle = f.skin;
    ctx.fillRect(ox, oy, cellSize, cellSize);

    const grad = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy + 6, 56);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(25,12,6,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(ox, oy, cellSize, cellSize);

    ctx.fillStyle = f.shade;
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 36, 30, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (f.blush) {
      ctx.fillStyle = 'rgba(235, 110, 110, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx - 24, cy + 8, 9, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 24, cy + 8, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = f.shade;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8, 4.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const eyeY = cy - 6;
    const eyeSpacing = 17;
    const rx = f.eyeShape === 'wide' ? 7.5 : f.eyeShape === 'narrow' ? 7.0 : f.eyeShape === 'almond' ? 7.2 : 6.4;
    const ry = f.eyeShape === 'wide' ? 6.8 : f.eyeShape === 'narrow' ? 3.5 : f.eyeShape === 'almond' ? 4.8 : 5.8;

    for (const side of [-1, 1]) {
      const ex = cx + side * eyeSpacing;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = f.eyeColor;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 0.5, Math.min(ry * 0.78, 4.1), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(ex, eyeY + 0.5, Math.min(ry * 0.42, 2.2), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + 1.5, eyeY - 1.2, 1.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#181412';
      ctx.lineWidth = f.eyeShape === 'almond' ? 2.4 : 1.9;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, rx + 0.5, ry + 0.2, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    }

    ctx.strokeStyle = f.hairColor;
    ctx.lineCap = 'round';
    ctx.lineWidth = f.browShape === 'thick' ? 4.2 : 2.6;
    for (const side of [-1, 1]) {
      const ex = cx + side * eyeSpacing;
      const by = eyeY - (f.browShape === 'raised' ? 12 : 9.5);
      ctx.beginPath();
      if (f.browShape === 'arch') {
        ctx.moveTo(ex - 7.5, by + 1.5);
        ctx.quadraticCurveTo(ex, by - 4, ex + 7.5, by + 1);
      } else {
        ctx.moveTo(ex - 7.5, by);
        ctx.lineTo(ex + 7.5, by + (f.browShape === 'flat' ? 0 : -side * 1.5));
      }
      ctx.stroke();
    }

    ctx.fillStyle = f.hairColor;
    if (f.facialHair === 'stubble') {
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 25, 25, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (f.facialHair === 'beard') {
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 26, 26, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (f.facialHair === 'goatee') {
      ctx.beginPath();
      ctx.ellipse(cx, cy + 30, 10, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (f.facialHair === 'mustache' || f.facialHair === 'beard' || f.facialHair === 'goatee') {
      ctx.beginPath();
      ctx.ellipse(cx - 5, cy + 16, 8, 3.2, -0.16, 0, Math.PI * 2);
      ctx.ellipse(cx + 5, cy + 16, 8, 3.2, 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    const my = cy + 22;
    if (f.mouth === 'grin') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(cx, my, 10.5, 5.2, 0, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#3b1f1a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (f.mouth === 'smile') {
      ctx.strokeStyle = '#4a261f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, my - 4, 10, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
    } else if (f.mouth === 'calm') {
      ctx.strokeStyle = '#5c3128';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, my);
      ctx.quadraticCurveTo(cx, my + 2.2, cx + 8, my);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#4a2821';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 8.5, my);
      ctx.lineTo(cx + 8.5, my);
      ctx.stroke();
    }

    if (f.glasses === 'shades') {
      ctx.fillStyle = '#0c111b';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      for (const side of [-1, 1]) {
        const ex = cx + side * eyeSpacing;
        ctx.beginPath();
        ctx.roundRect(ex - 11.5, eyeY - 7.5, 23, 14, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(148, 210, 255, 0.25)';
        ctx.beginPath();
        ctx.moveTo(ex - 7, eyeY - 5);
        ctx.lineTo(ex - 1, eyeY - 5);
        ctx.lineTo(ex - 5, eyeY + 4);
        ctx.lineTo(ex - 9, eyeY + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#0c111b';
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(cx - 6, eyeY - 1);
      ctx.lineTo(cx + 6, eyeY - 1);
      ctx.stroke();
    } else if (f.glasses === 'round') {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + side * eyeSpacing, eyeY, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cx - 7, eyeY - 1);
      ctx.lineTo(cx + 7, eyeY - 1);
      ctx.stroke();
    } else if (f.glasses === 'square') {
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 2.3;
      for (const side of [-1, 1]) {
        ctx.strokeRect(cx + side * eyeSpacing - 10.5, eyeY - 7, 21, 13);
      }
      ctx.beginPath();
      ctx.moveTo(cx - 6.5, eyeY - 2);
      ctx.lineTo(cx + 6.5, eyeY - 2);
      ctx.stroke();
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds 16 shared non-indexed ovoid head geometries mapped into the 4×4 face atlas
 * with zero UV seam bleed onto the back or sides.
 */
function createHeadGeometryVariants(): THREE.BufferGeometry[] {
  const baseSphere = new THREE.SphereGeometry(0.132, 12, 10).toNonIndexed();
  // Natural human cranium proportion (slightly taller oval, subtly deeper front-to-back)
  baseSphere.scale(0.94, 1.1, 1.02);

  const posAttr = baseSphere.getAttribute('position') as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const cols = 4;
  const rows = 4;

  const variants: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const geo = baseSphere.clone();
    const uvs = new Float32Array(vertCount * 2);

    for (let t = 0; t < vertCount; t += 3) {
      const cz = (posAttr.getZ(t) + posAttr.getZ(t + 1) + posAttr.getZ(t + 2)) / 3;
      const isFront = cz > 0.015;

      for (let k = 0; k < 3; k++) {
        const vi = t + k;
        let lu = 0.06;
        let lv = 0.06;
        if (isFront) {
          const nx = posAttr.getX(vi) / 0.124;
          const ny = posAttr.getY(vi) / 0.145;
          lu = THREE.MathUtils.clamp(0.5 - nx * 0.44, 0.03, 0.97);
          lv = THREE.MathUtils.clamp(0.5 + ny * 0.44, 0.03, 0.97);
        }
        uvs[vi * 2] = (col + lu) / cols;
        uvs[vi * 2 + 1] = (rows - 1 - row + lv) / rows;
      }
    }

    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    variants.push(geo);
  }

  baseSphere.dispose();
  return variants;
}

/**
 * Smooth sculpted torso profiles using low-poly LatheGeometry (rounded waist, chest, shoulders).
 */
function createTorsoGeometry(kind: OutfitKind): THREE.BufferGeometry {
  const pts: THREE.Vector2[] =
    kind === 'coat'
      ? [
          new THREE.Vector2(0.01, -0.26),
          new THREE.Vector2(0.205, -0.25),
          new THREE.Vector2(0.185, -0.05),
          new THREE.Vector2(0.165, 0.14), // slight belt cinch
          new THREE.Vector2(0.198, 0.34),
          new THREE.Vector2(0.21, 0.47),
          new THREE.Vector2(0.155, 0.54),
          new THREE.Vector2(0.07, 0.555),
          new THREE.Vector2(0.01, 0.555),
        ]
      : kind === 'hoodie'
        ? [
            new THREE.Vector2(0.01, 0.0),
            new THREE.Vector2(0.175, 0.01),
            new THREE.Vector2(0.19, 0.14),
            new THREE.Vector2(0.202, 0.34),
            new THREE.Vector2(0.216, 0.47),
            new THREE.Vector2(0.165, 0.54),
            new THREE.Vector2(0.072, 0.555),
            new THREE.Vector2(0.01, 0.555),
          ]
        : [
            new THREE.Vector2(0.01, 0.0),
            new THREE.Vector2(0.162, 0.01),
            new THREE.Vector2(0.158, 0.16),
            new THREE.Vector2(0.192, 0.36),
            new THREE.Vector2(0.206, 0.48),
            new THREE.Vector2(0.15, 0.54),
            new THREE.Vector2(0.068, 0.555),
            new THREE.Vector2(0.01, 0.555),
          ];
  const geo = new THREE.LatheGeometry(pts, 12);
  // Subtle human chest oval (wider side-to-side than front-to-back)
  geo.scale(1.06, 1.0, 0.68);
  geo.computeVertexNormals();
  return geo;
}

export function createPedestrianCrowd(
  avenueCoords: number[],
  rng: () => number,
  pedCount = 56,
): PedestrianCrowdSystem {
  const group = new THREE.Group();
  const agents: PedestrianAgent[] = [];

  const faceAtlasTex = createFaceAtlasTexture();
  const sharedHeadMat = new THREE.MeshStandardMaterial({
    map: faceAtlasTex,
    roughness: 0.72,
    metalness: 0.02,
  });

  // Shared sculpted geometries (16 UV-mapped ovoid heads + rounded anatomy + 3 outfit shapes)
  const headGeos = createHeadGeometryVariants();
  const neckGeo = new THREE.CylinderGeometry(0.052, 0.064, 0.11, 8);
  const pelvisGeo = new THREE.SphereGeometry(0.145, 10, 8);
  pelvisGeo.scale(1.18, 0.65, 0.85);

  const torsoGeos: Record<OutfitKind, THREE.BufferGeometry> = {
    jacket: createTorsoGeometry('jacket'),
    hoodie: createTorsoGeometry('hoodie'),
    coat: createTorsoGeometry('coat'),
  };
  const collarGeo = new THREE.TorusGeometry(0.095, 0.024, 6, 12);
  collarGeo.rotateX(Math.PI / 2);

  // Articulated 2-segment arms & legs with hands and sneakers
  const shoulderCapGeo = new THREE.SphereGeometry(0.068, 8, 6);
  const upperArmGeo = new THREE.CylinderGeometry(0.058, 0.048, 0.28, 8);
  upperArmGeo.translate(0, -0.14, 0);
  const forearmGeo = new THREE.CylinderGeometry(0.046, 0.036, 0.26, 8);
  forearmGeo.translate(0, -0.13, 0);
  const handGeo = new THREE.SphereGeometry(0.038, 7, 6);
  handGeo.scale(0.82, 1.15, 0.62);

  const thighGeo = new THREE.CylinderGeometry(0.078, 0.062, 0.41, 8);
  thighGeo.translate(0, -0.205, 0);
  const shinGeo = new THREE.CylinderGeometry(0.06, 0.044, 0.40, 8);
  shinGeo.translate(0, -0.2, 0);
  const shoeUpperGeo = new THREE.BoxGeometry(0.092, 0.068, 0.205);
  shoeUpperGeo.translate(0, -0.02, 0.042);
  const shoeToeGeo = new THREE.SphereGeometry(0.046, 7, 6);
  shoeToeGeo.scale(1.0, 0.72, 1.25);
  shoeToeGeo.translate(0, -0.034, 0.135);
  const shoeSoleGeo = new THREE.BoxGeometry(0.098, 0.024, 0.22);
  shoeSoleGeo.translate(0, -0.058, 0.048);

  // Shared lightweight backpack
  const backpackGeo = new THREE.BoxGeometry(0.24, 0.30, 0.125);
  const packPocketGeo = new THREE.BoxGeometry(0.18, 0.12, 0.045);

  // Shared low-poly hair & headwear geometries fitted to ovoid head
  const shortHairGeo = new THREE.SphereGeometry(0.136, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.54);
  shortHairGeo.scale(0.95, 1.08, 1.03);
  const afroGeo = new THREE.IcosahedronGeometry(0.172, 1);
  const ponytailGeo = new THREE.CylinderGeometry(0.048, 0.028, 0.22, 6);
  ponytailGeo.rotateX(0.45);
  const capDomeGeo = new THREE.SphereGeometry(0.138, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.54);
  capDomeGeo.scale(0.96, 1.06, 1.04);
  const capBrimGeo = new THREE.BoxGeometry(0.21, 0.022, 0.165);
  const beanieDomeGeo = new THREE.SphereGeometry(0.141, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
  beanieDomeGeo.scale(0.96, 1.08, 1.04);
  const beanieRimGeo = new THREE.TorusGeometry(0.134, 0.024, 6, 12);
  beanieRimGeo.rotateX(Math.PI / 2);
  const hoodGeo = new THREE.SphereGeometry(0.168, 10, 8, Math.PI * 0.72, Math.PI * 1.56, 0, Math.PI * 0.8);
  hoodGeo.scale(0.96, 1.08, 1.05);
  const shadesGeo = new THREE.BoxGeometry(0.195, 0.05, 0.04);

  // Pooled materials (shared across all 56 agents for low draw-state overhead on mobile)
  const skinMats = FACE_VARIANTS.map(
    (f) => new THREE.MeshStandardMaterial({ color: f.skin, roughness: 0.72, metalness: 0.02 }),
  );
  const jacketMats = JACKET_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }),
  );
  const pantsMats = PANTS_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 }),
  );
  const shoeMats = SHOE_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 }),
  );
  const soleMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85 });
  const packMats = PACK_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }),
  );
  const hairMats = HAIR_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }),
  );
  const hatMats = HAT_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.76 }),
  );
  const shadesMat = new THREE.MeshStandardMaterial({
    color: '#0b0f17',
    roughness: 0.15,
    metalness: 0.7,
  });

  const lastOnSidewalk = new Map<
    string,
    { faceIdx: number; jacketIdx: number; pantsIdx: number; styleIdx: number; outfitIdx: number }
  >();

  const pickDifferent = (len: number, avoid: number | undefined): number => {
    let idx = Math.floor(rng() * len);
    if (avoid !== undefined && len > 1 && idx === avoid) {
      idx = (idx + 1 + Math.floor(rng() * (len - 1))) % len;
    }
    return idx;
  };

  for (let i = 0; i < pedCount; i++) {
    const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
    const roadCoord = avenueCoords[i % avenueCoords.length];
    const sideSign: 1 | -1 = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
    const dir: 1 | -1 = i % 3 === 0 ? -1 : 1;
    const sidewalkKey = `${axis}_${roadCoord}_${sideSign}`;
    const prev = lastOnSidewalk.get(sidewalkKey);

    const faceIdx = pickDifferent(headGeos.length, prev?.faceIdx);
    const jacketIdx = pickDifferent(jacketMats.length, prev?.jacketIdx);
    const pantsIdx = pickDifferent(pantsMats.length, prev?.pantsIdx);
    const styleIdx = pickDifferent(HAIR_STYLES.length, prev?.styleIdx);
    const outfitIdx = pickDifferent(OUTFIT_KINDS.length, prev?.outfitIdx);
    const shoeIdx = Math.floor(rng() * shoeMats.length);
    const packIdx = Math.floor(rng() * packMats.length);
    const hairColorIdx = Math.floor(rng() * hairMats.length);
    const hatColorIdx = Math.floor(rng() * hatMats.length);

    lastOnSidewalk.set(sidewalkKey, { faceIdx, jacketIdx, pantsIdx, styleIdx, outfitIdx });

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const heightScale = 0.91 + rng() * 0.20;
    const shoulderScale = 0.90 + rng() * 0.22;
    root.scale.set(shoulderScale, heightScale, 0.94 + rng() * 0.12);

    const jMat = jacketMats[jacketIdx];
    const pMat = pantsMats[pantsIdx];
    const sMat = skinMats[faceIdx];
    const shMat = shoeMats[shoeIdx];
    const hMat = hairMats[hairColorIdx];
    const capMat = hatMats[hatColorIdx];
    const outfit = OUTFIT_KINDS[outfitIdx];

    // Pelvis / Hips (y ~ 0.89m)
    const pelvis = new THREE.Mesh(pelvisGeo, pMat);
    pelvis.position.y = 0.89;
    bodyGroup.add(pelvis);

    // Sculpted Torso (jacket / hoodie / long coat)
    const torso = new THREE.Mesh(torsoGeos[outfit], jMat);
    torso.position.y = 0.91;
    bodyGroup.add(torso);

    const collar = new THREE.Mesh(collarGeo, outfit === 'hoodie' ? jMat : pMat);
    collar.position.y = 1.46;
    collar.scale.set(1.05, 1.0, 0.95);
    bodyGroup.add(collar);

    // Optional rounded backpack (~42% of pedestrians)
    if (rng() < 0.42) {
      const pack = new THREE.Mesh(backpackGeo, packMats[packIdx]);
      pack.position.set(0, 1.21, -0.175);
      const pocket = new THREE.Mesh(packPocketGeo, packMats[(packIdx + 1) % packMats.length]);
      pocket.position.set(0, 1.14, -0.25);
      bodyGroup.add(pack, pocket);
    }

    // Neck + Rounded UV-Mapped Head
    const neck = new THREE.Mesh(neckGeo, sMat);
    neck.position.y = 1.50;
    bodyGroup.add(neck);

    const head = new THREE.Mesh(headGeos[faceIdx], sharedHeadMat);
    head.position.y = 1.66;
    head.scale.set(1 / shoulderScale, 1 / Math.sqrt(heightScale), 1);

    const style = HAIR_STYLES[styleIdx];
    if (style === 'short') {
      const hair = new THREE.Mesh(shortHairGeo, hMat);
      hair.position.y = 0.028;
      hair.rotation.x = -0.18;
      head.add(hair);
    } else if (style === 'afro') {
      const afro = new THREE.Mesh(afroGeo, hMat);
      afro.position.set(0, 0.055, -0.02);
      head.add(afro);
    } else if (style === 'ponytail') {
      const hair = new THREE.Mesh(shortHairGeo, hMat);
      hair.position.y = 0.028;
      head.add(hair);
      const tail = new THREE.Mesh(ponytailGeo, hMat);
      tail.position.set(0, -0.015, -0.15);
      head.add(tail);
    } else if (style === 'cap') {
      const dome = new THREE.Mesh(capDomeGeo, capMat);
      dome.position.y = 0.032;
      head.add(dome);
      const brim = new THREE.Mesh(capBrimGeo, capMat);
      brim.position.set(0, 0.044, 0.13);
      brim.rotation.x = 0.12;
      head.add(brim);
    } else if (style === 'beanie') {
      const dome = new THREE.Mesh(beanieDomeGeo, capMat);
      dome.position.y = 0.036;
      head.add(dome);
      const rim = new THREE.Mesh(beanieRimGeo, capMat);
      rim.position.y = 0.046;
      head.add(rim);
    } else if (style === 'hood') {
      const hood = new THREE.Mesh(hoodGeo, jMat);
      hood.position.set(0, 0.018, -0.008);
      head.add(hood);
    }

    if (FACE_VARIANTS[faceIdx].glasses === 'none' && rng() < 0.24) {
      const visor = new THREE.Mesh(shadesGeo, shadesMat);
      visor.position.set(0, 0.018, 0.13);
      head.add(visor);
    }
    bodyGroup.add(head);

    // Build Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
    const buildArm = (sx: number) => {
      const armPivot = new THREE.Group();
      armPivot.position.set(sx * 0.228, 1.39, 0);
      const cap = new THREE.Mesh(shoulderCapGeo, jMat);
      const upper = new THREE.Mesh(upperArmGeo, jMat);
      armPivot.add(cap, upper);

      const forearmPivot = new THREE.Group();
      forearmPivot.position.set(0, -0.275, 0);
      const forearm = new THREE.Mesh(forearmGeo, outfit === 'coat' ? jMat : jMat);
      const hand = new THREE.Mesh(handGeo, sMat);
      hand.position.set(0, -0.275, 0);
      forearmPivot.add(forearm, hand);
      armPivot.add(forearmPivot);

      bodyGroup.add(armPivot);
      return { armPivot, forearmPivot };
    };

    const leftA = buildArm(-1);
    const rightA = buildArm(1);

    // Build Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Sneaker with sole)
    const buildLeg = (sx: number) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(sx * 0.095, 0.87, 0);
      const thigh = new THREE.Mesh(thighGeo, pMat);
      legPivot.add(thigh);

      const shinPivot = new THREE.Group();
      shinPivot.position.set(0, -0.40, 0);
      const shin = new THREE.Mesh(shinGeo, pMat);
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.40, 0);
      const upper = new THREE.Mesh(shoeUpperGeo, shMat);
      const toe = new THREE.Mesh(shoeToeGeo, shMat);
      const sole = new THREE.Mesh(shoeSoleGeo, soleMat);
      shoeGroup.add(upper, toe, sole);

      shinPivot.add(shin, shoeGroup);
      legPivot.add(shinPivot);
      bodyGroup.add(legPivot);
      return { legPivot, shinPivot };
    };

    const leftL = buildLeg(-1);
    const rightL = buildLeg(1);

    group.add(root);

    agents.push({
      root,
      bodyGroup,
      head,
      leftLeg: leftL.legPivot,
      rightLeg: rightL.legPivot,
      leftShin: leftL.shinPivot,
      rightShin: rightL.shinPivot,
      leftArm: leftA.armPivot,
      rightArm: rightA.armPivot,
      leftForearm: leftA.forearmPivot,
      rightForearm: rightA.forearmPivot,
      axis,
      dir,
      roadCoord,
      sideSign,
      walkPos: (rng() - 0.5) * 340,
      lateralDodge: 0,
      speed: 1.05 + rng() * 1.1,
      phase: rng() * Math.PI * 2,
      strideFreq: 4.2 + rng() * 1.5,
      swingAmp: 0.42 + rng() * 0.16,
      idleTimer: i % 5 === 0 ? 1.8 + rng() * 2.5 : 0, // a few pedestrians start paused looking around on corners
      idleCooldown: 6 + rng() * 16,
      idleLookPhase: rng() * Math.PI * 2,
      walkBlend: i % 5 === 0 ? 0 : 1,
      baseBodyY: 0,
      lastPauseNode: 99999,
    });
  }

  const update = (
    dt: number,
    playerPos: THREE.Vector3,
    sidewalkOffset: number,
    blockStep = 104,
  ) => {
    const streamRadius = blockStep * 2.15;
    for (let i = 0; i < agents.length; i++) {
      const p = agents[i];

      // Dynamically recycle pedestrians that drift far behind into the active city grid around player
      const perpCoord = p.axis === 'z' ? p.roadCoord - playerPos.x : p.roadCoord - playerPos.z;
      if (Math.abs(perpCoord) > streamRadius) {
        const baseNode = Math.round((p.axis === 'z' ? playerPos.x : playerPos.z) / blockStep);
        const shift = ((i % 3) - 1) * blockStep;
        p.roadCoord = baseNode * blockStep + shift;
      }
      const alongAnchor = p.axis === 'z' ? playerPos.z : playerPos.x;
      if (p.walkPos - alongAnchor > streamRadius) {
        p.walkPos = alongAnchor - streamRadius + 16 + (i % 7) * 6;
      } else if (alongAnchor - p.walkPos > streamRadius) {
        p.walkPos = alongAnchor + streamRadius - 16 - (i % 7) * 6;
      }

      const baseX = p.axis === 'z' ? p.roadCoord + p.sideSign * sidewalkOffset : p.walkPos;
      const baseZ = p.axis === 'z' ? p.walkPos : p.roadCoord + p.sideSign * sidewalkOffset;
      const dPlayer = Math.hypot(baseX - playerPos.x, baseZ - playerPos.z);

      // Pause briefly to look around at corners (unless dodging an oncoming car!)
      if (dPlayer < 12) {
        p.idleTimer = 0;
      } else if (p.idleTimer > 0) {
        p.idleTimer = Math.max(0, p.idleTimer - dt);
        p.idleLookPhase += dt * 1.45;
      } else {
        p.idleCooldown -= dt;
        const nearCorner = Math.abs(((p.walkPos % blockStep) + blockStep) % blockStep - blockStep * 0.5) > blockStep * 0.34;
        if (p.idleCooldown <= 0 && nearCorner) {
          const nodeKey = Math.round(p.walkPos / blockStep);
          if (nodeKey !== p.lastPauseNode) {
            p.lastPauseNode = nodeKey;
            p.idleTimer = 2.6 + (i % 3) * 1.1;
            p.idleCooldown = 14 + (i % 5) * 3.5;
          }
        }
      }

      const isWalking = p.idleTimer <= 0;
      p.walkBlend = THREE.MathUtils.damp(p.walkBlend, isWalking ? 1 : 0, 5.5, dt);

      if (isWalking) {
        p.phase += dt * p.speed * p.strideFreq;
        p.walkPos += p.dir * p.speed * dt;
      }

      const targetDodge = dPlayer < 12 ? 1.85 : 0;
      p.lateralDodge = THREE.MathUtils.damp(p.lateralDodge, targetDodge, 7, dt);

      const finalX = p.axis === 'z' ? baseX + p.sideSign * p.lateralDodge : baseX;
      const finalZ = p.axis === 'z' ? baseZ : baseZ + p.sideSign * p.lateralDodge;
      p.root.position.set(finalX, 0.24, finalZ);
      p.root.rotation.y =
        p.axis === 'z' ? (p.dir === 1 ? 0 : Math.PI) : (p.dir === 1 ? Math.PI / 2 : -Math.PI / 2);

      // Smooth natural walk cycle + articulated elbow/knee bends + slight body bob/twist
      const wb = p.walkBlend;
      const sinP = Math.sin(p.phase);
      const swing = sinP * p.swingAmp * wb;
      const legBob = Math.abs(sinP) * 0.032 * wb;
      const idleBreath = Math.sin(p.idleLookPhase * 1.55) * 0.008 * (1 - wb);

      p.bodyGroup.position.y = p.baseBodyY + legBob + idleBreath;
      p.bodyGroup.rotation.y = -sinP * 0.065 * wb;

      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
      // Natural knee bend backwards when leg lifts
      p.leftShin.rotation.x = Math.max(0, -sinP) * 0.56 * wb;
      p.rightShin.rotation.x = Math.max(0, sinP) * 0.56 * wb;

      const leftArmSwing = -swing * 0.78;
      const rightArmSwing = swing * 0.78;
      p.leftArm.rotation.x = leftArmSwing;
      p.rightArm.rotation.x = rightArmSwing;
      // Subtle forward elbow bend while walking & relaxed slight bend while idle
      p.leftForearm.rotation.x = -0.14 - Math.max(0, -leftArmSwing) * 0.75 * wb;
      p.rightForearm.rotation.x = -0.14 - Math.max(0, -rightArmSwing) * 0.75 * wb;

      // Subtle looking-around head turn when paused at corners
      p.head.rotation.y = THREE.MathUtils.damp(
        p.head.rotation.y,
        isWalking ? 0 : Math.sin(p.idleLookPhase) * 0.55,
        4.5,
        dt,
      );
      p.head.rotation.x = THREE.MathUtils.damp(
        p.head.rotation.x,
        isWalking ? 0 : Math.sin(p.idleLookPhase * 0.6) * 0.08,
        4.5,
        dt,
      );
    }
  };

  const dispose = () => {
    faceAtlasTex.dispose();
    sharedHeadMat.dispose();
    headGeos.forEach((g) => g.dispose());
    neckGeo.dispose();
    pelvisGeo.dispose();
    torsoGeos.jacket.dispose();
    torsoGeos.hoodie.dispose();
    torsoGeos.coat.dispose();
    collarGeo.dispose();
    shoulderCapGeo.dispose();
    upperArmGeo.dispose();
    forearmGeo.dispose();
    handGeo.dispose();
    thighGeo.dispose();
    shinGeo.dispose();
    shoeUpperGeo.dispose();
    shoeToeGeo.dispose();
    shoeSoleGeo.dispose();
    backpackGeo.dispose();
    packPocketGeo.dispose();
    shortHairGeo.dispose();
    afroGeo.dispose();
    ponytailGeo.dispose();
    capDomeGeo.dispose();
    capBrimGeo.dispose();
    beanieDomeGeo.dispose();
    beanieRimGeo.dispose();
    hoodGeo.dispose();
    shadesGeo.dispose();
    skinMats.forEach((m) => m.dispose());
    jacketMats.forEach((m) => m.dispose());
    pantsMats.forEach((m) => m.dispose());
    shoeMats.forEach((m) => m.dispose());
    soleMat.dispose();
    packMats.forEach((m) => m.dispose());
    hairMats.forEach((m) => m.dispose());
    hatMats.forEach((m) => m.dispose());
    shadesMat.dispose();
  };

  return { group, agents, update, dispose };
}
