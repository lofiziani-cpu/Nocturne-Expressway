import { Check, X } from 'lucide-react';
import { CAR_PAINTS, CarPaintFinish } from '../game/carModel.ts';
import { CarId, CarSpec, DEALERSHIP_CARS } from '../game/dealership.ts';

interface DealershipModalProps {
  inspectedCarId: CarId;
  activeCarId: CarId;
  ownedCars: CarId[];
  cash: number;
  selectedPaint: string;
  onInspect: (car: CarSpec) => void;
  onPaintChange: (paint: CarPaintFinish) => void;
  onBuyOrSelect: (car: CarSpec) => void;
  onClose: () => void;
}

export function DealershipModal({
  inspectedCarId,
  activeCarId,
  ownedCars,
  cash,
  selectedPaint,
  onInspect,
  onPaintChange,
  onBuyOrSelect,
  onClose,
}: DealershipModalProps) {
  const car = DEALERSHIP_CARS.find((c) => c.id === inspectedCarId) ?? DEALERSHIP_CARS[0];
  const isOwned = ownedCars.includes(car.id);
  const isEquipped = activeCarId === car.id;
  const canAfford = cash >= car.price;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-6"
      role="dialog"
      aria-label="Car dealership"
    >
      {/* Clean Top Showroom Bar keeping live 3D car center unobstructed */}
      <div className="flex items-start justify-between gap-2">
        <div className="pointer-events-auto hud-panel rounded-lg px-3.5 py-2 flex items-center gap-3">
          <div>
            <div className="font-display text-sm sm:text-base font-bold text-white leading-tight">
              Nocturne Motors
            </div>
            <div className="font-mono-tech text-[11px] text-amber-300 tabular-nums mt-0.5">
              ${cash.toLocaleString()}
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          aria-label="Close dealership"
          className="pointer-events-auto hud-panel h-9 px-3 rounded-md flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          <span>Done</span>
        </button>
      </div>

      {/* Bottom Showroom Selector Dock leaving the orbiting 3D car clearly visible above */}
      <div className="pointer-events-auto hud-panel rounded-xl p-3 sm:p-4 flex flex-col gap-3 w-full max-w-4xl mx-auto">
        {/* Horizontal vehicle selector row */}
        <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
          {DEALERSHIP_CARS.map((item) => {
            const selected = item.id === inspectedCarId;
            const owned = ownedCars.includes(item.id);
            return (
              <button
                key={item.id}
                onClick={() => onInspect(item)}
                className={`flex flex-col items-start text-left rounded-lg px-3 py-2 min-w-[138px] sm:flex-1 transition-colors cursor-pointer border ${
                  selected
                    ? 'bg-amber-500/18 border-amber-400/80 text-white'
                    : 'bg-slate-900/60 border-slate-700/60 text-slate-300 hover:text-white hover:border-slate-500/70'
                }`}
              >
                <span className="text-[10px] font-medium text-slate-400 leading-none">
                  {item.brand}
                </span>
                <span className="font-display text-xs sm:text-sm font-semibold leading-tight mt-1 whitespace-nowrap">
                  {item.shortName}
                </span>
                <span
                  className={`font-mono-tech text-[11px] mt-1.5 tabular-nums flex items-center gap-1 ${
                    owned ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {owned ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Owned</span>
                    </>
                  ) : (
                    <span>${item.price.toLocaleString()}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active vehicle specs, paint swatches, and action button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-700/50">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-display text-base sm:text-lg font-bold text-white">
                {car.brand} {car.name}
              </span>
              <span className="text-xs text-slate-400">
                {car.category} · {car.drivetrain}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tech text-xs text-slate-200 tabular-nums">
              <span>{car.topSpeedKmh} km/h</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>0–100 {car.zeroToHundred}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{car.horsepower}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Handling {car.handlingScore}</span>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <div className="flex items-center gap-1.5" role="group" aria-label="Showroom paint">
              {CAR_PAINTS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onPaintChange(p)}
                  title={p.label}
                  aria-label={`Paint ${p.label}`}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                    selectedPaint === p.id
                      ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#060910] scale-105'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: p.color }}
                />
              ))}
            </div>

            <button
              onClick={() => onBuyOrSelect(car)}
              className={`px-5 py-2.5 rounded-md font-display font-bold text-xs sm:text-sm tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isOwned
                  ? isEquipped
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : canAfford
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-700 hover:bg-slate-600 text-slate-100'
              }`}
            >
              {isOwned
                ? isEquipped
                  ? 'Drive Now'
                  : 'Select Car'
                : canAfford
                  ? `Buy $${car.price.toLocaleString()}`
                  : 'Test Drive'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
