/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ChangeEvent, PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Aperture,
  Camera,
  CarFront,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CAR_PAINTS,
  CarPaintFinish,
  HEADLIGHT_TINTS,
  LightTintOption,
  TAILLIGHT_TINTS,
} from './game/carModel.ts';
import {
  CarId,
  CarSpec,
  getCarSpec,
  loadDealershipSave,
  saveDealershipSave,
} from './game/dealership.ts';
import { DealershipModal } from './components/DealershipModal.tsx';
import {
  CameraMode,
  createGameEngine,
  GameEngineHandle,
  GameMode,
  HudSnapshot,
  TouchInputState,
} from './game/engine.ts';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

function ordinal(pos: number): string {
  if (pos === 1) return '1st';
  if (pos === 2) return '2nd';
  if (pos === 3) return '3rd';
  return `${pos}th`;
}

const CAMERA_OPTIONS: Array<{ mode: CameraMode; label: string }> = [
  { mode: 'chase', label: 'Chase' },
  { mode: 'close', label: 'Close' },
  { mode: 'hood', label: 'Hood' },
  { mode: 'bumper', label: 'Low' },
];

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  gear: 1,
  gearLabel: '1',
  rpm: 0.16,
  nitro: 1,
  nitroActive: false,
  mode: 'scenic',
  lap: 1,
  totalLaps: 3,
  position: 1,
  totalRacers: 1,
  lapTime: 0,
  raceTime: 0,
  bestLap: null,
  bestRaceTime: null,
  distanceKm: 0,
  drifting: false,
  score: 0,
  combo: 1,
  popupText: null,
  popupPoints: 0,
  popupSeq: 0,
  countdownLabel: null,
  finished: false,
  standings: [],
  cameraMode: 'chase',
  weatherLabel: 'Clear',
  biomeLabel: 'Desert',
  wantedStars: 0,
  policeChasing: false,
  hazardAhead: false,
  muted: false,
  started: false,
  activeCarId: 'lamborghini',
};

// Precomputed geometry for the compact circular SVG tachometer gauge (240° sweep)
const GAUGE_SIZE = 104;
const GAUGE_CENTER = GAUGE_SIZE / 2;
const GAUGE_RADIUS = 42;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;
const GAUGE_ARC_LEN = GAUGE_CIRCUMFERENCE * (240 / 360);

interface CornerTachometerProps {
  speedKmh: number;
  gearLabel: string;
  rpm: number;
  nitro: number;
  nitroActive: boolean;
}

