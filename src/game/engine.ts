import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createNightCityEnvTexture } from './textures.ts';
import { CAR_PAINTS, CarPaintFinish, createPlayerCar, PlayerCarRig } from './carModel.ts';
import { CarId, CarSpec, getCarSpec } from './dealership.ts';
import { HALF_DRIVE_WIDTH, LANE_CENTERS, NightTrack, createNightTrack } from './track.ts';
import { createOpenWorldCity, OpenWorldCity } from './openWorldCity.ts';
import {
  createScenicHighway,
  SCENIC_HALF_DRIVE_WIDTH,
  ScenicBiome,
  ScenicHighwaySystem,
} from './scenicHighway.ts';
import { createPolicePursuitSystem, PolicePursuitSystem } from './police.ts';
import { createTrafficSystem, TrafficSystem } from './traffic.ts';
import { createRivalSystem, RivalSystem } from './rivals.ts';
import { createParticleSystems, ParticleSystems } from './particles.ts';
import { createLightTrailSystem, LightTrailSystem } from './lightTrails.ts';
import { createNightSky, NightSkySystem } from './sky.ts';
import { makeOBB, testOBBOverlap, testOBBvsAABB } from './collision.ts';
import { defaultAudioHooks, ExternalAudioHooks, RacingAudioEngine } from './audio.ts';

export type CameraMode = 'chase' | 'close' | 'hood' | 'bumper';
export type GameMode = 'city' | 'scenic' | 'race' | 'endless';
export type WeatherLabel = 'Clear' | 'Drizzle' | 'Storm';

export interface TouchInputState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  drift: boolean;
  nitro: boolean;
}

export interface RaceStanding {
  name: string;
  isPlayer: boolean;
  accentColor: string;
  position: number;
  time: number | null;
}

export interface HudSnapshot {
  speedKmh: number;
  gear: number;
  gearLabel: string; // 'R', '1'..'6'
  rpm: number;
  nitro: number;
  nitroActive: boolean;
  mode: GameMode;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  lapTime: number;
  raceTime: number;
  bestLap: number | null;
  bestRaceTime: number | null;
  distanceKm: number;
  drifting: boolean;
  score: number;
  combo: number;
  popupText: string | null;
  popupPoints: number;
  popupSeq: number;
  countdownLabel: string | null;
  finished: boolean;
  standings: RaceStanding[];
  cameraMode: CameraMode;
  weatherLabel: WeatherLabel;
  biomeLabel: ScenicBiome | null;
  wantedStars: number;
  policeChasing: boolean;
  hazardAhead: boolean;
  muted: boolean;
  started: boolean;
  activeCarId: CarId;
}

export interface GameEngineHandle {
  startRace: (mode: GameMode) => void;
  setModePreview: (mode: GameMode) => void;
  resetCar: () => void;
  returnToMenu: () => void;
  cycleCamera: () => CameraMode;
  setCameraMode: (mode: CameraMode) => void;
  setPaint: (finish: CarPaintFinish) => void;
  setCar: (carId: CarId, paint?: CarPaintFinish) => void;
  setShowroomMode: (active: boolean) => void;
  setHeadlightTint: (hex: string) => void;
  setTaillightTint: (hex: string) => void;
  toggleMute: () => boolean;
  setTouchInput: (partial: Partial<TouchInputState>) => void;
  loadCustomCarGLB: (file: File) => Promise<void>;
  attachAudioHooks: (hooks: ExternalAudioHooks) => void;
  dispose: () => void;
}

