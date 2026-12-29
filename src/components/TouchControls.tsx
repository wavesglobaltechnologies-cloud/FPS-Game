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
  grenades: number;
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

const JOYSTICK_RADIUS = 48;

export function TouchControls({
  gameMode,
  flashlightOn,
  isAds,
  grenades,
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
  const [joyActive, setJoyActive] = useState(false);
  const [joyOrigin, setJoyOrigin] = useState<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);
  const [firing, setFiring] = useState(false);

  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const fireTouchId = useRef<number | null>(null);
  const fireLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const updateJoy = (clientX: number, clientY: number) => {
    const dx = clientX - joyCenter.current.x;
    const dy = clientY - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(JOYSTICK_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    const nx = kx / JOYSTICK_RADIUS;
    const ny = -ky / JOYSTICK_RADIUS;
    const mag = Math.hypot(nx, ny);
    setKnob({ x: kx, y: ky });
    setSprinting(mag > 0.86);
    onMove(nx, ny);
  };

  const handleJoyZoneStart = (e: TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    joyTouchId.current = t.identifier;
    joyCenter.current = { x: t.clientX, y: t.clientY };
    setJoyOrigin({ x: t.clientX, y: t.clientY });
    setJoyActive(true);
    setKnob({ x: 0, y: 0 });
    setSprinting(false);
  };

  const handleJoyZoneMove = (e: TouchEvent<HTMLDivElement>) => {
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

  const handleJoyZoneEnd = (e: TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setJoyActive(false);
        setJoyOrigin(null);
        setKnob({ x: 0, y: 0 });
        setSprinting(false);
        onMove(0, 0);
        break;
      }
    }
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

  // Drag-to-aim while holding the Fire button (Free Fire / BGMI feel)
  const handleFireStart = (e: TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (fireTouchId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    fireTouchId.current = t.identifier;
    fireLast.current = { x: t.clientX, y: t.clientY };
    setFiring(true);
    onFireChange(true);
  };

  const handleFireMove = (e: TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (fireTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === fireTouchId.current) {
        const dx = t.clientX - fireLast.current.x;
        const dy = t.clientY - fireLast.current.y;
        fireLast.current = { x: t.clientX, y: t.clientY };
        if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
          onLook(dx, dy);
        }
        break;
      }
    }
  };

  const handleFireEnd = (e: TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === fireTouchId.current) {
        fireTouchId.current = null;
        setFiring(false);
        onFireChange(false);
        break;
      }
    }
  };

  const handleFireCancel = () => {
    fireTouchId.current = null;
    setFiring(false);
    onFireChange(false);
  };

  const actionTap = (cb: () => void) => (e: TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    cb();
  };

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none touch-none">
      {/* Left Floating Movement Zone */}
      <div
        onTouchStart={handleJoyZoneStart}
        onTouchMove={handleJoyZoneMove}
        onTouchEnd={handleJoyZoneEnd}
        onTouchCancel={handleJoyZoneEnd}
        className="pointer-events-auto fixed left-0 top-[28%] bottom-0 w-[38%] touch-none"
      />

      {/* Right Drag-to-Look Surface */}
      <div
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
        className="pointer-events-auto fixed top-0 right-0 bottom-0 left-[38%] touch-none"
      />

      {/* Floating Active Joystick OR Subtle Anchored Resting Ring */}
      {joyActive && joyOrigin ? (
        <div
          className={`pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 w-[120px] h-[120px] rounded-full border-2 backdrop-blur-[2px] flex items-center justify-center transition-colors ${
            sprinting
              ? 'border-amber-400/90 bg-amber-500/12 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
              : 'border-white/35 bg-slate-950/35'
          }`}
          style={{ left: joyOrigin.x, top: joyOrigin.y }}
        >
          <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
          <div
            className={`absolute w-12 h-12 rounded-full border-2 shadow-lg ${
              sprinting
                ? 'border-amber-200 bg-amber-400/70'
                : 'border-white/75 bg-white/35'
            }`}
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          />
          {sprinting && (
            <span className="absolute -top-5 text-[9px] font-display font-black tracking-widest uppercase text-amber-300 drop-shadow">
              SPRINT
            </span>
          )}
        </div>
      ) : (
        <div
          className="pointer-events-none fixed w-[108px] h-[108px] rounded-full border border-white/25 bg-slate-950/25 backdrop-blur-[1px] flex items-center justify-center"
          style={{
            left: 'max(1.25rem, calc(env(safe-area-inset-left) + 0.75rem))',
            bottom: 'max(4.5rem, calc(env(safe-area-inset-bottom) + 4.25rem))',
          }}
        >
          <div className="w-11 h-11 rounded-full border border-white/40 bg-white/15" />
        </div>
      )}

      {/* Contextual Drive / Exit Pill above Joystick */}
      {gameMode !== 'zombie' && (nearVehicle || isDriving) && (
        <button
          type="button"
          onTouchStart={actionTap(onToggleVehicle)}
          className={`pointer-events-auto fixed flex items-center gap-1.5 rounded-full border px-4 py-2 text-[11px] font-display font-bold tracking-wider uppercase shadow-xl backdrop-blur-sm active:scale-95 transition-transform ${
            isDriving
              ? 'border-amber-300 bg-amber-500/85 text-slate-950'
              : 'border-cyan-300/80 bg-slate-950/75 text-cyan-200'
          }`}
          style={{
            left: 'max(1.25rem, calc(env(safe-area-inset-left) + 0.75rem))',
            bottom: 'max(12.5rem, calc(env(safe-area-inset-bottom) + 12rem))',
          }}
        >
          <Car className="w-4 h-4" />
          <span>{isDriving ? 'EXIT' : 'DRIVE'}</span>
        </button>
      )}

      {/* Top-Right Compact Utility Mini Buttons (out of thumb zone) */}
      <div
        className="pointer-events-auto fixed flex items-center gap-2"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          right: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        {gameMode === 'zombie' && (
          <button
            type="button"
            onTouchStart={actionTap(onToggleFlashlight)}
            aria-label="Toggle Flashlight"
            className={`w-10 h-10 rounded-full border backdrop-blur-sm flex items-center justify-center active:scale-90 transition-all shadow-md ${
              flashlightOn
                ? 'border-amber-300 bg-amber-400/50 text-amber-50 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                : 'border-white/25 bg-slate-950/55 text-slate-200'
            }`}
          >
            <Flashlight className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onTouchStart={actionTap(onEmote)}
          aria-label="Emote"
          className="w-10 h-10 rounded-full border border-white/25 bg-slate-950/55 backdrop-blur-sm text-amber-300 active:bg-white/20 active:scale-90 flex items-center justify-center transition-transform shadow-md"
        >
          <Sparkles className="w-4 h-4" />
        </button>
      </div>

      {/* Right Ergonomic Combat Arc (BGMI / Free Fire style) */}
      <div
        className="pointer-events-none fixed touch-none"
        style={{
          right: 'max(0.9rem, calc(env(safe-area-inset-right) + 0.5rem))',
          bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.75rem))',
        }}
      >
        {isDriving ? (
          <div className="pointer-events-auto flex items-center gap-3 pb-6">
            <button
              type="button"
              onTouchStart={actionTap(onHorn)}
              className="w-16 h-16 rounded-full border-2 border-amber-300/85 bg-amber-500/40 active:bg-amber-500/75 backdrop-blur-sm text-amber-50 flex flex-col items-center justify-center text-[10px] font-display font-bold shadow-xl active:scale-95 transition-transform"
            >
              <Volume2 className="w-5 h-5 mb-0.5" />
              HORN
            </button>
            <button
              type="button"
              onTouchStart={actionTap(onToggleVehicle)}
              className="w-18 h-18 rounded-full border-2 border-rose-300/85 bg-rose-500/45 active:bg-rose-500/80 backdrop-blur-sm text-white flex flex-col items-center justify-center text-[11px] font-display font-black shadow-xl active:scale-95 transition-transform"
            >
              <Car className="w-5 h-5 mb-0.5" />
              EXIT
            </button>
          </div>
        ) : (
          <div className="relative w-[198px] h-[208px]">
            {/* Primary Big Circular FIRE Button (supports drag-to-aim while holding!) */}
            <button
              type="button"
              onTouchStart={handleFireStart}
              onTouchMove={handleFireMove}
              onTouchEnd={handleFireEnd}
              onTouchCancel={handleFireCancel}
              aria-label="Fire"
              className={`pointer-events-auto absolute right-0 bottom-[26px] w-[82px] h-[82px] rounded-full border-2 backdrop-blur-sm flex flex-col items-center justify-center text-white font-display text-[11px] font-black tracking-wider shadow-2xl transition-transform ${
                firing
                  ? 'border-amber-200 bg-rose-500/80 scale-95 shadow-[0_0_28px_rgba(244,63,94,0.75)]'
                  : 'border-rose-300/90 bg-rose-500/45 shadow-[0_0_20px_rgba(244,63,94,0.35)]'
              }`}
            >
              <Crosshair className="w-7 h-7" />
              <span className="mt-0.5 text-[9px]">FIRE</span>
            </button>

            {/* ADS / Scope — Upper-left of Fire (easy thumb pivot) */}
            <button
              type="button"
              onTouchStart={actionTap(onToggleScope)}
              aria-label="Scope"
              className={`pointer-events-auto absolute right-[6px] top-[18px] w-[54px] h-[54px] rounded-full border-2 backdrop-blur-sm flex flex-col items-center justify-center text-[9px] font-display font-bold active:scale-90 transition-all shadow-lg ${
                isAds
                  ? 'border-cyan-200 bg-cyan-500/65 text-white shadow-[0_0_18px_rgba(34,211,238,0.65)]'
                  : 'border-white/35 bg-slate-950/50 text-slate-100'
              }`}
            >
              <Eye className="w-4 h-4" />
              <span>ADS</span>
            </button>

            {/* Jump — Left-above Fire */}
            <button
              type="button"
              onTouchStart={actionTap(onJump)}
              aria-label="Jump"
              className="pointer-events-auto absolute right-[76px] top-[12px] w-[54px] h-[54px] rounded-full border border-white/35 bg-slate-950/50 active:bg-white/25 backdrop-blur-sm text-white flex flex-col items-center justify-center text-[9px] font-display font-bold active:scale-90 transition-transform shadow-lg"
            >
              <ArrowUp className="w-5 h-5" />
              <span>JUMP</span>
            </button>

            {/* Reload — Directly left of Fire */}
            <button
              type="button"
              onTouchStart={actionTap(onReload)}
              aria-label="Reload"
              className="pointer-events-auto absolute right-[98px] bottom-[68px] w-[48px] h-[48px] rounded-full border border-white/30 bg-slate-950/50 active:bg-white/25 backdrop-blur-sm text-slate-100 flex flex-col items-center justify-center text-[8px] font-display font-bold active:scale-90 transition-transform shadow-lg"
            >
              <RotateCw className="w-4 h-4" />
              <span>RLD</span>
            </button>

            {/* Gloo Shield Wall — Lower-left arc */}
            <button
              type="button"
              onTouchStart={actionTap(onGlooWall)}
              aria-label="Gloo Wall"
              className={`pointer-events-auto absolute right-[94px] bottom-[8px] w-[48px] h-[48px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center text-[8px] font-display font-bold active:scale-90 transition-transform shadow-lg ${
                glooCharges > 0
                  ? 'border-cyan-300/75 bg-cyan-950/65 text-cyan-200 active:bg-cyan-500/45'
                  : 'border-white/15 bg-slate-950/35 text-slate-500'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>WALL</span>
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow">
                {glooCharges}
              </span>
            </button>

            {/* Frag Grenade — Far outer arc with LIVE count badge */}
            <button
              type="button"
              onTouchStart={actionTap(onGrenade)}
              aria-label="Frag Grenade"
              className={`pointer-events-auto absolute right-[150px] bottom-[34px] w-[46px] h-[46px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center text-[8px] font-display font-bold active:scale-90 transition-transform shadow-lg ${
                grenades > 0
                  ? 'border-amber-300/75 bg-slate-950/55 text-amber-300 active:bg-amber-500/35'
                  : 'border-white/15 bg-slate-950/35 text-slate-500'
              }`}
            >
              <Bomb className="w-4 h-4" />
              <span>FRAG</span>
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow">
                {grenades}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
