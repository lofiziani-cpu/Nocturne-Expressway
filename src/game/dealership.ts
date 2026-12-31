export type CarId = 'lamborghini' | 'tesla' | 'bmw' | 'peugeot207' | 'prado';

export type SoundProfile = 'v12' | 'ev' | 'i6' | 'i4' | 'suv';

export interface CarWheelSpec {
  x: number;
  z: number;
  r: number;
  w: number;
  front: boolean;
  left: boolean;
}

export interface CarSpec {
  id: CarId;
  brand: string;
  name: string;
  shortName: string;
  category: string;
  drivetrain: string;
  price: number;
  topSpeedKmh: number;
  zeroToHundred: string;
  handlingScore: number;
  horsepower: string;
  defaultPaintId: string;
  soundProfile: SoundProfile;
  isElectric: boolean;
  // Physics tuning
  engineForce: number;
  nitroForce: number;
  maxSpeedMs: number;
  nitroMaxSpeedMs: number;
  brakeForce: number;
  lateralGrip: number;
  driftGrip: number;
  turnRate: number;
  driftTurnRate: number;
  bodyRollScale: number;
  // Collision & visual alignment
  halfWidth: number;
  halfLength: number;
  tailAnchor: [number, number, number];
  headlightY: number;
  headlightZ: number;
  headlightX: number;
  shadowSize: [number, number];
  cameraDistBias: number;
  cameraHeightBias: number;
  hoodCamY: number;
  wheels: CarWheelSpec[];
}

export const DEALERSHIP_CARS: CarSpec[] = [
  {
    id: 'lamborghini',
    brand: 'Lamborghini',
    name: 'Aventador SVJ',
    shortName: 'Lambo SVJ',
    category: 'V12 Supercar',
    drivetrain: 'AWD',
    price: 420000,
    topSpeedKmh: 350,
    zeroToHundred: '2.8s',
    handlingScore: 95,
    horsepower: '770 hp',
    defaultPaintId: 'giallo',
    soundProfile: 'v12',
    isElectric: false,
    engineForce: 26.5,
    nitroForce: 40.0,
    maxSpeedMs: 88,
    nitroMaxSpeedMs: 98,
    brakeForce: 37.0,
    lateralGrip: 5.8,
    driftGrip: 1.85,
    turnRate: 3.3,
    driftTurnRate: 4.5,
    bodyRollScale: 0.85,
    halfWidth: 1.08,
    halfLength: 2.42,
    tailAnchor: [0.66, 0.72, 2.385],
    headlightY: 0.66,
    headlightZ: -2.18,
    headlightX: 0.65,
    shadowSize: [2.68, 5.32],
    cameraDistBias: 0,
    cameraHeightBias: 0,
    hoodCamY: 1.24,
    wheels: [
      { x: -0.95, z: -1.36, r: 0.34, w: 0.28, front: true, left: true },
      { x: 0.95, z: -1.36, r: 0.34, w: 0.28, front: true, left: false },
      { x: -1.02, z: 1.38, r: 0.355, w: 0.34, front: false, left: true },
      { x: 1.02, z: 1.38, r: 0.355, w: 0.34, front: false, left: false },
    ],
  },
  {
    id: 'tesla',
    brand: 'Tesla',
    name: 'Model S Plaid',
    shortName: 'Model S Plaid',
    category: 'Electric Sedan',
    drivetrain: 'Tri-Motor AWD',
    price: 96000,
    topSpeedKmh: 322,
    zeroToHundred: '2.1s',
    handlingScore: 89,
    horsepower: '1,020 hp',
    defaultPaintId: 'pearl',
    soundProfile: 'ev',
    isElectric: true,
    engineForce: 31.5,
    nitroForce: 43.0,
    maxSpeedMs: 82,
    nitroMaxSpeedMs: 92,
    brakeForce: 39.0,
    lateralGrip: 5.5,
    driftGrip: 2.0,
    turnRate: 3.1,
    driftTurnRate: 4.1,
    bodyRollScale: 0.92,
    halfWidth: 1.0,
    halfLength: 2.48,
    tailAnchor: [0.68, 0.84, 2.42],
    headlightY: 0.72,
    headlightZ: -2.26,
    headlightX: 0.66,
    shadowSize: [2.52, 5.45],
    cameraDistBias: 0.25,
    cameraHeightBias: 0.16,
    hoodCamY: 1.38,
    wheels: [
      { x: -0.9, z: -1.48, r: 0.355, w: 0.26, front: true, left: true },
      { x: 0.9, z: -1.48, r: 0.355, w: 0.26, front: true, left: false },
      { x: -0.92, z: 1.46, r: 0.355, w: 0.29, front: false, left: true },
      { x: 0.92, z: 1.46, r: 0.355, w: 0.29, front: false, left: false },
    ],
  },
  {
    id: 'bmw',
    brand: 'BMW',
    name: 'M4 Competition',
    shortName: 'BMW M4',
    category: 'Sport Coupe',
    drivetrain: 'RWD / M xDrive',
    price: 84000,
    topSpeedKmh: 290,
    zeroToHundred: '3.4s',
    handlingScore: 93,
    horsepower: '503 hp',
    defaultPaintId: 'blu',
    soundProfile: 'i6',
    isElectric: false,
    engineForce: 23.8,
    nitroForce: 36.0,
    maxSpeedMs: 76,
    nitroMaxSpeedMs: 86,
    brakeForce: 36.0,
    lateralGrip: 5.3,
    driftGrip: 1.62,
    turnRate: 3.45,
    driftTurnRate: 4.8,
    bodyRollScale: 1.0,
    halfWidth: 0.98,
    halfLength: 2.38,
    tailAnchor: [0.64, 0.84, 2.34],
    headlightY: 0.72,
    headlightZ: -2.2,
    headlightX: 0.62,
    shadowSize: [2.46, 5.2],
    cameraDistBias: 0.1,
    cameraHeightBias: 0.12,
    hoodCamY: 1.36,
    wheels: [
      { x: -0.89, z: -1.42, r: 0.345, w: 0.26, front: true, left: true },
      { x: 0.89, z: -1.42, r: 0.345, w: 0.26, front: true, left: false },
      { x: -0.92, z: 1.4, r: 0.355, w: 0.29, front: false, left: true },
      { x: 0.92, z: 1.4, r: 0.355, w: 0.29, front: false, left: false },
    ],
  },
  {
    id: 'peugeot207',
    brand: 'Peugeot',
    name: '207 GT',
    shortName: 'Peugeot 207',
    category: 'Hot Hatch',
    drivetrain: 'FWD',
    price: 18500,
    topSpeedKmh: 220,
    zeroToHundred: '7.1s',
    handlingScore: 90,
    horsepower: '150 hp',
    defaultPaintId: 'rosso',
    soundProfile: 'i4',
    isElectric: false,
    engineForce: 18.8,
    nitroForce: 29.0,
    maxSpeedMs: 60,
    nitroMaxSpeedMs: 69,
    brakeForce: 34.0,
    lateralGrip: 5.9,
    driftGrip: 2.05,
    turnRate: 3.65,
    driftTurnRate: 4.5,
    bodyRollScale: 1.25,
    halfWidth: 0.9,
    halfLength: 2.02,
    tailAnchor: [0.64, 0.88, 1.96],
    headlightY: 0.72,
    headlightZ: -1.84,
    headlightX: 0.6,
    shadowSize: [2.25, 4.45],
    cameraDistBias: -0.55,
    cameraHeightBias: 0.14,
    hoodCamY: 1.38,
    wheels: [
      { x: -0.82, z: -1.26, r: 0.315, w: 0.22, front: true, left: true },
      { x: 0.82, z: -1.26, r: 0.315, w: 0.22, front: true, left: false },
      { x: -0.82, z: 1.25, r: 0.315, w: 0.22, front: false, left: true },
      { x: 0.82, z: 1.25, r: 0.315, w: 0.22, front: false, left: false },
    ],
  },
  {
    id: 'prado',
    brand: 'Toyota',
    name: 'Land Cruiser Prado',
    shortName: 'Toyota Prado',
    category: '4x4 SUV',
    drivetrain: 'Full-Time 4WD',
    price: 58000,
    topSpeedKmh: 195,
    zeroToHundred: '8.6s',
    handlingScore: 79,
    horsepower: '275 hp',
    defaultPaintId: 'pearl',
    soundProfile: 'suv',
    isElectric: false,
    engineForce: 19.6,
    nitroForce: 29.5,
    maxSpeedMs: 56,
    nitroMaxSpeedMs: 65,
    brakeForce: 32.0,
    lateralGrip: 4.8,
    driftGrip: 2.25,
    turnRate: 2.85,
    driftTurnRate: 3.55,
    bodyRollScale: 1.48,
    halfWidth: 1.0,
    halfLength: 2.42,
    tailAnchor: [0.78, 1.08, 2.34],
    headlightY: 0.96,
    headlightZ: -2.22,
    headlightX: 0.72,
    shadowSize: [2.56, 5.4],
    cameraDistBias: 1.0,
    cameraHeightBias: 0.68,
    hoodCamY: 1.76,
    wheels: [
      { x: -0.9, z: -1.42, r: 0.425, w: 0.31, front: true, left: true },
      { x: 0.9, z: -1.42, r: 0.425, w: 0.31, front: true, left: false },
      { x: -0.9, z: 1.4, r: 0.425, w: 0.31, front: false, left: true },
      { x: 0.9, z: 1.4, r: 0.425, w: 0.31, front: false, left: false },
    ],
  },
];