function CornerTachometer({ speedKmh, gearLabel, rpm, nitro, nitroActive }: CornerTachometerProps) {
  const clampedRpm = Math.max(0, Math.min(1, rpm));
  const clampedNitro = Math.max(0, Math.min(1, nitro));
  const rpmStrokeOffset = GAUGE_ARC_LEN * (1 - clampedRpm);
  const rpmColor = clampedRpm > 0.82 ? '#ef4444' : clampedRpm > 0.62 ? '#f59e0b' : '#38bdf8';

  return (
    <div className="hud-panel rounded-lg p-2 flex flex-col items-center w-[112px] sm:w-[122px]">
      <div className="relative w-[96px] h-[82px] sm:w-[104px] sm:h-[88px] flex items-center justify-center">
        <svg
          viewBox={`0 0 ${GAUGE_SIZE} ${GAUGE_SIZE}`}
          className="w-full h-full overflow-visible"
          aria-label={`Speed ${speedKmh} km/h, RPM ${Math.round(clampedRpm * 100)}%`}
        >
          {/* Track arc */}
          <circle
            cx={GAUGE_CENTER}
            cy={GAUGE_CENTER + 4}
            r={GAUGE_RADIUS}
            fill="none"
            stroke="rgba(30, 41, 59, 0.9)"
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${GAUGE_ARC_LEN} ${GAUGE_CIRCUMFERENCE}`}
            transform={`rotate(150 ${GAUGE_CENTER} ${GAUGE_CENTER + 4})`}
          />
          {/* Live RPM arc */}
          <circle
            cx={GAUGE_CENTER}
            cy={GAUGE_CENTER + 4}
            r={GAUGE_RADIUS}
            fill="none"
            stroke={rpmColor}
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${GAUGE_ARC_LEN} ${GAUGE_CIRCUMFERENCE}`}
            strokeDashoffset={rpmStrokeOffset}
            transform={`rotate(150 ${GAUGE_CENTER} ${GAUGE_CENTER + 4})`}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center pt-2.5 leading-none">
          <span className="font-mono-tech text-[26px] sm:text-[28px] font-bold text-white tracking-tight">
            {speedKmh}
          </span>
          <span className="text-[9px] font-medium text-slate-400 tracking-wider mt-0.5">KM/H</span>
          <span
            className={`font-display text-xs font-bold mt-1 ${
              gearLabel === 'R' ? 'text-sky-300' : 'text-amber-400'
            }`}
          >
            {gearLabel === 'R' ? 'R' : `G${gearLabel}`}
          </span>
        </div>
      </div>

      {/* Thin NOS bar tucked cleanly underneath gauge */}
      <div className="w-full px-1 flex items-center gap-1.5 mt-0.5">
        <span className="text-[9px] font-medium text-slate-400 shrink-0">NOS</span>
        <div className="h-1.5 flex-1 bg-slate-800/90 rounded-sm overflow-hidden">
          <div
            className={`h-full transition-transform duration-75 origin-left ${
              nitroActive ? 'bg-sky-300' : 'bg-cyan-500'
            }`}
            style={{ transform: `scaleX(${clampedNitro})` }}
          />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngineHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const initialSaveRef = useRef(loadDealershipSave());
  const cashRef = useRef(initialSaveRef.current.cash);
  const ownedRef = useRef<CarId[]>(initialSaveRef.current.ownedCars);
  const activeCarRef = useRef<CarId>(initialSaveRef.current.selectedCarId);

  const [hud, setHud] = useState<HudSnapshot>({
    ...INITIAL_HUD,
    activeCarId: initialSaveRef.current.selectedCarId,
  });
  const [selectedMode, setSelectedMode] = useState<GameMode>('scenic');
  const [selectedPaint, setSelectedPaint] = useState<string>(() => {
    const spec = getCarSpec(initialSaveRef.current.selectedCarId);
    return spec.defaultPaintId;
  });
  const [cash, setCash] = useState<number>(initialSaveRef.current.cash);
  const [ownedCars, setOwnedCars] = useState<CarId[]>(initialSaveRef.current.ownedCars);
  const [activeCarId, setActiveCarId] = useState<CarId>(initialSaveRef.current.selectedCarId);
  const [inspectedCarId, setInspectedCarId] = useState<CarId>(initialSaveRef.current.selectedCarId);
  const [dealershipOpen, setDealershipOpen] = useState<boolean>(false);
  const [selectedHeadTint, setSelectedHeadTint] = useState<string>(HEADLIGHT_TINTS[0].id);
  const [selectedTailTint, setSelectedTailTint] = useState<string>(TAILLIGHT_TINTS[0].id);
  const [dockOpen, setDockOpen] = useState<boolean>(false);
  const [photoMode, setPhotoMode] = useState<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);
  const [showObjectiveToast, setShowObjectiveToast] = useState<boolean>(false);
  const [hasTouchedControl, setHasTouchedControl] = useState<boolean>(false);

  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setIsTouchDevice(coarse || hasTouch || window.innerWidth < 820);

    const onResize = () => {
      const mobileNow = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
      setIsTouchDevice(mobileNow || hasTouch);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initSpec = getCarSpec(initialSaveRef.current.selectedCarId);
    const initPaint =
      CAR_PAINTS.find((p) => p.id === initSpec.defaultPaintId) ?? CAR_PAINTS[0];

    const handle = createGameEngine(
      container,
      (snapshot) => {
        setHud(snapshot);
      },
      () => {
        setContextLost(true);
      },
      initSpec.id,
      initPaint,
      (earned) => {
        cashRef.current += earned;
        setCash(cashRef.current);
        saveDealershipSave({
          cash: cashRef.current,
          ownedCars: ownedRef.current,
          selectedCarId: activeCarRef.current,
        });
      },
    );
    engineRef.current = handle;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((prev) => !prev);
      else if (e.code === 'KeyP') setPhotoMode((prev) => !prev);
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      handle.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleModePreview = (mode: GameMode) => {
    setSelectedMode(mode);
    engineRef.current?.setModePreview(mode);
  };

  const handleStart = (mode: GameMode = selectedMode) => {
    setSelectedMode(mode);
    setDockOpen(false);
    setPhotoMode(false);
    setShowObjectiveToast(true);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setShowObjectiveToast(false);
      toastTimerRef.current = null;
    }, 10000);
    engineRef.current?.startRace(mode);
  };

  const handlePaintChange = (paint: CarPaintFinish) => {
    setSelectedPaint(paint.id);
    engineRef.current?.setPaint(paint);
  };

  const openDealership = () => {
    setDockOpen(false);
    setInspectedCarId(activeCarId);
    setDealershipOpen(true);
    engineRef.current?.setShowroomMode(true);
  };

  const closeDealership = () => {
    setDealershipOpen(false);
    engineRef.current?.setShowroomMode(false);
    // Restore active equipped car if user only previewed another car
    const spec = getCarSpec(activeCarRef.current);
    const paint = CAR_PAINTS.find((p) => p.id === selectedPaint) ?? CAR_PAINTS.find((p) => p.id === spec.defaultPaintId) ?? CAR_PAINTS[0];
    engineRef.current?.setCar(activeCarRef.current, paint);
  };

  const handleInspectCar = (car: CarSpec) => {
    setInspectedCarId(car.id);
    const factoryPaint = CAR_PAINTS.find((p) => p.id === car.defaultPaintId) ?? CAR_PAINTS[0];
    setSelectedPaint(factoryPaint.id);
    engineRef.current?.setCar(car.id, factoryPaint);
  };

  const handleBuyOrSelectCar = (car: CarSpec) => {
    const paint = CAR_PAINTS.find((p) => p.id === selectedPaint) ?? CAR_PAINTS.find((p) => p.id === car.defaultPaintId) ?? CAR_PAINTS[0];
    let nextOwned = ownedRef.current;
    let nextCash = cashRef.current;
    const isOwned = nextOwned.includes(car.id);

    if (!isOwned && nextCash >= car.price) {
      nextCash -= car.price;
      nextOwned = [...nextOwned, car.id];
      cashRef.current = nextCash;
      ownedRef.current = nextOwned;
      setCash(nextCash);
      setOwnedCars(nextOwned);
    }

    if (isOwned || nextOwned.includes(car.id)) {
      activeCarRef.current = car.id;
      setActiveCarId(car.id);
      saveDealershipSave({
        cash: nextCash,
        ownedCars: nextOwned,
        selectedCarId: car.id,
      });
    }

    engineRef.current?.setCar(car.id, paint);
    setDealershipOpen(false);
    engineRef.current?.setShowroomMode(false);
    if (!hud.started) {
      handleStart(selectedMode);
    }
  };

  const handleHeadTintChange = (tint: LightTintOption) => {
    setSelectedHeadTint(tint.id);
    engineRef.current?.setHeadlightTint(tint.color);
  };

  const handleTailTintChange = (tint: LightTintOption) => {
    setSelectedTailTint(tint.id);
    engineRef.current?.setTaillightTint(tint.color);
  };

  const handleCameraSelect = (mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
    setHud((prev) => ({ ...prev, cameraMode: mode }));
  };

  const handleReset = () => engineRef.current?.resetCar();

  const handleReturnMenu = () => {
    setDockOpen(false);
    setPhotoMode(false);
    setShowObjectiveToast(false);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    engineRef.current?.returnToMenu();
  };

  const handleMuteToggle = () => {
    const muted = engineRef.current?.toggleMute() ?? false;
    setHud((prev) => ({ ...prev, muted }));
  };

  const handleCarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !engineRef.current) return;
    setModelNotice('Loading model...');
    try {
      await engineRef.current.loadCustomCarGLB(file);
      setModelNotice(`Loaded ${file.name}`);
      window.setTimeout(() => setModelNotice(null), 3000);
    } catch {
      setModelNotice('Could not load GLB/GLTF file');
      window.setTimeout(() => setModelNotice(null), 3200);
    } finally {
      e.target.value = '';
    }
  };

  const bindTouch = (key: keyof TouchInputState) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (!hasTouchedControl) setHasTouchedControl(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      engineRef.current?.setTouchInput({ [key]: true });
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      engineRef.current?.setTouchInput({ [key]: false });
    },
    onPointerCancel: () => engineRef.current?.setTouchInput({ [key]: false }),
    onPointerLeave: () => engineRef.current?.setTouchInput({ [key]: false }),
  });

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#05070c] text-slate-100"
      style={{ touchAction: 'none' }}
    >
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle dark cinematic edge vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 54%, rgba(3,6,14,0.48) 100%)',
        }}
      />

      {/* WebGL context loss fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#05070c] text-center p-6">
          <h2 className="font-display text-2xl font-semibold text-white mb-2">
            Graphics context interrupted
          </h2>
          <p className="text-sm text-slate-400 mb-5 max-w-sm">
            The 3D renderer lost its WebGL context. Reload the page to continue driving.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 text-sm font-medium bg-amber-500 text-slate-950 rounded-md hover:bg-amber-400 transition-colors cursor-pointer"
          >
            Reload Game
          </button>
        </div>
      )}

      {/* Minimal translucent title overlay + compact start dock over live orbiting 3D car */}
      {!hud.started && !dealershipOpen && !contextLost && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-8">
          <div className="max-w-lg">
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.02] drop-shadow-[0_2px_18px_rgba(0,0,0,0.75)]">
              Nocturne Express
            </h1>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-200/90 font-mono-tech drop-shadow-[0_1px_8px_rgba(0,0,0,0.8)]">
              <span>
                {selectedMode === 'city'
                  ? 'Endless City'
                  : selectedMode === 'scenic'
                    ? 'Desert · Plains · Waterfalls'
                    : '3 Laps'}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span>{getCarSpec(activeCarId).shortName}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span>{hud.weatherLabel}</span>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end justify-between">
            <div className="pointer-events-auto hud-panel rounded-lg p-2.5 sm:p-3 flex flex-col gap-2.5 w-fit max-w-full">
              {/* Quick-select Mode pills */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  onClick={() => handleModePreview('scenic')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                    selectedMode === 'scenic' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Desert & Mountains
                </button>
                <button
                  onClick={() => handleModePreview('city')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                    selectedMode === 'city' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Endless City
                </button>
                <button
                  onClick={() => handleModePreview('race')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                    selectedMode === 'race' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Race 3 Laps
                </button>
              </div>

              {/* Paint Swatches + Dealership + Instant Launch row */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 pr-2 border-r border-slate-700/60" role="group" aria-label="Car paint">
                  {CAR_PAINTS.slice(0, 4).map((p) => (
                    <button
                      key={p.id}
                      onClick={() => handlePaintChange(p)}
                      title={p.label}
                      aria-label={`Paint ${p.label}`}
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full cursor-pointer transition-transform ${
                        selectedPaint === p.id
                          ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#060910] scale-105'
                          : 'opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: p.color }}
                    />
                  ))}
                </div>

                <button
                  onClick={openDealership}
                  aria-label="Open car dealership"
                  className="h-9 px-2.5 sm:px-3 rounded-md border border-slate-700/60 flex items-center gap-1.5 text-xs font-medium text-slate-100 hover:border-amber-400/70 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CarFront className="w-4 h-4 text-amber-400" />
                  <span>Dealer</span>
                </button>

                <button
                  onClick={() => handleStart(selectedMode)}
                  className="px-4 sm:px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm sm:text-base tracking-wide rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  PLAY
                </button>

                <button
                  onClick={handleMuteToggle}
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                  className="h-9 w-9 rounded-md border border-slate-700/60 flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="hidden md:flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-200/85 font-mono-tech drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              <span>WASD / Arrows</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>S Rev</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Space Drift</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Shift NOS</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>C Cam</span>
            </div>
          </div>
        </div>
      )}

      {/* Photo / Clean HUD Mode exit trigger */}
      {hud.started && photoMode && !contextLost && (
        <div className="fixed top-4 left-4 z-30">
          <button
            onClick={() => setPhotoMode(false)}
            className="hud-panel px-3 py-2 rounded-md flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Aperture className="w-3.5 h-3.5 text-amber-400" />
            <span>Exit Photo</span>
          </button>
        </div>
      )}

      {/* Active Minimal HUD with Compact Circular Gauge in TOP-RIGHT */}
      {hud.started && !photoMode && !dealershipOpen && !contextLost && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            {/* Top-left compact stats & utility row */}
            <div className="flex flex-col gap-2 items-start">
              <div className="hud-panel rounded-md px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex items-center gap-2.5 sm:gap-4">
                {hud.mode === 'race' && (
                  <>
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-amber-400 leading-none">POS</div>
                      <div className="font-mono-tech text-sm sm:text-lg font-bold text-white leading-none mt-1">
                        {hud.position}/{hud.totalRacers}
                      </div>
                    </div>
                    <div className="w-px h-5 bg-slate-700/60" />
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-slate-400 leading-none">LAP</div>
                      <div className="font-mono-tech text-sm sm:text-lg font-bold text-white leading-none mt-1">
                        {hud.lap}/{hud.totalLaps}
                      </div>
                    </div>
                    <div className="w-px h-5 bg-slate-700/60" />
                  </>
                )}
                {hud.mode === 'city' && (
                  <>
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-amber-400 leading-none">CITY</div>
                      <div className="font-mono-tech text-xs sm:text-base font-semibold text-white leading-none mt-1">
                        {hud.distanceKm.toFixed(1)} km
                      </div>
                    </div>
                    <div className="w-px h-5 bg-slate-700/60" />
                  </>
                )}
                {hud.mode === 'scenic' && (
                  <>
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-emerald-400 leading-none">BIOME</div>
                      <div className="font-mono-tech text-xs sm:text-sm font-semibold text-white leading-none mt-1 whitespace-nowrap">
                        {hud.biomeLabel ?? 'Desert'}
                      </div>
                    </div>
                    <div className="w-px h-5 bg-slate-700/60" />
                  </>
                )}
                <div>
                  <div className="text-[9px] sm:text-[10px] text-slate-400 leading-none">TIME</div>
                  <div className="font-mono-tech text-xs sm:text-base font-semibold text-white leading-none mt-1">
                    {formatTime(hud.mode === 'race' ? hud.raceTime : hud.lapTime)}
                  </div>
                </div>
                <div className="w-px h-5 bg-slate-700/60 hidden sm:block" />
                <div className="hidden sm:block">
                  <div className="text-[10px] text-slate-400 leading-none">SCORE</div>
                  <div className="font-mono-tech text-base font-semibold text-sky-300 leading-none mt-1">
                    {hud.score.toLocaleString()}
                    {hud.combo > 1 && <span className="text-amber-400 text-xs ml-1.5">x{hud.combo}</span>}
                  </div>
                </div>
                <div className="w-px h-5 bg-slate-700/60 hidden md:block" />
                <div className="hidden md:block">
                  <div className="text-[10px] text-slate-400 leading-none">SKY</div>
                  <div className="font-mono-tech text-xs font-medium text-slate-200 leading-none mt-1">
                    {hud.weatherLabel}
                  </div>
                </div>
              </div>

              {/* Compact Police Wanted Level Stars (visible during city pursuit) */}
              {hud.mode === 'city' && hud.wantedStars > 0 && (
                <div
                  className={`hud-panel px-2.5 py-1 rounded-md flex items-center gap-1 ${
                    hud.policeChasing ? 'border-red-500/60' : 'border-amber-500/40'
                  }`}
                  aria-label={`Wanted level ${hud.wantedStars} out of 5`}
                >
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star
                      key={idx}
                      className={`w-3.5 h-3.5 ${
                        idx < hud.wantedStars
                          ? hud.policeChasing && idx % 2 === 0
                            ? 'fill-red-500 text-red-400'
                            : 'fill-amber-400 text-amber-300'
                          : 'text-slate-600'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Compact utility icons neatly tucked under top-left stats */}
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  onClick={() => setDockOpen((prev) => !prev)}
                  aria-label="Garage and controls"
                  className="hud-panel h-8 px-2.5 rounded-md flex items-center gap-1.5 text-[11px] font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Garage (H)</span>
                </button>
                <button
                  onClick={openDealership}
                  aria-label="Open car dealership"
                  className="hud-panel h-8 px-2.5 rounded-md flex items-center gap-1.5 text-[11px] font-medium text-slate-200 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  <CarFront className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Dealer</span>
                </button>
                <button
                  onClick={() => setPhotoMode(true)}
                  aria-label="Photo mode"
                  title="Photo Mode (P)"
                  className="hud-panel h-8 w-8 rounded-md flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <Aperture className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => engineRef.current?.cycleCamera()}
                  aria-label="Switch camera"
                  title="Camera (C)"
                  className="hud-panel h-8 w-8 rounded-md flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleMuteToggle}
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                  className="hud-panel h-8 w-8 rounded-md flex items-center justify-center text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Garage & Customization Drawer */}
              {dockOpen && (
                <div className="pointer-events-auto hud-panel rounded-md p-3.5 flex flex-col gap-3 w-[256px] sm:w-[276px]">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-semibold tracking-wide text-slate-200">
                      Garage & Mode
                    </span>
                    <button
                      onClick={() => setDockOpen(false)}
                      aria-label="Close garage"
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Mode switcher */}
                  <div className="grid grid-cols-2 gap-1">
                    {(['city', 'scenic', 'race', 'endless'] as GameMode[]).map((m) => (
                      <button
                        key={m}
                        onClick={() => handleStart(m)}
                        className={`py-1 text-[11px] font-medium rounded-sm cursor-pointer ${
                          hud.mode === m
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {m === 'city' ? 'Night City' : m === 'scenic' ? 'Scenic Hwy' : m === 'race' ? 'Race' : 'Loop'}
                      </button>
                    ))}
                  </div>

                  {/* Camera switcher */}
                  <div className="flex items-center gap-1">
                    {CAMERA_OPTIONS.map((opt) => (
                      <button
                        key={opt.mode}
                        onClick={() => handleCameraSelect(opt.mode)}
                        className={`flex-1 py-1 text-[11px] font-medium rounded-sm cursor-pointer ${
                          hud.cameraMode === opt.mode
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Car paint swatches */}
                  <div>
                    <div className="text-[10px] text-slate-400 mb-1.5">Paint</div>
                    <div className="flex items-center gap-2">
                      {CAR_PAINTS.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => handlePaintChange(p)}
                          title={p.label}
                          aria-label={`Paint ${p.label}`}
                          className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                            selectedPaint === p.id
                              ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#060910] scale-110'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: p.color }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Headlight & Taillight accent tints */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="text-[10px] text-slate-400 mb-1.5">Headlights</div>
                      <div className="flex items-center gap-1.5">
                        {HEADLIGHT_TINTS.map((t) => (
                          <button
                            key={t.id}
                            onClick={() => handleHeadTintChange(t)}
                            title={t.label}
                            aria-label={`Headlights ${t.label}`}
                            className={`w-4 h-4 rounded-full cursor-pointer ${
                              selectedHeadTint === t.id
                                ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-[#060910]'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: t.color }}
                          />
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 mb-1.5">Taillight Trail</div>
                      <div className="flex items-center gap-1.5">
                        {TAILLIGHT_TINTS.map((t) => (
                          <button
                            key={t.id}
                            onClick={() => handleTailTintChange(t)}
                            title={t.label}
                            aria-label={`Taillights ${t.label}`}
                            className={`w-4 h-4 rounded-full cursor-pointer ${
                              selectedTailTint === t.id
                                ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-[#060910]'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: t.color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-700/50">
                    <button
                      onClick={handleReset}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 rounded-sm flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                    <button
                      onClick={handleReturnMenu}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 rounded-sm cursor-pointer"
                    >
                      Menu
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".glb,.gltf"
                      onChange={handleCarUpload}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 rounded-sm flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>GLB</span>
                    </button>
                  </div>
                  {modelNotice && <div className="text-[11px] font-mono-tech text-sky-300">{modelNotice}</div>}
                </div>
              )}
            </div>

            {/* TOP-RIGHT Compact Circular Tachometer / Speedometer Gauge */}
            <CornerTachometer
              speedKmh={hud.speedKmh}
              gearLabel={hud.gearLabel}
              rpm={hud.rpm}
              nitro={hud.nitro}
              nitroActive={hud.nitroActive}
            />
          </div>

          {/* Subtle Hazard Ahead warning icon (clean edge alert near top-center) */}
          {hud.hazardAhead && !hud.finished && !hud.countdownLabel && (
            <div className="absolute top-3 sm:top-5 left-1/2 -translate-x-1/2 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] sm:text-xs font-mono-tech tracking-wide">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>AHEAD</span>
            </div>
          )}

          {/* Countdown ("3, 2, 1, GO!") */}
          {hud.countdownLabel && !hud.finished && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div
                className={`font-display font-bold tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)] ${
                  hud.countdownLabel === 'GO!'
                    ? 'text-6xl sm:text-8xl text-amber-400'
                    : 'text-7xl sm:text-9xl text-white'
                }`}
              >
                {hud.countdownLabel}
              </div>
            </div>
          )}

          {/* Transient Drift / Near-Miss Score Popup */}
          {hud.popupText && !hud.finished && !hud.countdownLabel && (
            <div
              key={hud.popupSeq}
              className="absolute top-14 sm:top-16 left-1/2 -translate-x-1/2 pointer-events-none text-center"
            >
              <div className="font-display text-sm sm:text-lg font-bold tracking-wide text-amber-300 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                {hud.popupText}
                {hud.popupPoints > 0 && (
                  <span className="font-mono-tech text-sky-300 ml-2">+{hud.popupPoints}</span>
                )}
              </div>
              {hud.combo > 1 && (
                <div className="font-mono-tech text-[11px] font-semibold text-amber-400/95">
                  Combo x{hud.combo}
                </div>
              )}
            </div>
          )}
          {/* First-10s non-blocking objective toast */}
          {showObjectiveToast && !hud.finished && !hud.countdownLabel && !hud.popupText && (
            <div className="absolute bottom-24 sm:bottom-8 left-1/2 -translate-x-1/2 pointer-events-none">
              <div className="hud-panel px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-mono-tech text-slate-100 whitespace-nowrap">
                {hud.mode === 'race'
                  ? 'Chain drifts for combo multiplier'
                  : hud.mode === 'scenic'
                    ? 'Cruise Desert · Plains · Waterfalls'
                    : 'Near Miss to charge NOS'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Responsive Mobile Touch Controls (bottom corners clear of the road) */}
      {hud.started && !hud.finished && !photoMode && !dealershipOpen && isTouchDevice && !contextLost && (
        <div
          className="fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-3 pb-4 pointer-events-none"
          style={{ touchAction: 'none' }}
        >
          <div className="pointer-events-auto flex items-center gap-2.5">
            <button
              {...bindTouch('left')}
              aria-label="Steer left"
              className={`hud-panel w-16 h-16 rounded-md flex items-center justify-center text-white active:bg-amber-500/35 select-none transition-shadow ${
                !hasTouchedControl ? 'ring-1 ring-amber-400/55 border-amber-400/50' : ''
              }`}
              style={{ touchAction: 'none' }}
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
            <button
              {...bindTouch('right')}
              aria-label="Steer right"
              className={`hud-panel w-16 h-16 rounded-md flex items-center justify-center text-white active:bg-amber-500/35 select-none transition-shadow ${
                !hasTouchedControl ? 'ring-1 ring-amber-400/55 border-amber-400/50' : ''
              }`}
              style={{ touchAction: 'none' }}
            >
              <ChevronRight className="w-8 h-8" />
            </button>
          </div>

          <div className="pointer-events-auto grid grid-cols-2 gap-2">
            <button
              {...bindTouch('drift')}
              className={`hud-panel h-12 w-16 rounded-md text-xs font-display font-bold tracking-wide text-amber-300 active:bg-amber-500/40 select-none transition-shadow ${
                !hasTouchedControl ? 'ring-1 ring-amber-400/55 border-amber-400/50' : ''
              }`}
              style={{ touchAction: 'none' }}
            >
              DRIFT
            </button>
            <button
              {...bindTouch('nitro')}
              className={`hud-panel h-12 w-16 rounded-md text-xs font-display font-bold tracking-wide text-sky-300 active:bg-sky-500/40 select-none transition-shadow ${
                !hasTouchedControl ? 'ring-1 ring-amber-400/55 border-amber-400/50' : ''
              }`}
              style={{ touchAction: 'none' }}
            >
              NOS
            </button>
            <button
              {...bindTouch('brake')}
              className={`hud-panel h-14 w-16 rounded-md text-xs font-display font-bold tracking-wide text-red-400 active:bg-red-500/40 select-none transition-shadow ${
                !hasTouchedControl ? 'ring-1 ring-amber-400/55 border-amber-400/50' : ''
              }`}
              style={{ touchAction: 'none' }}
            >
              BRK/R
            </button>
            <button
              {...bindTouch('gas')}
              className={`h-14 w-16 rounded-md bg-amber-500/90 border border-amber-300/60 text-xs font-display font-bold tracking-wide text-slate-950 active:bg-amber-400 select-none transition-shadow ${
                !hasTouchedControl ? 'ring-1 ring-amber-300/80' : ''
              }`}
              style={{ touchAction: 'none' }}
            >
              GAS
            </button>
          </div>
        </div>
      )}

      {/* Race Finish Results Screen */}
      {hud.started && hud.finished && !contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60">
          <div className="hud-panel rounded-lg p-6 sm:p-8 w-full max-w-md text-center">
            <div className="text-xs font-mono-tech text-amber-400 tracking-wider">
              {hud.totalLaps} Lap Race Finished
            </div>
            <h2 className="font-display text-5xl font-bold text-white mt-1">
              {ordinal(hud.position)} Place
            </h2>

            <div className="mt-5 grid grid-cols-3 gap-3 py-3 border-y border-slate-700/60">
              <div>
                <div className="text-[11px] text-slate-400">Race Time</div>
                <div className="font-mono-tech text-sm sm:text-base font-semibold text-white mt-1">
                  {formatTime(hud.raceTime)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Best Time</div>
                <div className="font-mono-tech text-sm sm:text-base font-semibold text-amber-300 mt-1">
                  {hud.bestRaceTime !== null ? formatTime(hud.bestRaceTime) : '--:--.--'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="font-mono-tech text-sm sm:text-base font-semibold text-sky-300 mt-1">
                  {hud.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-1.5 text-left">
              {hud.standings.map((row) => (
                <div
                  key={row.name}
                  className={`flex items-center justify-between px-3 py-2 rounded-sm text-sm ${
                    row.isPlayer ? 'bg-amber-500/18 text-white font-semibold' : 'text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tech text-xs text-slate-400 w-5">{row.position}.</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.accentColor }}
                    />
                    <span>{row.name}</span>
                  </div>
                  <span className="font-mono-tech text-xs text-slate-300">
                    {row.time !== null ? formatTime(row.time) : 'Racing'}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                onClick={handleReset}
                className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base rounded-md transition-colors cursor-pointer"
              >
                Restart Race
              </button>
              <button
                onClick={handleReturnMenu}
                className="px-4 py-3 hud-panel text-sm font-medium text-slate-200 hover:text-white rounded-md transition-colors cursor-pointer"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Car Dealership Showroom Overlay */}
      {dealershipOpen && !contextLost && (
        <DealershipModal
          inspectedCarId={inspectedCarId}
          activeCarId={activeCarId}
          ownedCars={ownedCars}
          cash={cash}
          selectedPaint={selectedPaint}
          onInspect={handleInspectCar}
          onPaintChange={handlePaintChange}
          onBuyOrSelect={handleBuyOrSelectCar}
          onClose={closeDealership}
        />
      )}
    </div>
  );
}