// Cinematic speed-based radial motion blur + subtle trickling rain water droplets on camera lens
const RainMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeedKick: { value: 0.0 },
    uTime: { value: 0.0 },
    uRainIntensity: { value: 0.6 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSpeedKick;
    uniform float uTime;
    uniform float uRainIntensity;
    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    // Subtle rain droplets running down screen edges (keeps center crisp & readable)
    vec2 lensDroplets(vec2 uv, float t) {
      vec2 grid = vec2(14.0, 6.0);
      vec2 st = uv * grid;
      float rowId = floor(st.x);
      float dropSpeed = 0.25 + hash21(vec2(rowId, 7.1)) * 0.25;
      st.y += t * dropSpeed;
      vec2 id = floor(st);
      vec2 gv = fract(st) - 0.5;
      float n = hash21(id);
      if (n < 0.72) return vec2(0.0);
      float xOff = (n - 0.86) * 0.9;
      float yOff = sin(t * 1.4 + n * 40.0) * 0.14;
      vec2 d = gv - vec2(xOff, yOff);
      d.y *= 1.55;
      float dist = length(d);
      float mask = smoothstep(0.11, 0.02, dist);
      // Attenuate droplets near dead center so gameplay stays razor sharp
      float edgeFade = smoothstep(0.18, 0.58, length(uv - 0.5));
      return d * mask * 0.032 * edgeFade;
    }

    void main() {
      vec2 dropOff = lensDroplets(vUv, uTime) * smoothstep(0.28, 0.95, uRainIntensity);
      vec2 uv = clamp(vUv + dropOff, vec2(0.002), vec2(0.998));

      vec2 center = uv - 0.5;
      float dist = length(center);

      // Subtle radial speed motion blur + micro chromatic fringe at high speed / nitro
      vec2 blurStep = center * uSpeedKick * dist * 0.015;
      vec3 col = texture2D(tDiffuse, uv).rgb * 0.44;
      col += texture2D(tDiffuse, clamp(uv - blurStep * 0.65, 0.002, 0.998)).rgb * 0.28;
      col += texture2D(tDiffuse, clamp(uv - blurStep * 1.35, 0.002, 0.998)).rgb * 0.18;
      float bShift = texture2D(tDiffuse, clamp(uv + blurStep * 0.55, 0.002, 0.998)).b;
      col.b = mix(col.b, bShift, clamp(uSpeedKick * 0.35, 0.0, 0.35));
      col += texture2D(tDiffuse, clamp(uv + blurStep * 0.5, 0.002, 0.998)).rgb * 0.10;

      // Subtle specular glint on droplets
      col += vec3(0.55, 0.68, 0.9) * length(dropOff) * 3.8;

      // Measured dark night vignette
      float vig = smoothstep(0.98, 0.34, dist * (1.02 + uSpeedKick * 0.12));
      col *= mix(0.64, 1.0, vig);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const GEAR_RATIOS = [0, 68, 118, 170, 224, 276, 336];
const BEST_LAP_KEY = 'nocturne_expressway_best_lap_v1';
const BEST_RACE_KEY = 'nocturne_expressway_best_race_v2';
const TOTAL_LAPS = 3;
const PLAYER_HALF_W = 1.04;
const PLAYER_HALF_L = 2.38;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _wheelWorld = new THREE.Vector3();
const _downVec = new THREE.Vector3(0, -1, 0);
const _upVec = new THREE.Vector3(0, 1, 0);
const _sparkNormal = new THREE.Vector3();
const _tailLeft = new THREE.Vector3();
const _tailRight = new THREE.Vector3();
const _streakLeft = new THREE.Vector3();
const _streakRight = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function createGameEngine(
  container: HTMLElement,
  onHudUpdate: (snapshot: HudSnapshot) => void,
  onContextLost?: () => void,
  initialCarId: CarId = 'lamborghini',
  initialPaint: CarPaintFinish = CAR_PAINTS[0],
  onCashEarned?: (amount: number) => void,
): GameEngineHandle {
  const isSoftwareGl = detectSoftwareGl();
  const isMobileTouch =
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.innerWidth < 820;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.setPixelRatio(isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);
  renderer.setSize(width, height);
  container.appendChild(renderer.domElement);

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    onContextLost?.();
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050914');
  scene.fog = new THREE.FogExp2('#070d1b', 0.0028);

  const envTex = createNightCityEnvTexture(renderer);
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(64, width / height, 0.2, 1600);

  // Cool moonlight + ambient fill paired against warm amber streetlamps
  const hemiLight = new THREE.HemisphereLight('#8eb4eb', '#263044', 1.08);
  scene.add(hemiLight);

  const moonKey = new THREE.DirectionalLight('#c4daff', 1.72);
  moonKey.position.set(34, 62, -55);
  moonKey.castShadow = !isSoftwareGl;
  moonKey.shadow.mapSize.width = 512;
  moonKey.shadow.mapSize.height = 512;
  moonKey.shadow.camera.near = 5;
  moonKey.shadow.camera.far = 160;
  const sd = 28;
  moonKey.shadow.camera.left = -sd;
  moonKey.shadow.camera.right = sd;
  moonKey.shadow.camera.top = sd;
  moonKey.shadow.camera.bottom = -sd;
  moonKey.shadow.bias = -0.0005;
  moonKey.shadow.normalBias = 0.025;
  scene.add(moonKey);
  scene.add(moonKey.target);

  const rimLight = new THREE.DirectionalLight('#f59e0b', 0.48);
  rimLight.position.set(-24, 14, 34);
  scene.add(rimLight);

  // Glowing full Moon, drifting clouds & starfield
  const nightSky: NightSkySystem = createNightSky();
  scene.add(nightSky.group);

  // Both worlds initialized cleanly so switching Open World <-> Highway Race is instant
  const track: NightTrack = createNightTrack(renderer, isSoftwareGl);
  scene.add(track.group);

  const city: OpenWorldCity = createOpenWorldCity(renderer, isSoftwareGl);
  scene.add(city.group);

  const scenic: ScenicHighwaySystem = createScenicHighway(renderer);
  scene.add(scenic.group);

  const police: PolicePursuitSystem = createPolicePursuitSystem(3);
  scene.add(police.group);

  let activeCarSpec: CarSpec = getCarSpec(initialCarId);
  const car: PlayerCarRig = createPlayerCar(initialPaint, initialCarId);
  scene.add(car.root);

  const traffic: TrafficSystem = createTrafficSystem(track);
  scene.add(traffic.group);

  const rivals: RivalSystem = createRivalSystem(track);
  scene.add(rivals.group);

  const particles: ParticleSystems = createParticleSystems();
  scene.add(particles.group);

  const lightTrails: LightTrailSystem = createLightTrailSystem(10);
  scene.add(lightTrails.group);

  const audio: RacingAudioEngine = defaultAudioHooks;

  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let lensPass: ShaderPass | null = null;

  if (!isSoftwareGl) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width * 0.65, height * 0.65),
      0.22,
      0.26,
      0.94,
    );
    composer.addPass(bloomPass);
    lensPass = new ShaderPass(RainMotionBlurShader);
    composer.addPass(lensPass);
    composer.addPass(new OutputPass());
  }

  // Input State
  const keys = new Set<string>();
  const touchInput: TouchInputState = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    drift: false,
    nitro: false,
  };

  let cameraMode: CameraMode = 'chase';
  let gameMode: GameMode = 'scenic'; // Default into cinematic Desert & Mountains Highway!
  let started = false;
  let finished = false;
  let countdownTimer = 0;
  let lastCountdownStep = 4;
  let goBannerTimer = 0;
  let introAngle = 0.42;
  let introBlend = 0;
  let showroomMode = false;

  // Driving Physics State
  const carPos = new THREE.Vector3();
  const carVel = new THREE.Vector3();
  let carYaw = 0;
  let yawVel = 0;
  let steerAngle = 0;
  let visualSteerWheel = 0;
  let wheelSpinAngle = 0;
  let pitchAngle = 0;
  let rollAngle = 0;
  let heaveOffset = 0;
  let prevSpeedMs = 0;
  let gear = 1;
  let gearLabel = '1';
  let isReversing = false;
  let rpm = 0.16;
  let nitro = 1.0;
  let nitroVisual = 0;
  let trackHintIdx = 0;
  let lastTrackU = 0;
  let playerLap = 1;
  let playerProgress = 0;
  let lapTime = 0;
  let raceTime = 0;
  let playerFinishTime: number | null = null;
  let distanceMeters = 0;

  let score = 0;
  let combo = 1;
  let comboTimer = 0;
  let driftScoreAccum = 0;
  let popupText: string | null = null;
  let popupPoints = 0;
  let popupSeq = 0;
  let popupClearTimer = 0;
  let nearMissFovKick = 0;

  let bestLap: number | null = (() => {
    try {
      const saved = window.localStorage.getItem(BEST_LAP_KEY);
      const parsed = saved ? Number(saved) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  })();

  let bestRaceTime: number | null = (() => {
    try {
      const saved = window.localStorage.getItem(BEST_RACE_KEY);
      const parsed = saved ? Number(saved) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  })();

  let shakeIntensity = 0;
  let driftAmount = 0;
  let brakeIntensity = 0;
  let prevNitroActive = false;
  let weatherIntensity = 0.0;
  let weatherLabel: WeatherLabel = 'Clear';
  let hazardAhead = false;
  let lastShiftGear = 1;
  let hudAccum = 0;
  let elapsedTime = 0;
  let currentPosition = 1;
  let cachedStandings: RaceStanding[] = [];

  const raycaster = new THREE.Raycaster();
  raycaster.far = 2.0;

  const camPosSmooth = new THREE.Vector3();
  const camLookSmooth = new THREE.Vector3();
  let camFovSmooth = 64;

  let biomeLabel: ScenicBiome | null = null;
  let currentSlopePitch = 0;
  let waterfallProximity = 0;

  const _cityFogCol = new THREE.Color('#070d1b');
  const _desertFogCol = new THREE.Color('#342119');
  const _plainsFogCol = new THREE.Color('#0c1a22');
  const _mtnFogCol = new THREE.Color('#0d192b');
  const _targetFogCol = new THREE.Color('#342119');
  const _zenithCity = new THREE.Color('#040814');
  const _zenithDesert = new THREE.Color('#090d1f');
  const _zenithPlains = new THREE.Color('#040c18');
  const _zenithMtn = new THREE.Color('#050b1c');
  const _targetZenithCol = new THREE.Color('#090d1f');
  const _skyZenithSmooth = new THREE.Color('#090d1f');
  const _moonCity = new THREE.Color('#c4daff');
  const _moonDesert = new THREE.Color('#ffdfb3');
  const _moonPlains = new THREE.Color('#bce5f7');
  const _moonMtn = new THREE.Color('#cfe6ff');
  const _targetMoonCol = new THREE.Color('#ffdfb3');

  const syncWorldVisibility = () => {
    const inCity = gameMode === 'city';
    const inScenic = gameMode === 'scenic';
    city.group.visible = inCity;
    police.group.visible = inCity;
    scenic.group.visible = inScenic;
    track.group.visible = !inCity && !inScenic;
    traffic.group.visible = !inCity && !inScenic;
    rivals.setVisible(gameMode === 'race');
  };

  const pushPopup = (text: string, points: number) => {
    popupText = text;
    popupPoints = points;
    popupSeq++;
    popupClearTimer = 1.65;
  };

  const awardComboPoints = (label: string, basePts: number, refillNitro = 0) => {
    comboTimer = 4.2;
    const pts = Math.round(basePts * combo);
    score += pts;
    combo = Math.min(8, combo + 1);
    if (refillNitro > 0) nitro = Math.min(1, nitro + refillNitro);
    onCashEarned?.(Math.max(25, Math.round(pts * 0.45)));
    pushPopup(label, pts);
  };

  const placeCarOnStart = (withCountdown: boolean, preserveIntroCam = false) => {
    syncWorldVisibility();

    if (gameMode === 'city') {
      carPos.set(-4.2, 0, 48);
      carYaw = 0;
      city.resetTraffic();
      police.reset();
      biomeLabel = null;
      currentSlopePitch = 0;
    } else if (gameMode === 'scenic') {
      scenic.reset();
      const sp = scenic.sampleAtZ(0);
      // Center car on the wide scenic highway during intro/showroom so camera stays safely inside guardrails
      carPos.set(sp.centerX + (started ? -3.8 : 0.0), sp.y, 0);
      carYaw = Math.atan2(-sp.forwardX, -sp.forwardZ);
      biomeLabel = sp.biome;
      currentSlopePitch = 0;
      if (sp.biome === 'Desert') {
        weatherIntensity = 0;
        weatherLabel = 'Clear';
      }
    } else {
      const startPt = _tmpVec;
      const startTan = _tmpVec2;
      const startRight = _right;
      track.sampleAtU(0.0, startPt, startTan, startRight);
      carPos.set(
        startPt.x + startRight.x * LANE_CENTERS[1],
        0,
        startPt.z + startRight.z * LANE_CENTERS[1],
      );
      carYaw = Math.atan2(-startTan.x, -startTan.z);
      rivals.reset();
      traffic.reset();
      biomeLabel = null;
      currentSlopePitch = 0;
    }

    carVel.set(0, 0, 0);
    yawVel = 0;
    steerAngle = 0;
    pitchAngle = 0;
    rollAngle = 0;
    heaveOffset = 0;
    prevSpeedMs = 0;
    gear = 1;
    gearLabel = '1';
    isReversing = false;
    lastShiftGear = 1;
    rpm = 0.16;
    nitro = 1.0;
    nitroVisual = 0;
    trackHintIdx = 0;
    lastTrackU = 0;
    playerLap = 1;
    playerProgress = 0;
    lapTime = 0;
    raceTime = 0;
    playerFinishTime = null;
    distanceMeters = 0;
    score = 0;
    combo = 1;
    comboTimer = 0;
    driftScoreAccum = 0;
    popupText = null;
    popupClearTimer = 0;
    nearMissFovKick = 0;
    shakeIntensity = 0;
    driftAmount = 0;
    finished = false;

    if (withCountdown && gameMode === 'race') {
      countdownTimer = 3.0;
      lastCountdownStep = 4;
      goBannerTimer = 0;
    } else {
      countdownTimer = 0;
      lastCountdownStep = 0;
      goBannerTimer = withCountdown && gameMode !== 'city' ? 0.85 : 0;
    }

    car.root.position.copy(carPos);
    car.root.rotation.y = carYaw;
    car.root.updateMatrixWorld();
    car.setReverseLight(false);

    const [tx, ty, tz] = activeCarSpec.tailAnchor;
    _tailLeft.set(-tx, ty, tz);
    _tailRight.set(tx, ty, tz);
    car.root.localToWorld(_tailLeft);
    car.root.localToWorld(_tailRight);
    lightTrails.resetPlayer(_tailLeft, _tailRight);

    prevNitroActive = false;
    hazardAhead = false;

    if (!preserveIntroCam) {
      _forward.set(-Math.sin(carYaw), 0, -Math.cos(carYaw));
      _right.set(Math.cos(carYaw), 0, -Math.sin(carYaw));
      if (!started) {
        camPosSmooth.set(
          carPos.x - _right.x * 2.8 - _forward.x * (7.1 + activeCarSpec.cameraDistBias),
          carPos.y + 2.2 + activeCarSpec.cameraHeightBias * 0.65,
          carPos.z - _right.z * 2.8 - _forward.z * (7.1 + activeCarSpec.cameraDistBias),
        );
        camLookSmooth.set(carPos.x, carPos.y + 0.85 + activeCarSpec.cameraHeightBias * 0.5, carPos.z);
      } else {
        camPosSmooth.set(carPos.x - _forward.x * 8.1, carPos.y + 2.18, carPos.z - _forward.z * 8.1);
        camLookSmooth.set(carPos.x + _forward.x * 11, carPos.y + 1.12, carPos.z + _forward.z * 11);
      }
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
    }
  };

  placeCarOnStart(false);
  if (!isSoftwareGl) renderer.compile(scene, camera);

  // Solid SAT OBB collision response (zero ghosting / clipping / sticking!)
  const resolveSolidOBBCollision = (
    otherX: number,
    otherZ: number,
    otherHalfW: number,
    otherHalfL: number,
    otherYaw: number,
    otherSpeedMs: number,
  ) => {
    const pOBB = makeOBB(carPos.x, carPos.z, activeCarSpec.halfWidth || PLAYER_HALF_W, activeCarSpec.halfLength || PLAYER_HALF_L, carYaw);
    const oOBB = makeOBB(otherX, otherZ, otherHalfW, otherHalfL, otherYaw);
    const res = testOBBOverlap(pOBB, oOBB);
    if (!res.collided) return;

    // Immediately push completely clear along minimum translation vector
    const push = res.depth + 0.14;
    carPos.x += res.nx * push;
    carPos.z += res.nz * push;

    // Keep inside road barriers on circuit highway modes
    if (gameMode === 'race' || gameMode === 'endless') {
      const tInfo = track.getNearestPointInfo(carPos, trackHintIdx);
      if (Math.abs(tInfo.lateral) > HALF_DRIVE_WIDTH - 0.15) {
        const side = Math.sign(tInfo.lateral);
        const exc = Math.abs(tInfo.lateral) - (HALF_DRIVE_WIDTH - 0.15);
        carPos.x -= tInfo.sample.right.x * side * exc;
        carPos.z -= tInfo.sample.right.z * side * exc;
      }
    }

    // Physical bounce impulse + velocity bleed
    const vn = carVel.x * res.nx + carVel.z * res.nz;
    if (vn < 0) {
      const restitution = 1.45;
      carVel.x -= res.nx * vn * restitution;
      carVel.z -= res.nz * vn * restitution;
    }
    const pushVel = Math.max(4.5, Math.abs(carVel.length() - otherSpeedMs) * 0.25);
    carVel.x += res.nx * pushVel;
    carVel.z += res.nz * pushVel;
    carVel.multiplyScalar(0.84);

    const force = THREE.MathUtils.clamp(Math.abs(vn) / 18 + 0.28, 0.28, 1.0);
    shakeIntensity = Math.max(shakeIntensity, force * 0.48);
    audio.triggerImpact(force);

    _sparkNormal.set(res.nx, 0.35, res.nz);
    _tmpVec.set(carPos.x - res.nx * 0.9, 0.5, carPos.z - res.nz * 0.9);
    particles.emitSparks(_tmpVec, _sparkNormal, 14);
  };

  const computeStandings = () => {
    const entries: Array<{
      name: string;
      isPlayer: boolean;
      accentColor: string;
      progress: number;
      time: number | null;
    }> = [
      {
        name: 'You',
        isPlayer: true,
        accentColor: '#f59e0b',
        progress: playerFinishTime !== null ? TOTAL_LAPS + 10 - playerFinishTime * 0.001 : playerProgress,
        time: playerFinishTime,
      },
      ...rivals.rivals.map((r) => ({
        name: r.spec.name,
        isPlayer: false,
        accentColor: r.spec.accentColor,
        progress: r.finishTime !== null ? TOTAL_LAPS + 10 - r.finishTime * 0.001 : r.totalProgress,
        time: r.finishTime,
      })),
    ];

    entries.sort((a, b) => b.progress - a.progress);
    cachedStandings = entries.map((e, i) => ({
      name: e.name,
      isPlayer: e.isPlayer,
      accentColor: e.accentColor,
      position: i + 1,
      time: e.time,
    }));
    const me = cachedStandings.find((s) => s.isPlayer);
    currentPosition = me ? me.position : 1;
  };

  const getCountdownLabel = (): string | null => {
    if (countdownTimer > 0) return String(Math.ceil(countdownTimer));
    if (goBannerTimer > 0) return 'GO!';
    return null;
  };

  const buildHudSnapshot = (speedKmh: number, nitroActive: boolean): HudSnapshot => ({
    speedKmh: Math.round(speedKmh),
    gear,
    gearLabel,
    rpm,
    nitro,
    nitroActive,
    mode: gameMode,
    lap: Math.min(playerLap, TOTAL_LAPS),
    totalLaps: TOTAL_LAPS,
    position: currentPosition,
    totalRacers: gameMode === 'race' ? 4 : 1,
    lapTime,
    raceTime,
    bestLap,
    bestRaceTime,
    distanceKm: distanceMeters / 1000,
    drifting: driftAmount > 0.28,
    score,
    combo,
    popupText,
    popupPoints,
    popupSeq,
    countdownLabel: getCountdownLabel(),
    finished,
    standings: cachedStandings,
    cameraMode,
    weatherLabel,
    biomeLabel,
    wantedStars: gameMode === 'city' ? police.wantedStars : 0,
    policeChasing: gameMode === 'city' ? police.chasing : false,
    hazardAhead,
    muted: audio.isMuted(),
    started,
    activeCarId: activeCarSpec.id,
  });

  const stepPhysics = (dt: number) => {
    elapsedTime += dt;

    let controlsLocked = false;
    if (started && countdownTimer > 0) {
      controlsLocked = true;
      countdownTimer = Math.max(0, countdownTimer - dt);
      const step = Math.ceil(countdownTimer);
      if (step < lastCountdownStep && step >= 1) {
        lastCountdownStep = step;
        audio.triggerCountdownBeep(false);
      }
      if (countdownTimer === 0) {
        lastCountdownStep = 0;
        goBannerTimer = 0.95;
        audio.triggerCountdownBeep(true);
      }
    } else if (goBannerTimer > 0) {
      goBannerTimer = Math.max(0, goBannerTimer - dt);
    }

    if (popupClearTimer > 0) {
      popupClearTimer -= dt;
      if (popupClearTimer <= 0) popupText = null;
    }

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 1;
    }

    let throttle = 0;
    let brake = 0;
    let steerInput = 0;
    let handbrake = false;
    let wantNitro = false;

    if (started && !controlsLocked && !finished) {
      if (keys.has('KeyW') || keys.has('ArrowUp') || touchInput.gas) throttle = 1;
      if (keys.has('KeyS') || keys.has('ArrowDown') || touchInput.brake) brake = 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft') || touchInput.left) steerInput += 1;
      if (keys.has('KeyD') || keys.has('ArrowRight') || touchInput.right) steerInput -= 1;
      handbrake = keys.has('Space') || touchInput.drift;
      wantNitro = (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchInput.nitro) && nitro > 0.03;
    } else if (!started) {
      // Parked hero showcase for live orbiting intro camera with lights and wet reflections active
      throttle = 0;
      steerInput = 0;
      brake = 0;
      rpm = 0.16 + Math.sin(elapsedTime * 2.4) * 0.015;
    } else if (finished) {
      // Smooth autonomous attract cruise after finishing race
      if (gameMode === 'city') {
        throttle = 0.42;
        steerInput = 0;
      } else if (gameMode === 'scenic') {
        const sp = scenic.sampleAtZ(carPos.z - 12);
        const targetX = sp.centerX - 3.6;
        const dx = targetX - carPos.x;
        const desiredYaw = Math.atan2(-sp.forwardX - dx * 0.08, -sp.forwardZ);
        let yawErr = desiredYaw - carYaw;
        while (yawErr > Math.PI) yawErr -= Math.PI * 2;
        while (yawErr < -Math.PI) yawErr += Math.PI * 2;
        steerInput = THREE.MathUtils.clamp(yawErr * 2.2, -0.5, 0.5);
        throttle = 0.56;
      } else {
        const info = track.getNearestPointInfo(carPos, trackHintIdx);
        trackHintIdx = info.index;
        const targetLane = LANE_CENTERS[2];
        const latErr = info.lateral - targetLane;
        const lookU = (info.sample.u + 0.014) % 1;
        track.sampleAtU(lookU, _tmpVec, _tmpVec2, _right);
        const desiredYaw = Math.atan2(-_tmpVec2.x, -_tmpVec2.z);
        let yawErr = desiredYaw - carYaw;
        while (yawErr > Math.PI) yawErr -= Math.PI * 2;
        while (yawErr < -Math.PI) yawErr += Math.PI * 2;
        steerInput = THREE.MathUtils.clamp(yawErr * 2.1 + latErr * 0.08, -0.5, 0.5);
        throttle = 0.45;
      }
    }

    const nitroActive = wantNitro && throttle > 0.1 && !controlsLocked && !isReversing;
    if (nitroActive && !prevNitroActive) {
      shakeIntensity = Math.max(shakeIntensity, 0.22);
    }
    prevNitroActive = nitroActive;
    if (nitroActive) nitro = Math.max(0, nitro - dt * 0.28);
    else nitro = Math.min(1, nitro + dt * (0.042 + driftAmount * 0.14));
    nitroVisual = THREE.MathUtils.damp(nitroVisual, nitroActive ? 1 : 0, 12, dt);

    _forward.set(-Math.sin(carYaw), 0, -Math.cos(carYaw));
    _right.set(Math.cos(carYaw), 0, -Math.sin(carYaw));

    let forwardSpeed = carVel.dot(_forward);
    let lateralSpeed = carVel.dot(_right);

    const absSpeed = Math.abs(forwardSpeed);
    const speedSteerScale = THREE.MathUtils.lerp(1.0, 0.42, Math.min(absSpeed / 82, 1));
    const maxSteer = 0.56 * speedSteerScale;
    steerAngle = THREE.MathUtils.damp(steerAngle, steerInput * maxSteer, 10, dt);
    visualSteerWheel = THREE.MathUtils.damp(visualSteerWheel, steerInput * 1.45, 11, dt);

    if (controlsLocked) {
      forwardSpeed = 0;
      lateralSpeed = 0;
      isReversing = false;
      const revTarget = keys.has('KeyW') || keys.has('ArrowUp') || touchInput.gas ? 0.78 : 0.18;
      rpm = THREE.MathUtils.damp(rpm, revTarget, 10, dt);
      brakeIntensity = THREE.MathUtils.damp(brakeIntensity, 1.0, 12, dt);
    } else {
      const engineForce = throttle * (nitroActive ? activeCarSpec.nitroForce : activeCarSpec.engineForce);
      const maxSpeedMs = started && !finished ? (nitroActive ? activeCarSpec.nitroMaxSpeedMs : activeCarSpec.maxSpeedMs) : 34;
      let accel = 0;

      if (throttle > 0) {
        if (forwardSpeed < maxSpeedMs) {
          const powerFalloff = 1 - Math.pow(Math.max(0, forwardSpeed) / (maxSpeedMs + 8), 2.2);
          accel += engineForce * powerFalloff;
        }
        if (forwardSpeed < -0.5) accel += 24; // quickly brake out of reverse
        isReversing = false;
      }

      if (brake > 0) {
        if (forwardSpeed > 1.2) {
          accel -= brake * activeCarSpec.brakeForce;
          brakeIntensity = THREE.MathUtils.damp(brakeIntensity, 1.0, 16, dt);
          isReversing = false;
        } else {
          // Engage Reverse Gear (R) smoothly!
          isReversing = true;
          accel -= brake * 18.0;
          brakeIntensity = THREE.MathUtils.damp(brakeIntensity, 0.8, 14, dt);
        }
      } else {
        if (forwardSpeed > -0.6) isReversing = false;
        if (handbrake || driftAmount > 0.32) {
          if (handbrake) accel -= Math.sign(forwardSpeed) * 14.0;
          brakeIntensity = THREE.MathUtils.damp(brakeIntensity, 1.0, 16, dt);
        } else {
          brakeIntensity = THREE.MathUtils.damp(brakeIntensity, 0.0, 10, dt);
        }
      }

      const drag = forwardSpeed * 0.095 + forwardSpeed * Math.abs(forwardSpeed) * 0.0024;
      forwardSpeed += (accel - drag) * dt;
      // Reverse capped at -11 m/s (~40 km/h)
      forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, -11.5, maxSpeedMs + 4);

      const turnDir = forwardSpeed >= -0.2 ? 1 : -1;
      const turnFactor = THREE.MathUtils.clamp(absSpeed / 10, 0, 1) * turnDir;
      const targetYawRate = steerAngle * (handbrake ? activeCarSpec.driftTurnRate : activeCarSpec.turnRate) * turnFactor;
      yawVel = THREE.MathUtils.damp(yawVel, targetYawRate, handbrake ? 5.5 : 8.5, dt);
      carYaw += yawVel * dt;

      const lateralGrip = handbrake ? activeCarSpec.driftGrip : activeCarSpec.lateralGrip;
      lateralSpeed = THREE.MathUtils.damp(lateralSpeed, 0, lateralGrip, dt);
    }

    _forward.set(-Math.sin(carYaw), 0, -Math.cos(carYaw));
    _right.set(Math.cos(carYaw), 0, -Math.sin(carYaw));
    carVel.set(
      _forward.x * forwardSpeed + _right.x * lateralSpeed,
      0,
      _forward.z * forwardSpeed + _right.z * lateralSpeed,
    );

    carPos.addScaledVector(carVel, dt);
    if (gameMode !== 'scenic') carPos.y = 0;

    if (started && !controlsLocked && !finished) {
      distanceMeters += Math.abs(forwardSpeed) * dt;
      raceTime += dt;
      lapTime += dt;
    }

    waterfallProximity = 0;

    // World-specific collision, streaming, biome, and traffic logic
    if (gameMode === 'city') {
      // TRUE INFINITE STREAMING CITY — Zero invisible walls!
      const pOBB = makeOBB(carPos.x, carPos.z, activeCarSpec.halfWidth, activeCarSpec.halfLength, carYaw);
      for (let i = 0; i < city.blockColliders.length; i++) {
        const b = city.blockColliders[i];
        const res = testOBBvsAABB(pOBB, b.minX, b.maxX, b.minZ, b.maxZ);
        if (res.collided) {
          carPos.x += res.nx * (res.depth + 0.14);
          carPos.z += res.nz * (res.depth + 0.14);
          pOBB.x = carPos.x;
          pOBB.z = carPos.z;
          const vn = carVel.x * res.nx + carVel.z * res.nz;
          if (vn < 0) {
            carVel.x -= res.nx * vn * 1.45;
            carVel.z -= res.nz * vn * 1.45;
            carVel.multiplyScalar(0.84);
            const f = THREE.MathUtils.clamp(Math.abs(vn) / 18 + 0.2, 0.2, 1.0);
            shakeIntensity = Math.max(shakeIntensity, f * 0.4);
            audio.triggerImpact(f);
            if (started) police.addHeat(10 * f);
            _sparkNormal.set(res.nx, 0.25, res.nz);
            _tmpVec.set(carPos.x - res.nx * 0.9, 0.45, carPos.z - res.nz * 0.9);
            particles.emitSparks(_tmpVec, _sparkNormal, 10);
          }
        }
      }

      city.update(dt, carPos, absSpeed, () => {
        if (started) {
          nearMissFovKick = Math.max(nearMissFovKick, 3.6);
          shakeIntensity = Math.max(shakeIntensity, 0.12);
          police.addHeat(6);
          awardComboPoints('Near Miss', 250, 0.16);
        }
      });

      police.update(dt, elapsedTime, carPos, absSpeed, city.blockColliders, started);

      if (started) {
        for (let i = 0; i < city.trafficCars.length; i++) {
          const tc = city.trafficCars[i];
          resolveSolidOBBCollision(tc.position.x, tc.position.z, tc.halfWidth, tc.halfLength, tc.yaw, tc.speedMs);
        }
        for (let i = 0; i < police.units.length; i++) {
          const pu = police.units[i];
          if (!pu.active) continue;
          resolveSolidOBBCollision(pu.position.x, pu.position.z, pu.halfWidth, pu.halfLength, pu.yaw, pu.speedMs);
        }
      }
      biomeLabel = null;
      currentSlopePitch = 0;
    } else if (gameMode === 'scenic') {
      // Multi-Biome Infinite Scenic Highway (Desert -> Plains & Hills -> Mountain Pass & Waterfalls)
      const sp = scenic.sampleAtZ(carPos.z);
      biomeLabel = sp.biome;
      carPos.y = sp.y;
      const slopeAng = Math.atan(-sp.dyDz);
      currentSlopePitch = THREE.MathUtils.damp(currentSlopePitch, THREE.MathUtils.clamp(slopeAng, -0.22, 0.22), 14, dt);

      // Keep car solidly inside scenic curbs, guardrails, streetlamps & gantry pillars
      const lat = (carPos.x - sp.centerX) * sp.rightX;
      const limit = SCENIC_HALF_DRIVE_WIDTH - 0.85;
      if (Math.abs(lat) > limit) {
        const side = Math.sign(lat);
        const exc = Math.abs(lat) - limit;
        carPos.x -= sp.rightX * side * exc;
        carPos.z -= sp.rightZ * side * exc;
        const vn = carVel.x * sp.rightX * side + carVel.z * sp.rightZ * side;
        if (vn > 0.5) {
          carVel.x -= sp.rightX * side * (vn * 1.4 + 2.0);
          carVel.z -= sp.rightZ * side * (vn * 1.4 + 2.0);
          carVel.multiplyScalar(0.86);
          const f = THREE.MathUtils.clamp(vn / 18, 0.2, 1.0);
          shakeIntensity = Math.max(shakeIntensity, f * 0.35);
          audio.triggerImpact(f);
          _sparkNormal.set(-sp.rightX * side, 0.22, -sp.rightZ * side);
          _tmpVec.set(carPos.x + sp.rightX * side * 0.9, carPos.y + 0.45, carPos.z + sp.rightZ * side * 0.9);
          particles.emitSparks(_tmpVec, _sparkNormal, 8);
        }
      }

      scenic.update(dt, elapsedTime, carPos, absSpeed, () => {
        if (started) {
          nearMissFovKick = Math.max(nearMissFovKick, 3.6);
          shakeIntensity = Math.max(shakeIntensity, 0.12);
          awardComboPoints('Near Miss', 250, 0.16);
        }
      });

      if (started) {
        for (let i = 0; i < scenic.trafficCars.length; i++) {
          const tc = scenic.trafficCars[i];
          resolveSolidOBBCollision(tc.position.x, tc.position.z, tc.halfWidth, tc.halfLength, tc.yaw, tc.speedMs);
        }
      }

      const wfDist = scenic.getNearestWaterfallDist(carPos);
      waterfallProximity = wfDist < 85 ? THREE.MathUtils.clamp(1 - wfDist / 85, 0, 1) : 0;
    } else {
      // Highway Circuit Modes (Race / Endless)
      const trackInfo = track.getNearestPointInfo(carPos, trackHintIdx);
      trackHintIdx = trackInfo.index;
      const uNow = trackInfo.sample.u;

      if (started && !controlsLocked && !finished) {
        if (lastTrackU > 0.85 && uNow < 0.15 && lapTime > 12) {
          if (bestLap === null || lapTime < bestLap) {
            bestLap = lapTime;
            try { window.localStorage.setItem(BEST_LAP_KEY, String(bestLap)); } catch { /* ignore */ }
          }
          if (gameMode === 'race' && playerLap >= TOTAL_LAPS) {
            finished = true;
            playerFinishTime = raceTime;
            if (bestRaceTime === null || raceTime < bestRaceTime) {
              bestRaceTime = raceTime;
              try { window.localStorage.setItem(BEST_RACE_KEY, String(bestRaceTime)); } catch { /* ignore */ }
            }
            computeStandings();
          } else {
            playerLap++;
            lapTime = 0;
            pushPopup(gameMode === 'race' && playerLap === TOTAL_LAPS ? 'Final Lap!' : `Lap ${playerLap}`, 0);
          }
        }
      }
      lastTrackU = uNow;
      const lapIdx = uNow > 0.85 && playerLap === 1 && distanceMeters < 400 ? -1 : playerLap - 1;
      playerProgress = lapIdx + uNow;

      // Solid barrier collision bounce + sparks
      if (Math.abs(trackInfo.lateral) > HALF_DRIVE_WIDTH) {
        const side = Math.sign(trackInfo.lateral);
        const excess = Math.abs(trackInfo.lateral) - HALF_DRIVE_WIDTH + 0.14;
        carPos.x -= trackInfo.sample.right.x * side * excess;
        carPos.z -= trackInfo.sample.right.z * side * excess;

        const vn = carVel.dot(trackInfo.sample.right) * side;
        if (vn > 0.5) {
          carVel.addScaledVector(trackInfo.sample.right, -side * (vn * 1.4 + 2.4));
          carVel.multiplyScalar(0.9);
          const force = THREE.MathUtils.clamp(vn / 18, 0.24, 1.0);
          shakeIntensity = Math.max(shakeIntensity, force * 0.42);
          audio.triggerImpact(force);
          _sparkNormal.set(-trackInfo.sample.right.x * side, 0.22, -trackInfo.sample.right.z * side);
          _tmpVec.set(carPos.x + trackInfo.sample.right.x * side * 1.05, 0.42, carPos.z + trackInfo.sample.right.z * side * 1.05);
          particles.emitSparks(_tmpVec, _sparkNormal, Math.round(6 + force * 12));
        }
      }

      traffic.update(dt, carPos, absSpeed, () => {
        if (started && !finished) {
          nearMissFovKick = Math.max(nearMissFovKick, 3.8);
          shakeIntensity = Math.max(shakeIntensity, 0.14);
          awardComboPoints('Near Miss', 250, 0.16);
        }
      });

      if (started) {
        for (let i = 0; i < traffic.cars.length; i++) {
          const tc = traffic.cars[i];
          resolveSolidOBBCollision(tc.position.x, tc.position.z, tc.halfWidth, tc.halfLength, tc.yaw, tc.speedMs);
        }
      }

      rivals.update(
        dt,
        elapsedTime,
        started && !controlsLocked,
        carPos,
        playerProgress,
        absSpeed,
        traffic.cars,
        (name) => {
          if (started && !finished) {
            nearMissFovKick = Math.max(nearMissFovKick, 4.4);
            shakeIntensity = Math.max(shakeIntensity, 0.18);
            awardComboPoints(`Near Miss · ${name}`, 350, 0.2);
          }
        },
        raceTime,
        TOTAL_LAPS,
      );

      if (gameMode === 'race') {
        if (started && !controlsLocked) {
          for (let i = 0; i < rivals.rivals.length; i++) {
            const rc = rivals.rivals[i];
            resolveSolidOBBCollision(rc.position.x, rc.position.z, rc.halfWidth, rc.halfLength, rc.yaw, rc.speedMs);
          }
          // Solid rival-vs-rival separation
          for (let i = 0; i < rivals.rivals.length; i++) {
            for (let j = i + 1; j < rivals.rivals.length; j++) {
              const a = rivals.rivals[i];
              const b = rivals.rivals[j];
              const res = testOBBOverlap(
                makeOBB(a.position.x, a.position.z, a.halfWidth, a.halfLength, a.yaw),
                makeOBB(b.position.x, b.position.z, b.halfWidth, b.halfLength, b.yaw),
              );
              if (res.collided) {
                a.lateral += res.nx * res.depth * 0.5;
                b.lateral -= res.nx * res.depth * 0.5;
              }
            }
          }
        }
        computeStandings();
      }
    }

    // Drift score & gear/RPM logic including Reverse Gear (R)
    const slipAngle = absSpeed > 4 ? Math.abs(Math.atan2(lateralSpeed, Math.abs(forwardSpeed) + 1)) : 0;
    const rawDrift =
      !controlsLocked && !isReversing
        ? THREE.MathUtils.clamp((slipAngle - 0.08) * 3.1 + (handbrake && absSpeed > 8 ? 0.55 : 0), 0, 1)
        : 0;
    driftAmount = THREE.MathUtils.damp(driftAmount, rawDrift, 9, dt);

    if (started && !finished && driftAmount > 0.3 && absSpeed > 14) {
      driftScoreAccum += driftAmount * absSpeed * dt * 2.2;
      comboTimer = Math.max(comboTimer, 2.8);
      if (driftScoreAccum >= 180) {
        const pts = Math.round(driftScoreAccum);
        driftScoreAccum = 0;
        awardComboPoints('Drift', pts, 0.05);
      }
    }

    const speedKmh = absSpeed * 3.6;
    if (!controlsLocked) {
      if (isReversing || forwardSpeed < -0.5) {
        gear = 0;
        gearLabel = 'R';
        rpm = THREE.MathUtils.damp(rpm, THREE.MathUtils.clamp(0.2 + speedKmh / 65, 0.2, 0.72), 8, dt);
      } else {
        let targetGear = 1;
        for (let g = 1; g < GEAR_RATIOS.length; g++) {
          if (speedKmh > GEAR_RATIOS[g] * 0.92 && g < GEAR_RATIOS.length - 1) targetGear = g + 1;
        }
        gear = targetGear;
        gearLabel = String(gear);
        if (gear > lastShiftGear) audio.triggerBlowOff(gear, rpm);
        lastShiftGear = gear;

        const gearLow = GEAR_RATIOS[gear - 1] * 0.72;
        const gearHigh = GEAR_RATIOS[gear];
        const gearFrac = THREE.MathUtils.clamp((speedKmh - gearLow) / Math.max(gearHigh - gearLow, 1), 0, 1);
        const targetRpm = THREE.MathUtils.clamp(0.15 + gearFrac * 0.78 + throttle * 0.06, 0.14, 0.99);
        rpm = THREE.MathUtils.damp(rpm, targetRpm, 9, dt);
      }
    }

    // Weight transfer & visuals
    const longAccel = (forwardSpeed - prevSpeedMs) / Math.max(dt, 0.001);
    prevSpeedMs = forwardSpeed;
    pitchAngle = THREE.MathUtils.damp(pitchAngle, THREE.MathUtils.clamp(longAccel * 0.0016, -0.048, 0.042), 9, dt);
    rollAngle = THREE.MathUtils.damp(
      rollAngle,
      THREE.MathUtils.clamp(-yawVel * absSpeed * 0.0006 * activeCarSpec.bodyRollScale, -0.075, 0.075),
      9,
      dt,
    );
    heaveOffset = THREE.MathUtils.damp(
      heaveOffset,
      Math.sin(elapsedTime * 19 + distanceMeters * 0.35) * Math.min(absSpeed / 70, 1) * 0.006 - Math.abs(rollAngle) * 0.14,
      12,
      dt,
    );

    car.root.position.copy(carPos);
    car.root.rotation.y = carYaw;
    car.bodyGroup.rotation.x = pitchAngle + currentSlopePitch;
    car.bodyGroup.rotation.z = rollAngle;
    car.bodyGroup.position.y = heaveOffset;
    car.steeringWheel.rotation.z = -visualSteerWheel;
    car.setBrakeIntensity(brakeIntensity);
    car.setReverseLight(isReversing || forwardSpeed < -0.5);
    car.setNitroVisual(nitroVisual, elapsedTime);

    // 4-Corner suspension wheel alignment & tire water spray
    wheelSpinAngle += (forwardSpeed / 0.345) * dt;
    const useRaycast = gameMode !== 'scenic';
    const groundMesh = gameMode === 'city' ? city.roadMesh : track.roadMesh;
    for (let i = 0; i < car.wheels.length; i++) {
      const w = car.wheels[i];
      if (useRaycast) {
        _wheelWorld.copy(w.restPos).add(new THREE.Vector3(0, 0.65, 0));
        car.root.localToWorld(_wheelWorld);
        raycaster.set(_wheelWorld, _downVec);
        const hits = raycaster.intersectObject(groundMesh, false);
        const targetGroundY = hits.length > 0 ? hits[0].point.y : 0;
        w.pivot.position.y = THREE.MathUtils.damp(w.pivot.position.y, targetGroundY + w.radius - carPos.y, 24, dt);
      } else {
        w.pivot.position.y = w.restPos.y;
      }
      w.steerGroup.rotation.y = w.isFront ? steerAngle : 0;
      w.spinGroup.rotation.x = -wheelSpinAngle;

      if (absSpeed > 12 && weatherIntensity > 0.25 && Math.random() < (absSpeed / 80) * 0.78) {
        _tmpVec.set(w.restPos.x, 0.08, w.restPos.z + (forwardSpeed >= 0 ? 0.3 : -0.3));
        car.root.localToWorld(_tmpVec);
        particles.emitWaterSpray(_tmpVec, carVel, Math.min(1, absSpeed / 65));
      }
      if (!w.isFront && driftAmount > 0.28 && Math.random() < driftAmount * 0.88) {
        _tmpVec.set(w.restPos.x, 0.08, w.restPos.z + 0.25);
        car.root.localToWorld(_tmpVec);
        particles.emitTireSmoke(_tmpVec, carVel, driftAmount);
      }
    }

    // Dynamic Weather & Biome Atmosphere (smoothly transitions Desert / Plains / Mountain / City!)
    if (gameMode === 'scenic') {
      const sp = scenic.sampleAtZ(carPos.z);
      _targetFogCol.setRGB(
        _desertFogCol.r * sp.desertWeight + _plainsFogCol.r * sp.plainsWeight + _mtnFogCol.r * sp.mountainWeight,
        _desertFogCol.g * sp.desertWeight + _plainsFogCol.g * sp.plainsWeight + _mtnFogCol.g * sp.mountainWeight,
        _desertFogCol.b * sp.desertWeight + _plainsFogCol.b * sp.plainsWeight + _mtnFogCol.b * sp.mountainWeight,
      );
      _targetZenithCol.setRGB(
        _zenithDesert.r * sp.desertWeight + _zenithPlains.r * sp.plainsWeight + _zenithMtn.r * sp.mountainWeight,
        _zenithDesert.g * sp.desertWeight + _zenithPlains.g * sp.plainsWeight + _zenithMtn.g * sp.mountainWeight,
        _zenithDesert.b * sp.desertWeight + _zenithPlains.b * sp.plainsWeight + _zenithMtn.b * sp.mountainWeight,
      );
      _targetMoonCol.setRGB(
        _moonDesert.r * sp.desertWeight + _moonPlains.r * sp.plainsWeight + _moonMtn.r * sp.mountainWeight,
        _moonDesert.g * sp.desertWeight + _moonPlains.g * sp.plainsWeight + _moonMtn.g * sp.mountainWeight,
        _moonDesert.b * sp.desertWeight + _moonPlains.b * sp.plainsWeight + _moonMtn.b * sp.mountainWeight,
      );
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(_targetFogCol, Math.min(1, dt * 2.5));
        const targetDens = sp.desertWeight * 0.00105 + sp.plainsWeight * 0.0016 + sp.mountainWeight * 0.00155;
        scene.fog.density = THREE.MathUtils.damp(scene.fog.density, targetDens, 2.0, dt);
      }
      if (scene.background instanceof THREE.Color) scene.background.lerp(_targetFogCol, Math.min(1, dt * 2.5));
      _skyZenithSmooth.lerp(_targetZenithCol, Math.min(1, dt * 2.5));
      moonKey.color.lerp(_targetMoonCol, Math.min(1, dt * 2.5));
      nightSky.setAtmosphere(_skyZenithSmooth, scene.fog instanceof THREE.FogExp2 ? scene.fog.color : _targetFogCol, moonKey.color);
      weatherIntensity = THREE.MathUtils.damp(
        weatherIntensity,
        sp.desertWeight * 0.0 + sp.plainsWeight * 0.22 + sp.mountainWeight * 0.72,
        1.5,
        dt,
      );
      weatherLabel = weatherIntensity < 0.2 ? 'Clear' : weatherIntensity < 0.55 ? 'Drizzle' : 'Storm';
    } else {
      const wWave = 0.5 + 0.5 * Math.sin(elapsedTime * 0.105 + 0.4);
      weatherIntensity = THREE.MathUtils.lerp(0.14, 1.0, wWave);
      weatherLabel = weatherIntensity < 0.36 ? 'Clear' : weatherIntensity < 0.72 ? 'Drizzle' : 'Storm';
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(_cityFogCol, Math.min(1, dt * 3));
        scene.fog.density = THREE.MathUtils.lerp(0.0014, 0.0026, weatherIntensity);
      }
      if (scene.background instanceof THREE.Color) scene.background.lerp(_cityFogCol, Math.min(1, dt * 3));
      _skyZenithSmooth.lerp(_zenithCity, Math.min(1, dt * 3));
      moonKey.color.lerp(_moonCity, Math.min(1, dt * 3));
      nightSky.setAtmosphere(_skyZenithSmooth, scene.fog instanceof THREE.FogExp2 ? scene.fog.color : _cityFogCol, moonKey.color);
    }
    particles.setRainIntensity(weatherIntensity);

    // Update glowing player taillight ribbons & nearest fast traffic taillight streaks
    car.root.updateMatrixWorld();
    const [tx, ty, tz] = activeCarSpec.tailAnchor;
    _tailLeft.set(-tx, ty, tz);
    _tailRight.set(tx, ty, tz);
    car.root.localToWorld(_tailLeft);
    car.root.localToWorld(_tailRight);
    lightTrails.updatePlayer(_tailLeft, _tailRight, speedKmh, nitroActive, brakeIntensity > 0.45);

    lightTrails.hideAllStreaks();
    let streakSlot = 0;
    const activeTraffic =
      gameMode === 'city'
        ? city.trafficCars
        : gameMode === 'scenic'
          ? scenic.trafficCars
          : traffic.cars;
    for (let i = 0; i < activeTraffic.length && streakSlot < 10; i++) {
      const tc = activeTraffic[i];
      const dx = tc.position.x - carPos.x;
      const dz = tc.position.z - carPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 110 * 110) continue;
      const backX = Math.sin(tc.yaw);
      const backZ = Math.cos(tc.yaw);
      const rightX = Math.cos(tc.yaw);
      const rightZ = -Math.sin(tc.yaw);
      const rearDist = tc.halfLength + 0.08;
      const halfSpan = tc.halfWidth * 0.68;
      _streakLeft.set(
        tc.position.x + backX * rearDist - rightX * halfSpan,
        0.74,
        tc.position.z + backZ * rearDist - rightZ * halfSpan,
      );
      _streakRight.set(
        tc.position.x + backX * rearDist + rightX * halfSpan,
        0.74,
        tc.position.z + backZ * rearDist + rightZ * halfSpan,
      );
      const relSpeedBoost = THREE.MathUtils.clamp((speedKmh - 70) / 170, 0, 1);
      const streakLen = 1.6 + tc.speedMs * 0.08 + relSpeedBoost * 4.5 + (nitroActive ? 2.5 : 0);
      const intensity = THREE.MathUtils.clamp(0.18 + relSpeedBoost * 0.45 + (nitroActive ? 0.2 : 0), 0, 0.72);
      lightTrails.updateStreakPair(streakSlot++, _streakLeft, _streakRight, backX, backZ, streakLen, intensity);
    }

    // Hazard-ahead detection for clean edge warning icon
    hazardAhead = false;
    if (started && !finished && speedKmh > 85) {
      for (let i = 0; i < activeTraffic.length; i++) {
        const tc = activeTraffic[i];
        const rx = tc.position.x - carPos.x;
        const rz = tc.position.z - carPos.z;
        const fwd = rx * _forward.x + rz * _forward.z;
        if (fwd > 4 && fwd < 34) {
          const lat = Math.abs(rx * _right.x + rz * _right.z);
          if (lat < 3.6) {
            hazardAhead = true;
            break;
          }
        }
      }
      if (!hazardAhead && gameMode === 'city' && speedKmh > 115) {
        const nextNodeDist = Math.min(
          Math.abs(((carPos.x % 104) + 104) % 104 - 52),
          Math.abs(((carPos.z % 104) + 104) % 104 - 52),
        );
        if (nextNodeDist > 26 && nextNodeDist < 42) {
          hazardAhead = true;
        }
      }
    }

    moonKey.position.set(carPos.x + 34, carPos.y + 62, carPos.z - 55);
    moonKey.target.position.copy(carPos);
    moonKey.target.updateMatrixWorld();
    nightSky.update(dt, carPos);

    // Camera choreography with spring damping, elevation follow & FOV kick
    shakeIntensity = THREE.MathUtils.damp(shakeIntensity, 0, 7, dt);
    nearMissFovKick = THREE.MathUtils.damp(nearMissFovKick, 0, 5.5, dt);

    const shakeX = (Math.random() - 0.5) * shakeIntensity * 0.55;
    const shakeY = (Math.random() - 0.5) * shakeIntensity * 0.45;
    const speedFrac = THREE.MathUtils.clamp(speedKmh / 310, 0, 1);

    if (!started || showroomMode) {
      // Safe road-hugging cinematic front/rear 3/4 sweep (never clips past guardrails into desert rocks!)
      introAngle += dt * (showroomMode ? 0.38 : 0.28);
      introBlend = 0;
      const isPortrait = camera.aspect < 0.85;
      const sweepLat = Math.sin(introAngle) * (isPortrait ? 4.4 : 5.4);
      const sideSign = showroomMode ? -1 : -1;
      const backDist = (isPortrait ? 7.6 : 6.6) + activeCarSpec.cameraDistBias + Math.cos(introAngle) * 1.1;
      // Compute strictly inside highway lane corridor using car yaw forward/right axes
      _camDesired.set(
        carPos.x + _right.x * (sweepLat * sideSign) - _forward.x * backDist,
        carPos.y + (showroomMode ? 2.15 : 2.25) + activeCarSpec.cameraHeightBias * 0.7,
        carPos.z + _right.z * (sweepLat * sideSign) - _forward.z * backDist,
      );
      // Aim slightly low when dealership drawer is open so the car sits cleanly in the upper-center viewport!
      _camTarget.set(
        carPos.x,
        carPos.y + (showroomMode ? 0.42 : 0.85) + activeCarSpec.cameraHeightBias * 0.55,
        carPos.z,
      );
      camPosSmooth.lerp(_camDesired, Math.min(1, dt * 6));
      camLookSmooth.lerp(_camTarget, Math.min(1, dt * 6));
      camFovSmooth = THREE.MathUtils.damp(camFovSmooth, isPortrait ? 58 : 50, 5, dt);
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
    } else if (cameraMode === 'chase') {
      const dist = 7.9 + activeCarSpec.cameraDistBias + speedFrac * 1.15 + nitroVisual * 0.55;
      const heightOff = carPos.y + 2.02 + activeCarSpec.cameraHeightBias + speedFrac * 0.14;
      const lateralSwing = -steerAngle * 1.15 - lateralSpeed * 0.06;
      _camDesired.set(
        carPos.x - _forward.x * dist + _right.x * lateralSwing + shakeX,
        heightOff + shakeY,
        carPos.z - _forward.z * dist + _right.z * lateralSwing,
      );
      _camTarget.set(
        carPos.x + _forward.x * 13.5 + _right.x * (-lateralSpeed * 0.04),
        carPos.y + 1.08 + activeCarSpec.cameraHeightBias * 0.45,
        carPos.z + _forward.z * 13.5 + _right.z * (-lateralSpeed * 0.04),
      );
      const targetFov = 64 + speedFrac * 12 + nitroVisual * 5 + nearMissFovKick;
      camFovSmooth = THREE.MathUtils.damp(camFovSmooth, targetFov, 6.5, dt);
      if (introBlend < 0.995) {
        introBlend = THREE.MathUtils.damp(introBlend, 1, 2.8, dt);
        camPosSmooth.lerp(_camDesired, introBlend);
        camLookSmooth.lerp(_camTarget, introBlend);
      } else {
        camPosSmooth.lerp(_camDesired, 1 - Math.exp(-8.5 * dt));
        camLookSmooth.lerp(_camTarget, 1 - Math.exp(-12.5 * dt));
      }
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
    } else if (cameraMode === 'close') {
      const dist = 5.9 + activeCarSpec.cameraDistBias * 0.8 + speedFrac * 0.7;
      _camDesired.set(carPos.x - _forward.x * dist + shakeX, carPos.y + 1.68 + activeCarSpec.cameraHeightBias + shakeY, carPos.z - _forward.z * dist);
      _camTarget.set(carPos.x + _forward.x * 12, carPos.y + 1.0 + activeCarSpec.cameraHeightBias * 0.45, carPos.z + _forward.z * 12);
      camFovSmooth = THREE.MathUtils.damp(camFovSmooth, 68 + speedFrac * 10 + nitroVisual * 4 + nearMissFovKick, 6.5, dt);
      camPosSmooth.lerp(_camDesired, 1 - Math.exp(-11 * dt));
      camLookSmooth.lerp(_camTarget, 1 - Math.exp(-14 * dt));
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
    } else if (cameraMode === 'hood') {
      camera.position.set(carPos.x + _forward.x * 0.65 + shakeX * 0.35, carPos.y + activeCarSpec.hoodCamY + heaveOffset + shakeY * 0.35, carPos.z + _forward.z * 0.65);
      _camTarget.set(carPos.x + _forward.x * 28, carPos.y + activeCarSpec.hoodCamY - 0.22, carPos.z + _forward.z * 28);
      camFovSmooth = THREE.MathUtils.damp(camFovSmooth, 72 + speedFrac * 11 + nearMissFovKick, 7, dt);
      camera.lookAt(_camTarget);
    } else {
      camera.position.set(carPos.x + _forward.x * 2.15 + shakeX * 0.3, carPos.y + 0.62 + shakeY * 0.25, carPos.z + _forward.z * 2.15);
      _camTarget.set(carPos.x + _forward.x * 30, carPos.y + 0.56, carPos.z + _forward.z * 30);
      camFovSmooth = THREE.MathUtils.damp(camFovSmooth, 76 + speedFrac * 12 + nearMissFovKick, 7, dt);
      camera.lookAt(_camTarget);
    }

    if (Math.abs(camera.fov - camFovSmooth) > 0.05) {
      camera.fov = camFovSmooth;
      camera.updateProjectionMatrix();
    }

    if (lensPass) {
      lensPass.uniforms.uSpeedKick.value = THREE.MathUtils.clamp(
        speedFrac * 0.72 + nitroVisual * 0.68 + nearMissFovKick * 0.08,
        0,
        1.35,
      );
      lensPass.uniforms.uTime.value = elapsedTime;
      lensPass.uniforms.uRainIntensity.value = weatherIntensity;
    }

    particles.update(dt, camera.position, carVel);
    const policeProx =
      gameMode === 'city' && police.chasing
        ? THREE.MathUtils.clamp(1 - police.nearestDist / 130, 0, 1)
        : 0;
    audio.update(
      rpm,
      throttle || (brake && isReversing ? 0.45 : 0),
      driftAmount,
      speedKmh,
      nitroActive,
      weatherIntensity,
      waterfallProximity,
      policeProx,
    );

    hudAccum += dt;
    if (hudAccum >= 0.055) {
      hudAccum = 0;
      onHudUpdate(buildHudSnapshot(speedKmh, nitroActive));
    }
  };

  const clock = new THREE.Clock();
  let frameId = 0;
  let disposed = false;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
      else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const renderFrame = () => {
    if (!isSoftwareGl) {
      if (gameMode === 'city') city.updatePlanarReflection(renderer, scene, camera);
      else if (gameMode === 'race' || gameMode === 'endless') track.updatePlanarReflection(renderer, scene, camera);
      if (composer) composer.render();
      else renderer.render(scene, camera);
    } else {
      renderer.render(scene, camera);
    }
  };

  const tick = () => {
    if (disposed) return;
    const rawDt = clock.getDelta();
    stepPhysics(Math.min(rawDt, 0.05));
    renderFrame();
    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  };

  stepPhysics(0.016);
  renderFrame();
  if (isSoftwareGl) afterDraw(tick);
  else frameId = requestAnimationFrame(tick);

  const onKeyDown = (e: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    audio.unlock();
    if (e.code === 'KeyR' && started) placeCarOnStart(gameMode === 'race');
    else if (e.code === 'KeyC') cycleCamera();
    else if (e.code === 'KeyM') audio.toggleMute();
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onResize = () => {
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.resolution.set(w * 0.65, h * 0.65);
  };

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  const cycleCamera = (): CameraMode => {
    const order: CameraMode[] = ['chase', 'close', 'hood', 'bumper'];
    const next = order[(order.indexOf(cameraMode) + 1) % order.length];
    cameraMode = next;
    return next;
  };

  (window as unknown as { __nocturneAudio?: RacingAudioEngine }).__nocturneAudio = audio;

  return {
    startRace: (mode: GameMode) => {
      const fromIntro = !started;
      audio.unlock();
      audio.triggerLaunchRev();
      gameMode = mode;
      started = true;
      if (fromIntro) introBlend = 0;
      placeCarOnStart(true, fromIntro);
      onHudUpdate(buildHudSnapshot(0, false));
    },
    setModePreview: (mode: GameMode) => {
      gameMode = mode;
      placeCarOnStart(false, !started);
    },
    resetCar: () => {
      placeCarOnStart(gameMode === 'race' && started);
      onHudUpdate(buildHudSnapshot(0, false));
    },
    returnToMenu: () => {
      started = false;
      finished = false;
      introBlend = 0;
      placeCarOnStart(false, true);
      onHudUpdate(buildHudSnapshot(0, false));
    },
    cycleCamera,
    setCameraMode: (mode: CameraMode) => {
      cameraMode = mode;
    },
    setPaint: (finish: CarPaintFinish) => {
      car.setPaint(finish);
    },
    setCar: (carId: CarId, paint?: CarPaintFinish) => {
      activeCarSpec = getCarSpec(carId);
      audio.setSoundProfile(activeCarSpec.soundProfile);
      car.setCarModel(carId, paint);
      onHudUpdate(buildHudSnapshot(0, false));
    },
    setShowroomMode: (active: boolean) => {
      showroomMode = active;
    },
    setHeadlightTint: (hex: string) => {
      car.setHeadlightTint(hex);
    },
    setTaillightTint: (hex: string) => {
      car.setTaillightTint(hex);
      lightTrails.setPlayerColor(hex);
    },
    toggleMute: () => {
      audio.unlock();
      return audio.toggleMute();
    },
    setTouchInput: (partial: Partial<TouchInputState>) => {
      audio.unlock();
      Object.assign(touchInput, partial);
    },
    loadCustomCarGLB: (file: File) => car.loadCustomGLB(file),
    attachAudioHooks: (hooks: ExternalAudioHooks) => audio.attachExternalHooks(hooks),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      composer?.dispose();
      envTex.dispose();
      nightSky.dispose();
      car.dispose();
      track.dispose();
      city.dispose();
      scenic.dispose();
      police.dispose();
      traffic.dispose();
      rivals.dispose();
      particles.dispose();
      lightTrails.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      void _upVec;
    },
  };
}