export function getCarSpec(id: CarId): CarSpec {
  return DEALERSHIP_CARS.find((c) => c.id === id) ?? DEALERSHIP_CARS[0];
}

export interface DealershipSaveState {
  cash: number;
  ownedCars: CarId[];
  selectedCarId: CarId;
}

const DEALERSHIP_STORAGE_KEY = 'nocturne_dealership_v1';
const DEFAULT_SAVE: DealershipSaveState = {
  cash: 300000,
  ownedCars: ['lamborghini'],
  selectedCarId: 'lamborghini',
};

export function loadDealershipSave(): DealershipSaveState {
  try {
    const raw = window.localStorage.getItem(DEALERSHIP_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, ownedCars: [...DEFAULT_SAVE.ownedCars] };
    const parsed = JSON.parse(raw) as Partial<DealershipSaveState>;
    const validIds = new Set<CarId>(DEALERSHIP_CARS.map((c) => c.id));
    const owned = Array.isArray(parsed.ownedCars)
      ? parsed.ownedCars.filter((id): id is CarId => validIds.has(id as CarId))
      : [];
    if (!owned.includes('lamborghini')) owned.push('lamborghini');
    const selected: CarId =
      parsed.selectedCarId && validIds.has(parsed.selectedCarId)
        ? parsed.selectedCarId
        : 'lamborghini';
    const cash =
      typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) && parsed.cash >= 0
        ? Math.floor(parsed.cash)
        : DEFAULT_SAVE.cash;
    return { cash, ownedCars: owned, selectedCarId: selected };
  } catch {
    return { ...DEFAULT_SAVE, ownedCars: [...DEFAULT_SAVE.ownedCars] };
  }
}

export function saveDealershipSave(state: DealershipSaveState): void {
  try {
    window.localStorage.setItem(DEALERSHIP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}
