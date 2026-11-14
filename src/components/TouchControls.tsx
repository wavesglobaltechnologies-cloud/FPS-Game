import { useRef, useState, type TouchEvent } from 'react';
import {
  ArrowUp,
  Bomb,
  Car,
  Crosshair,
  Eye,
  Flashlight,
  RotateCw,
  Shield,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { GameMode } from '../city/types';

interface TouchControlsProps {
  gameMode: GameMode;
  flashlightOn: boolean;
  isAds: boolean;
  glooCharges: number;
  nearVehicle: boolean;
  isDriving: boolean;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onFireChange: (firing: boolean) => void;
  onToggleScope: () => void;
  onJump: () => void;
  onReload: () => void;
  onGrenade: () => void;
  onGlooWall: () => void;
  onToggleVehicle: () => void;
  onHorn: () => void;
  onEmote: () => void;
  onToggleFlashlight: () => void;
}

const JOYSTICK_RADIUS = 46;

export function TouchControls({
  gameMode,
  flashlightOn,
  isAds,
  glooCharges,
  nearVehicle,
  isDriving,
  onMove,
  onLook,
  onFireChange,
  onToggleScope,
  onJump,
  onReload,
  onGrenade,
  onGlooWall,
  onToggleVehicle,
  onHorn,
  onEmote,
  onToggleFlashlight,
}: TouchControlsProps) {
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const fireTouchId = useRef<number | null>(null);

  const handleJoyStart = (e: TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const rect = e.currentTarget.getBoundingClientRect();
    joyTouchId.current = t.identifier;
    joyCenter.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoy(t.clientX, t.clientY);
  };

  const handleJoyMove = (e: TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        updateJoy(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleJoyEnd = (e: TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
        break;
      }
    }
  };

  const updateJoy = (clientX: number, clientY: number) => {
    const dx = clientX - joyCenter.current.x;
    const dy = clientY - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(JOYSTICK_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnob({ x: kx, y: ky });
    onMove(kx / JOYSTICK_RADIUS, -ky / JOYSTICK_RADIUS);
  };

  const handleLookStart = (e: TouchEvent<HTMLDivElement>) => {
    if (lookTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    lookTouchId.current = t.identifier;
    lookLast.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: TouchEvent<HTMLDivElement>) => {
    if (lookTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lookLast.current.x;
        const dy = t.clientY - lookLast.current.y;
        lookLast.current = { x: t.clientX, y: t.clientY };
        onLook(dx, dy);
        break;
      }
    }
  };

  const handleLookEnd = (e: TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  };

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none touch-none">
      {/* Right-Side Drag-to-Look Surface */}
      <div
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
        className="pointer-events-auto absolute top-0 right-0 bottom-0 left-[40%] touch-none"
      />

      {/* Contextual Drive / Exit Car Pill above Left Joystick */}
      {gameMode !== 'zombie' && (nearVehicle || isDriving) && (
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggleVehicle();
          }}
          className={`pointer-events-auto absolute bottom-58 left-5 flex items-center gap-1.5 rounded-sm border px-3.5 py-2 text-xs font-bold tracking-wider uppercase shadow-lg ${
            isDriving
              ? 'border-amber-400 bg-amber-500/80 text-slate-950'
              : 'border-cyan-400 bg-slate-950/85 text-cyan-300'
          }`}
        >
          <Car className="w-4 h-4" />
          <span>{isDriving ? 'Exit Car' : 'Drive Car'}</span>
        </button>
      )}

      {/* Left Virtual Movement Thumbstick */}
      <div
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
        className="pointer-events-auto absolute bottom-24 left-5 w-26 h-26 rounded-full border-2 border-white/25 bg-slate-950/45 flex items-center justify-center touch-none"
      >
        <div
          className="w-11 h-11 rounded-full border border-amber-300/70 bg-amber-400/50 shadow-lg transition-transform duration-75"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Right Action Cluster */}
      <div className="pointer-events-auto absolute bottom-24 right-4 flex flex-col items-end gap-2 touch-none">
        {isDriving ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onHorn();
              }}
              className="w-16 h-16 rounded-xl border-2 border-amber-400/80 bg-amber-500/35 active:bg-amber-500/60 text-amber-100 flex flex-col items-center justify-center text-[11px] font-bold shadow-lg"
            >
              <Volume2 className="w-5 h-5 mb-0.5" />
              HORN
            </button>
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onToggleVehicle();
              }}
              className="w-16 h-16 rounded-xl border-2 border-rose-400/80 bg-rose-500/35 active:bg-rose-500/60 text-white flex flex-col items-center justify-center text-[11px] font-bold shadow-lg"
            >
              <Car className="w-5 h-5 mb-0.5" />
              EXIT
            </button>
          </div>
        ) : (
          <>
            {/* Secondary Utility Row: Flashlight (Zombie), Emote, Gloo Shield, Scope, Reload, Frag */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onToggleFlashlight();
                }}
                className={`w-11 h-11 rounded-lg border flex flex-col items-center justify-center text-[9px] font-bold ${
                  flashlightOn
                    ? 'border-amber-300 bg-amber-500/40 text-amber-100'
                    : 'border-white/25 bg-slate-950/65 text-slate-300'
                }`}
              >
                <Flashlight className="w-3.5 h-3.5 mb-0.5" />
                LIGHT
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onEmote();
                }}
                className="w-11 h-11 rounded-lg border border-white/25 bg-slate-950/65 text-amber-300 active:bg-white/20 flex flex-col items-center justify-center text-[9px] font-bold"
              >
                <Sparkles className="w-3.5 h-3.5 mb-0.5" />
                EMOTE
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onGlooWall();
                }}
                className={`relative w-11 h-11 rounded-lg border flex flex-col items-center justify-center text-[9px] font-bold ${
                  glooCharges > 0
                    ? 'border-cyan-400/60 bg-cyan-950/70 text-cyan-200 active:bg-cyan-500/40'
                    : 'border-white/15 bg-slate-950/50 text-slate-500'
                }`}
              >
                <Shield className="w-3.5 h-3.5 mb-0.5" />
                WALL
                <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-black flex items-center justify-center">
                  {glooCharges}
                </span>
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onToggleScope();
                }}
                className={`w-11 h-11 rounded-lg border flex flex-col items-center justify-center text-[9px] font-bold transition-colors ${
                  isAds
                    ? 'border-cyan-300 bg-cyan-500/45 text-white'
                    : 'border-white/25 bg-slate-950/65 text-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5 mb-0.5" />
                ADS
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onReload();
                }}
                className="w-11 h-11 rounded-lg border border-white/25 bg-slate-950/65 text-slate-200 active:bg-white/20 flex flex-col items-center justify-center text-[9px] font-bold"
              >
                <RotateCw className="w-3.5 h-3.5 mb-0.5" />
                RLD
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onGrenade();
                }}
                className="w-11 h-11 rounded-lg border border-amber-400/45 bg-slate-950/65 text-amber-300 active:bg-amber-500/30 flex flex-col items-center justify-center text-[9px] font-bold"
              >
                <Bomb className="w-3.5 h-3.5 mb-0.5" />
                FRAG
              </button>
            </div>

            {/* Primary Combat Row: Jump + Fire */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onJump();
                }}
                className="w-13 h-13 rounded-xl border border-white/25 bg-slate-950/70 text-white active:bg-white/20 flex flex-col items-center justify-center text-[10px] font-bold"
              >
                <ArrowUp className="w-5 h-5" />
                JUMP
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const t = e.changedTouches[0];
                  if (t) fireTouchId.current = t.identifier;
                  onFireChange(true);
                }}
                onTouchEnd={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  fireTouchId.current = null;
                  onFireChange(false);
                }}
                onTouchCancel={() => {
                  fireTouchId.current = null;
                  onFireChange(false);
                }}
                className="w-16 h-16 rounded-xl border-2 border-rose-400/80 bg-rose-500/40 active:bg-rose-500/70 text-white flex flex-col items-center justify-center text-xs font-black shadow-lg"
              >
                <Crosshair className="w-6 h-6 mb-0.5" />
                FIRE
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
