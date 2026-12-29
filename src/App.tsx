import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bomb,
  Car,
  Check,
  CloudRain,
  Copy,
  Flame,
  Flashlight,
  Link2,
  Maximize,
  Mic,
  MicOff,
  Minimize,
  Moon,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  Skull,
  Smartphone,
  Sparkles,
  Users,
  Wind,
  X,
} from 'lucide-react';
import type { CombatHudSnapshot } from './city/combatSystem';
import type { PlayerHudSnapshot } from './city/playerController';
import {
  CITY_THEMES,
  SUIT_COLOR_SWATCHES,
  VISOR_COLOR_SWATCHES,
  type CharacterAppearance,
  type CityStats,
  type CityTheme,
  type GameMode,
  type KillFeedItem,
  type LoadoutConfig,
  type MultiplayerStatusSnapshot,
  type PrimaryWeaponId,
} from './city/types';
import { PRIMARY_WEAPON_IDS, WEAPONS } from './city/weapons';
import {
  CityViewport,
  type CityViewportHandle,
  type ExtraHudSnapshot,
} from './components/CityViewport';
import { TouchControls } from './components/TouchControls';

const DEFAULT_SEED = 4219;

function loadSavedNumber(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  } catch {
    return fallback;
  }
}

export default function App() {
  const viewportRef = useRef<CityViewportHandle | null>(null);

  const [isTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const mqCoarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 900;
    return mqCoarse || ('ontouchstart' in window && smallViewport);
  });

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });
  const [hideRotateHint, setHideRotateHint] = useState<boolean>(false);

  const [seed, setSeed] = useState<number>(DEFAULT_SEED);
  const [seedInput, setSeedInput] = useState<string>(String(DEFAULT_SEED));
  const [theme, setTheme] = useState<CityTheme>('Downtown Day');
  const [gameMode, setGameMode] = useState<GameMode>('sandbox');
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(true);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [armoryOpen, setArmoryOpen] = useState<boolean>(false);
  const [sensitivity, setSensitivity] = useState<number>(() =>
    loadSavedNumber('fps_sens_mouse', 1.0, 0.3, 3.0)
  );
  const [touchSensitivity, setTouchSensitivity] = useState<number>(() =>
    loadSavedNumber('fps_sens_touch', 1.25, 0.3, 3.0)
  );
  const [adsSensitivity, setAdsSensitivity] = useState<number>(() =>
    loadSavedNumber('fps_sens_ads', 0.55, 0.2, 1.5)
  );
  const [cityLifeEnabled, setCityLifeEnabled] = useState<boolean>(true);

  const [loadout, setLoadout] = useState<LoadoutConfig>({
    primary1: 'assault',
    primary2: 'sniper',
  });

  const [appearance, setAppearance] = useState<CharacterAppearance>({
    suitColor: SUIT_COLOR_SWATCHES[0].hex,
    visorColor: VISOR_COLOR_SWATCHES[0].hex,
  });

  const [playerName, setPlayerName] = useState<string>(() => {
    const tag = Math.floor(10 + Math.random() * 89);
    return `Striker-${tag}`;
  });
  const [joinInput, setJoinInput] = useState<string>('');
  const [copiedRoom, setCopiedRoom] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const autoJoinedRoomRef = useRef<boolean>(false);

  const [mpStatus, setMpStatus] = useState<MultiplayerStatusSnapshot>({
    mode: 'solo',
    roomId: '',
    connecting: false,
    error: null,
    micEnabled: false,
    voiceError: null,
    members: [],
  });

  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);

  const [stats, setStats] = useState<CityStats>({
    buildingCount: 0,
    crateCount: 0,
    rampCount: 0,
    jumpPadCount: 4,
  });

  const [combatHud, setCombatHud] = useState<CombatHudSnapshot>({
    health: 100,
    respawnSeconds: 0,
    kills: 0,
    activeSlot: 0,
    activeWeaponId: 'assault',
    activeWeaponName: 'Assault Rifle',
    slots: [
      { id: 'assault', name: 'Assault Rifle', shortName: 'AR-55', magAmmo: 30, reserveAmmo: 120 },
      { id: 'sniper', name: 'Sniper Rifle', shortName: 'SR-90', magAmmo: 5, reserveAmmo: 25 },
      { id: 'pistol', name: 'Tactical Pistol', shortName: 'P-45', magAmmo: 15, reserveAmmo: Infinity },
    ],
    grenades: 3,
    glooCharges: 3,
    glooMaxCharges: 3,
    isReloading: false,
    isAds: false,
    adsAlpha: 0,
    isSniperScoped: false,
    hitmarker: 'none',
    nearSupplyStation: false,
    pickupNotice: null,
    emoteActive: false,
  });

  const [extraHud, setExtraHud] = useState<ExtraHudSnapshot>({
    gameMode: 'sandbox',
    weather: 'clear',
    flashlightOn: false,
    activeZombies: 0,
    nearVehicleKind: null,
    isDriving: false,
    drivingSpeed: 0,
    airdropActive: false,
    nextAirdropSec: 14,
  });

  // Strict single source of truth for Lobby vs In-Game HUD separation
  const menuOpen = isTouchDevice ? mobileMenuOpen : !isLocked;

  useEffect(() => {
    try {
      window.localStorage.setItem('fps_sens_mouse', String(sensitivity));
      window.localStorage.setItem('fps_sens_touch', String(touchSensitivity));
      window.localStorage.setItem('fps_sens_ads', String(adsSensitivity));
    } catch {
      // ignore storage quota errors
    }
  }, [sensitivity, touchSensitivity, adsSensitivity]);

  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    const syncOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    syncFs();
    syncOrientation();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else {
        if (root.requestFullscreen) await root.requestFullscreen();
        else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (isTouchDevice && orientation?.lock) {
          orientation.lock('landscape').catch(() => {});
        }
      }
    } catch {
      // Fullscreen may be blocked by browser policy (e.g. iOS Safari non-PWA)
    }
  }, [isTouchDevice]);

  // Auto-prune kill feed entries after 6.5s
  useEffect(() => {
    if (killFeed.length === 0) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 6500;
      setKillFeed((prev) => prev.filter((item) => item.timestamp >= cutoff));
    }, 500);
    return () => window.clearInterval(timer);
  }, [killFeed.length]);

  // Auto-join squad when opened via ?room=FF-XXXX invite URL
  useEffect(() => {
    if (!isReady || autoJoinedRoomRef.current) return;
    autoJoinedRoomRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get('room')?.trim();
    if (inviteRoom) {
      const clean = inviteRoom.toUpperCase();
      setJoinInput(clean);
      viewportRef.current?.joinRoom(clean);
    }
  }, [isReady]);

  const handleTelemetry = useCallback(
    (_snap: PlayerHudSnapshot, combat: CombatHudSnapshot, extra: ExtraHudSnapshot) => {
      setCombatHud(combat);
      setExtraHud(extra);
    },
    []
  );

  const handleKillFeed = useCallback((item: KillFeedItem) => {
    setKillFeed((prev) => [item, ...prev].slice(0, 4));
  }, []);

  const handleRemoteMapSync = useCallback(
    (newSeed: number, newTheme: CityTheme, newMode?: GameMode) => {
      setSeed(newSeed);
      setSeedInput(String(newSeed));
      setTheme(newTheme);
      if (newMode) {
        setGameMode(newMode);
      }
    },
    []
  );

  const handleOpenLoadout = useCallback(() => {
    setSettingsOpen(false);
    setArmoryOpen(true);
    if (isTouchDevice) {
      setMobileMenuOpen(true);
    } else {
      viewportRef.current?.unlockPointer();
    }
  }, [isTouchDevice]);

  const handleDeployPlay = () => {
    setSettingsOpen(false);
    setArmoryOpen(false);
    if (isTouchDevice) {
      setMobileMenuOpen(false);
    } else {
      viewportRef.current?.lockPointer();
    }
  };

  const handleGenerateNewMap = () => {
    const nextSeed = Math.floor(1000 + Math.random() * 90000);
    setSeed(nextSeed);
    setSeedInput(String(nextSeed));
    viewportRef.current?.broadcastMapConfig(nextSeed, theme, gameMode);
  };

  const handleSeedSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(seedInput.trim(), 10);
    if (!Number.isNaN(parsed)) {
      const normalized = Math.abs(parsed) % 1000000;
      setSeed(normalized);
      setSeedInput(String(normalized));
      viewportRef.current?.broadcastMapConfig(normalized, theme, gameMode);
    }
  };

  const handleThemeChange = (nextTheme: CityTheme) => {
    setTheme(nextTheme);
    viewportRef.current?.broadcastMapConfig(seed, nextTheme, gameMode);
  };

  const handleModeChange = (nextMode: GameMode) => {
    setGameMode(nextMode);
    viewportRef.current?.broadcastMapConfig(seed, theme, nextMode);
  };

  const handleCopyRoom = async () => {
    if (!mpStatus.roomId) return;
    try {
      await navigator.clipboard.writeText(mpStatus.roomId);
      setCopiedRoom(true);
      window.setTimeout(() => setCopiedRoom(false), 1800);
    } catch {
      setCopiedRoom(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!mpStatus.roomId) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', mpStatus.roomId);
      await navigator.clipboard.writeText(url.toString());
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!joinInput.trim()) return;
    viewportRef.current?.joinRoom(joinInput.trim());
  };

  const updatePrimarySlot = (slotKey: 'primary1' | 'primary2', weaponId: PrimaryWeaponId) => {
    setLoadout((prev) => ({
      ...prev,
      [slotKey]: weaponId,
    }));
  };

  const aliveCount = Math.max(
    1,
    mpStatus.members.length > 0 ? mpStatus.members.filter((m) => m.hp > 0).length : combatHud.health > 0 ? 1 : 0
  );
  const totalPlayers = Math.max(1, mpStatus.members.length);
  const healthPct = Math.max(0, Math.min(100, Math.round(combatHud.health)));
  const isCriticalHp = healthPct <= 30;

  return (
    <main className="relative w-screen h-dvh-screen overflow-hidden bg-slate-950 font-sans select-none text-slate-100">
      {/* Live 3D City & Character Viewport */}
      <CityViewport
        ref={viewportRef}
        seed={seed}
        theme={theme}
        gameMode={gameMode}
        loadout={loadout}
        playerName={playerName}
        appearance={appearance}
        sensitivity={sensitivity}
        touchSensitivity={touchSensitivity}
        adsSensitivity={adsSensitivity}
        isTouchDevice={isTouchDevice}
        cityLifeEnabled={cityLifeEnabled}
        lobbyOpen={menuOpen}
        onLockChange={setIsLocked}
        onStatsChange={setStats}
        onTelemetry={handleTelemetry}
        onMultiplayerStatus={setMpStatus}
        onKillFeed={handleKillFeed}
        onRemoteMapSync={handleRemoteMapSync}
        onOpenLoadout={handleOpenLoadout}
        onReady={() => setIsReady(true)}
        onError={(msg) => setErrorMsg(msg)}
      />

      {/* Fatal / WebGL Fallback Banner */}
      {errorMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-6">
          <div className="max-w-md border border-rose-500/40 bg-slate-900 p-6 shadow-2xl">
            <h2 className="font-display text-lg font-bold text-rose-300 mb-2">
              3D Engine Unavailable
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Initial Loading Splash */}
      {!isReady && !errorMsg && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 pointer-events-none">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
            <div className="font-display text-xs tracking-[0.28em] uppercase text-amber-400">
              Deploying Tactical Sandbox...
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 1: FREE FIRE BATTLE ROYALE LOBBY (Strictly hidden when in-game)
         ===================================================================== */}
      <div
        className={
          isReady && !errorMsg && menuOpen
            ? 'fixed inset-0 z-30 pointer-events-none'
            : 'hidden'
        }
      >
        {/* Subtle top/bottom edge vignette so 3D character in center remains crystal clear */}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-slate-950/75 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/80 to-transparent" />

        {/* LEFT COLUMN: Profile Card + Squad Panel + Armory CTA */}
        <div
          className="fixed flex flex-col justify-between gap-2 w-[45vw] max-w-[260px] sm:w-72 pointer-events-none"
          style={{
            top: 'max(0.75rem, env(safe-area-inset-top))',
            bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            left: 'max(0.75rem, env(safe-area-inset-left))',
          }}
        >
          {/* Top-Left: Player Profile Card + Suit/Visor Swatches */}
          <div className="pointer-events-auto border-l-4 border-amber-400 border-y border-r border-white/15 bg-slate-950/90 p-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 mb-2">
              {gameMode === 'zombie' ? (
                <span className="inline-flex items-center gap-1 bg-rose-500/20 border border-rose-400/50 px-2 py-0.5 text-[10px] font-display font-bold tracking-widest uppercase text-rose-300">
                  <Skull className="w-3 h-3 text-rose-400" />
                  Zombie Night · Co-op
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-display font-bold tracking-widest uppercase text-amber-300">
                  <Flame className="w-3 h-3 text-amber-400" />
                  Ranked Sandbox
                </span>
              )}
              <span className="font-mono-num text-[11px] font-bold text-slate-200">
                KILLS: <span className="text-amber-400">{combatHud.kills}</span>
              </span>
            </div>

            <input
              type="text"
              value={playerName}
              maxLength={14}
              onChange={(e) => setPlayerName(e.target.value)}
              aria-label="Player Name"
              className="w-full bg-slate-900 border border-white/15 px-2.5 py-1.5 font-tactical text-base font-bold tracking-wide text-white focus:border-amber-400 focus:outline-none mb-2.5"
            />

            {/* Suit & Visor Customization Swatches */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-tactical uppercase tracking-wider text-slate-400">
                  Suit
                </span>
                <div className="flex items-center gap-1.5">
                  {SUIT_COLOR_SWATCHES.map((sw) => {
                    const active = appearance.suitColor === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={`Suit: ${sw.label}`}
                        onClick={() => setAppearance((p) => ({ ...p, suitColor: sw.hex }))}
                        className={`w-4 h-4 rounded-sm border transition-transform ${
                          active
                            ? 'border-white scale-115 ring-1 ring-amber-400'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-tactical uppercase tracking-wider text-slate-400">
                  Visor
                </span>
                <div className="flex items-center gap-1.5">
                  {VISOR_COLOR_SWATCHES.map((sw) => {
                    const active = appearance.visorColor === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={`Visor: ${sw.label}`}
                        onClick={() => setAppearance((p) => ({ ...p, visorColor: sw.hex }))}
                        className={`w-4 h-4 rounded-sm border transition-transform ${
                          active
                            ? 'border-white scale-115 ring-1 ring-cyan-300'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Mid-Left: Squad / Room (Max 6 Players) */}
          <div className="pointer-events-auto flex-1 min-h-0 flex flex-col border border-white/15 bg-slate-950/88 p-3 shadow-2xl">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 font-display text-[11px] font-bold tracking-widest uppercase text-amber-300">
                <Users className="w-3.5 h-3.5" />
                Squad ({mpStatus.members.length || 1}/6)
              </div>
              {mpStatus.mode === 'client' && (
                <button
                  type="button"
                  onClick={() => viewportRef.current?.hostNewRoom()}
                  className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300 hover:text-cyan-200 underline"
                >
                  Host Own
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
              {Array.from({ length: 6 }).map((_, slotIdx) => {
                const member = mpStatus.members[slotIdx];
                if (member) {
                  return (
                    <div
                      key={member.id}
                      className={`flex items-center justify-between px-2 py-1 text-xs border ${
                        member.isLocal
                          ? 'border-amber-400/50 bg-amber-500/12 text-white'
                          : 'border-white/10 bg-slate-900/80 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_6px_#34d399]" />
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: member.color }}
                        />
                        <span className="truncate font-tactical font-semibold tracking-wide">
                          {member.name}
                          {member.isLocal ? ' (You)' : ''}
                        </span>
                      </div>
                      {member.isHost && (
                        <span className="text-[9px] font-display font-bold uppercase text-amber-400 ml-1">
                          HOST
                        </span>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={`empty-${slotIdx}`}
                    className="flex items-center justify-between px-2 py-1 text-[11px] border border-dashed border-white/10 bg-slate-900/35 text-slate-500"
                  >
                    <span className="font-tactical uppercase tracking-wider">
                      Slot {slotIdx + 1} · Open
                    </span>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleJoinSubmit} className="mt-2 pt-2 border-t border-white/10 flex gap-1.5">
              <input
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="FF-XXXX"
                maxLength={120}
                className="flex-1 min-w-0 bg-slate-900 border border-white/15 px-2 py-1.5 font-mono-num text-xs uppercase text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={mpStatus.connecting}
                className="px-2.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-display text-[10px] font-black tracking-wider uppercase transition-colors"
              >
                {mpStatus.connecting ? '...' : 'JOIN SQUAD'}
              </button>
            </form>
            {mpStatus.error && (
              <p className="mt-1 text-[10px] leading-tight text-rose-400">{mpStatus.error}</p>
            )}
          </div>

          {/* Bottom-Left: Armory / Loadout Trigger */}
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setArmoryOpen(true);
            }}
            className="pointer-events-auto group border-l-4 border-cyan-400 border-y border-r border-white/20 bg-slate-950/92 hover:bg-slate-900 px-3.5 py-2.5 text-left shadow-2xl transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-black tracking-widest uppercase text-cyan-300 group-hover:text-cyan-200">
                Armory / Loadout
              </span>
              <span className="text-[10px] font-mono-num text-slate-400">2P + 1S</span>
            </div>
            <div className="mt-1 font-tactical text-xs font-semibold text-slate-200 truncate">
              {WEAPONS[loadout.primary1].shortName} · {WEAPONS[loadout.primary2].shortName} ·{' '}
              {WEAPONS.pistol.shortName}
            </div>
          </button>
        </div>

        {/* RIGHT COLUMN: Top-Right Room Code + Fullscreen + Gear | Bottom-Right DEPLOY / PLAY */}
        <div
          className="fixed flex flex-col justify-between items-end pointer-events-none"
          style={{
            top: 'max(0.75rem, env(safe-area-inset-top))',
            bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            right: 'max(0.75rem, env(safe-area-inset-right))',
          }}
        >
          {/* Top-Right: Compact Room Code Pill + Fullscreen + Settings Gear */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 border border-white/15 bg-slate-950/90 px-2 sm:px-3 py-1.5 sm:py-2 shadow-xl">
              <span className="hidden sm:inline text-[10px] font-tactical uppercase tracking-widest text-slate-400">
                Room
              </span>
              <span className="font-mono-num text-xs sm:text-sm font-black tracking-widest text-amber-300">
                {mpStatus.roomId || '....'}
              </span>
              <button
                type="button"
                onClick={handleCopyRoom}
                title="Copy Room Code"
                className="p-1 bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
              >
                {copiedRoom ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                title="Copy Invite Link"
                className="p-1 bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 transition-colors"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className="border border-white/20 bg-slate-950/90 hover:bg-slate-900 hover:border-cyan-400/60 p-2 sm:p-2.5 text-slate-200 hover:text-cyan-300 shadow-xl transition-colors"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setArmoryOpen(false);
                setSettingsOpen(true);
              }}
              title="Match & Map Settings"
              className="border border-white/20 bg-slate-950/90 hover:bg-slate-900 hover:border-amber-400/60 p-2 sm:p-2.5 text-slate-200 hover:text-amber-300 shadow-xl transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* Bottom-Right: Mode Switcher + Slanted Glowing DEPLOY / PLAY CTA */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            {/* Quick Mode Selector (Sandbox BR vs Zombie Night) */}
            <div className="grid grid-cols-2 border border-white/20 bg-slate-950/92 p-0.5 shadow-xl">
              <button
                type="button"
                onClick={() => handleModeChange('sandbox')}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 font-display text-[10px] font-black tracking-wider uppercase transition-colors ${
                  gameMode === 'sandbox'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Flame className="w-3 h-3" />
                Sandbox BR
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('zombie')}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 font-display text-[10px] font-black tracking-wider uppercase transition-colors ${
                  gameMode === 'zombie'
                    ? 'bg-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,0.6)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Skull className="w-3 h-3" />
                Zombie Night
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 bg-slate-950/80 border border-white/10 px-2.5 py-1 text-[10px] font-tactical tracking-wider uppercase text-slate-300">
              <span>{gameMode === 'zombie' ? 'Night Only · No Friendly Fire' : theme}</span>
              <span className="text-slate-600">|</span>
              <span className="font-mono-num">SEED {seed}</span>
            </div>

            <button
              type="button"
              onClick={handleDeployPlay}
              className={`group relative -skew-x-10 border-2 px-8 py-3.5 sm:px-10 sm:py-4 active:scale-95 transition-all ${
                gameMode === 'zombie'
                  ? 'border-rose-200/80 bg-gradient-to-r from-rose-700 via-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-400 shadow-[0_0_28px_rgba(244,63,94,0.55)]'
                  : 'border-yellow-200/80 bg-gradient-to-r from-orange-600 via-amber-500 to-yellow-400 hover:from-orange-500 hover:to-yellow-300 shadow-[0_0_28px_rgba(255,153,0,0.55)]'
              }`}
            >
              <span className="flex skew-x-10 items-center gap-2.5 font-display text-base sm:text-xl font-black tracking-widest uppercase text-slate-950">
                <Play className="w-5 h-5 fill-slate-950" />
                {gameMode === 'zombie' ? 'SURVIVE NIGHT' : 'DEPLOY / PLAY'}
              </span>
            </button>
          </div>
        </div>

        {/* SETTINGS MODAL (Map Theme, Seed, Sensitivity, City Life ON/OFF) */}
        {settingsOpen && (
          <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4">
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto border-t-4 border-amber-400 border-x border-b border-white/20 bg-slate-950/95 p-4 sm:p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-white/10">
                <div className="flex items-center gap-2 font-display text-sm font-bold tracking-widest uppercase text-amber-300">
                  <Settings className="w-4 h-4" />
                  Tactical Settings
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Match Mode Selector */}
                <div>
                  <label className="block text-[11px] font-tactical uppercase tracking-wider text-slate-400 mb-1.5">
                    Game Mode
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleModeChange('sandbox')}
                      className={`px-2 py-2 text-[11px] font-tactical font-bold uppercase border transition-colors ${
                        gameMode === 'sandbox'
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      Sandbox BR (Traffic & PvP)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeChange('zombie')}
                      className={`px-2 py-2 text-[11px] font-tactical font-bold uppercase border transition-colors ${
                        gameMode === 'zombie'
                          ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                          : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      Zombie Night (Co-op)
                    </button>
                  </div>
                </div>

                {/* Theme Selector */}
                <div>
                  <label className="block text-[11px] font-tactical uppercase tracking-wider text-slate-400 mb-1.5">
                    City Layout Theme {gameMode === 'zombie' ? '(Night Lighting Locked)' : ''}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CITY_THEMES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleThemeChange(t)}
                        className={`px-2 py-2 text-[11px] font-tactical font-bold uppercase border transition-colors ${
                          theme === t
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Seed & Map Actions */}
                <div>
                  <label className="block text-[11px] font-tactical uppercase tracking-wider text-slate-400 mb-1.5">
                    World Seed ({stats.buildingCount} Buildings · {stats.crateCount} Crates)
                  </label>
                  <form onSubmit={handleSeedSubmit} className="flex gap-1.5 mb-2">
                    <input
                      type="number"
                      value={seedInput}
                      onChange={(e) => setSeedInput(e.target.value)}
                      className="flex-1 bg-slate-900 border border-white/15 px-3 py-1.5 font-mono-num text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold uppercase"
                    >
                      Apply
                    </button>
                  </form>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateNewMap}
                      className="flex items-center justify-center gap-1.5 border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 py-2 text-xs font-tactical font-bold uppercase text-cyan-200"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Generate New Map
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        viewportRef.current?.respawn();
                        setSettingsOpen(false);
                      }}
                      className="flex items-center justify-center gap-1.5 border border-white/20 bg-slate-900 hover:bg-slate-800 py-2 text-xs font-tactical font-bold uppercase text-slate-200"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Respawn Player
                    </button>
                  </div>
                </div>

                {/* Sensitivity Sliders (Mouse, Touch Look, ADS/Scope) */}
                <div className="space-y-3 border border-white/10 bg-slate-900/60 p-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-tactical uppercase tracking-wider text-slate-300 mb-1">
                      <span>{isTouchDevice ? 'General Aim Sensitivity' : 'Mouse Aim Sensitivity'}</span>
                      <span className="font-mono-num text-amber-300">{sensitivity.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.3"
                      max="3.0"
                      step="0.05"
                      value={sensitivity}
                      onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] font-tactical uppercase tracking-wider text-slate-300 mb-1">
                      <span>Touch Look Sensitivity</span>
                      <span className="font-mono-num text-cyan-300">{touchSensitivity.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.3"
                      max="3.0"
                      step="0.05"
                      value={touchSensitivity}
                      onChange={(e) => setTouchSensitivity(parseFloat(e.target.value))}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] font-tactical uppercase tracking-wider text-slate-300 mb-1">
                      <span>ADS / Scope Sensitivity</span>
                      <span className="font-mono-num text-emerald-300">{adsSensitivity.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="1.5"
                      step="0.05"
                      value={adsSensitivity}
                      onChange={(e) => setAdsSensitivity(parseFloat(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>

                {/* City Life (NPCs / Traffic) Toggle */}
                <div className="flex items-center justify-between border border-white/15 bg-slate-900 px-3 py-2.5">
                  <div>
                    <div className="text-xs font-tactical font-bold uppercase tracking-wider text-white">
                      City Life (NPCs / Traffic)
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Turn OFF for maximum FPS on weaker devices
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCityLifeEnabled((v) => !v)}
                    className={`px-3 py-1 font-display text-xs font-black uppercase border transition-colors ${
                      cityLifeEnabled
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300'
                        : 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {cityLifeEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ARMORY / LOADOUT HORIZONTAL WEAPON SELECTOR MODAL */}
        {armoryOpen && (
          <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
            <div className="w-full max-w-2xl border-t-4 border-cyan-400 border-x border-b border-white/20 bg-slate-950/95 p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-white/10">
                <div>
                  <div className="font-display text-sm font-black tracking-widest uppercase text-cyan-300">
                    Armory · Tactical Loadout
                  </div>
                  <div className="text-[11px] font-tactical text-slate-400">
                    Equip 2 Primary Weapons + Tactical Pistol Secondary
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setArmoryOpen(false)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Primary Slot 1 */}
                <div>
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                    Slot [1] Primary Weapon 1
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PRIMARY_WEAPON_IDS.map((wid) => {
                      const spec = WEAPONS[wid];
                      const active = loadout.primary1 === wid;
                      return (
                        <button
                          key={`p1-${wid}`}
                          type="button"
                          onClick={() => updatePrimarySlot('primary1', wid)}
                          className={`p-2.5 text-left border transition-colors ${
                            active
                              ? 'border-amber-400 bg-amber-500/20 text-white'
                              : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/35'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-display text-xs font-bold">{spec.shortName}</span>
                            <span className="font-mono-num text-[10px] text-amber-300">
                              {spec.damage} DMG
                            </span>
                          </div>
                          <div className="text-[11px] font-tactical mt-0.5 truncate">{spec.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary Slot 2 */}
                <div>
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-cyan-300 mb-1.5">
                    Slot [2] Primary Weapon 2
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PRIMARY_WEAPON_IDS.map((wid) => {
                      const spec = WEAPONS[wid];
                      const active = loadout.primary2 === wid;
                      return (
                        <button
                          key={`p2-${wid}`}
                          type="button"
                          onClick={() => updatePrimarySlot('primary2', wid)}
                          className={`p-2.5 text-left border transition-colors ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-white'
                              : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/35'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-display text-xs font-bold">{spec.shortName}</span>
                            <span className="font-mono-num text-[10px] text-cyan-300">
                              {spec.damage} DMG
                            </span>
                          </div>
                          <div className="text-[11px] font-tactical mt-0.5 truncate">{spec.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Secondary Slot 3 (Fixed) */}
                <div className="flex items-center justify-between border border-white/15 bg-slate-900/90 px-3 py-2">
                  <div>
                    <span className="text-[10px] font-display uppercase tracking-wider text-slate-400 mr-2">
                      Slot [3] Secondary
                    </span>
                    <span className="font-tactical text-sm font-bold text-white">
                      {WEAPONS.pistol.name} ({WEAPONS.pistol.shortName})
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] text-emerald-300">
                    ∞ RESERVE AMMO
                  </span>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setArmoryOpen(false)}
                  className="border border-white/20 bg-slate-900 hover:bg-slate-800 px-4 py-2 font-display text-xs font-bold uppercase text-slate-200"
                >
                  Save Loadout
                </button>
                <button
                  type="button"
                  onClick={handleDeployPlay}
                  className="bg-gradient-to-r from-orange-500 to-amber-400 hover:from-orange-400 hover:to-amber-300 px-5 py-2 font-display text-xs font-black uppercase text-slate-950"
                >
                  Deploy Now
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
          VIEW 2: CLEAN ZERO-OVERLAP IN-GAME HUD (Strictly hidden in Lobby)
         ===================================================================== */}
      <div
        className={
          isReady && !errorMsg && !menuOpen
            ? 'fixed inset-0 z-20 pointer-events-none'
            : 'hidden'
        }
      >
        {/* TOP-LEFT: Compact Alive Badge + Mic ON/OFF Toggle (+ Mobile Lobby Button) + Airdrop Status */}
        <div className="fixed top-3 left-3 sm:top-4 sm:left-4 flex flex-col items-start gap-1.5">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="flex items-center gap-2 border-l-3 border-amber-400 border-y border-r border-white/15 bg-slate-950/85 px-2.5 py-1.5 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-display text-[11px] font-bold tracking-wider uppercase text-white">
                ALIVE <span className="font-mono-num text-amber-300">{aliveCount}/{totalPlayers}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => viewportRef.current?.toggleMic()}
              className={`flex items-center gap-1.5 border px-2.5 py-1.5 text-[11px] font-tactical font-bold uppercase tracking-wider shadow-lg transition-colors ${
                mpStatus.micEnabled
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                  : 'border-white/20 bg-slate-950/85 text-slate-300 hover:border-white/40'
              }`}
            >
              {mpStatus.micEnabled ? (
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <MicOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>Mic: {mpStatus.micEnabled ? 'ON' : 'OFF'}</span>
              {!isTouchDevice && <span className="text-[9px] text-slate-400">[V]</span>}
            </button>

            {isTouchDevice && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="border border-amber-400/50 bg-slate-950/85 px-2.5 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-amber-300"
              >
                LOBBY
              </button>
            )}
          </div>

          {/* Zombie Mode: Weather, Horde, Zero Friendly Fire & Flashlight Status */}
          {gameMode === 'zombie' && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1.5 border border-rose-400/50 bg-slate-950/85 px-2.5 py-1 text-[10px] font-tactical font-bold uppercase tracking-wider text-rose-200">
                <Skull className="w-3 h-3 text-rose-400" />
                <span>Horde: {extraHud.activeZombies}</span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-300">No Friendly Fire</span>
              </div>

              <div className="flex items-center gap-1.5 border border-sky-400/40 bg-slate-950/85 px-2.5 py-1 text-[10px] font-tactical font-bold uppercase tracking-wider text-sky-200">
                {extraHud.weather === 'storm' ? (
                  <Wind className="w-3 h-3 text-sky-300" />
                ) : extraHud.weather === 'rain' ? (
                  <CloudRain className="w-3 h-3 text-sky-300" />
                ) : (
                  <Moon className="w-3 h-3 text-indigo-300" />
                )}
                <span>
                  {extraHud.weather === 'storm'
                    ? 'Heavy Winds + Rain'
                    : extraHud.weather === 'rain'
                      ? 'Night Rain'
                      : 'Dark Night'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => viewportRef.current?.touchFlashlight()}
                className={`flex items-center gap-1.5 border px-2.5 py-1 text-[10px] font-tactical font-bold uppercase tracking-wider transition-colors ${
                  extraHud.flashlightOn
                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                    : 'border-white/20 bg-slate-950/85 text-slate-400'
                }`}
              >
                <Flashlight className="w-3 h-3" />
                <span>Light: {extraHud.flashlightOn ? 'ON' : 'OFF'}</span>
                {!isTouchDevice && <span className="text-[9px] text-slate-400">[L]</span>}
              </button>
            </div>
          )}

          {/* Subtle Airdrop Timer / Golden Crate Active Indicator */}
          <div
            className={`flex items-center gap-1.5 border px-2.5 py-1 text-[10px] font-tactical font-bold uppercase tracking-wider ${
              extraHud.airdropActive
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                : 'border-white/10 bg-slate-950/75 text-slate-300'
            }`}
          >
            <Package className="w-3 h-3 text-amber-400" />
            {extraHud.airdropActive ? (
              <span>Golden Airdrop Active (RPG-7)</span>
            ) : (
              <span>
                Airdrop in <span className="font-mono-num text-amber-300">{extraHud.nextAirdropSec}s</span>
              </span>
            )}
          </div>

          {mpStatus.voiceError && (
            <div className="border border-rose-500/50 bg-slate-950/90 px-2.5 py-1 text-[10px] text-rose-300 max-w-xs">
              {mpStatus.voiceError}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Crisp Kill Feed (shifted below mobile utility buttons) */}
        {killFeed.length > 0 && (
          <div
            className="fixed flex flex-col items-end gap-1.5"
            style={{
              top: isTouchDevice
                ? 'max(3.75rem, calc(env(safe-area-inset-top) + 3rem))'
                : 'max(0.75rem, env(safe-area-inset-top))',
              right: 'max(0.75rem, env(safe-area-inset-right))',
            }}
          >
            {killFeed.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-1.5 border-r-3 border-amber-400 border-y border-l border-white/15 bg-slate-950/85 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-tactical shadow-lg"
              >
                <span className="font-bold text-amber-300">{item.killer}</span>
                <span className="text-slate-400 text-[9px] sm:text-[10px]">[{item.weapon}]</span>
                {item.headshot && (
                  <span className="bg-rose-500/25 border border-rose-400/60 px-1 text-[8px] sm:text-[9px] font-display font-black uppercase text-rose-300">
                    HS
                  </span>
                )}
                <span className="font-bold text-white">{item.victim}</span>
              </div>
            ))}
          </div>
        )}

        {/* Subtle Portrait Rotate-to-Landscape Hint (dismissible) */}
        {isTouchDevice && isPortrait && !hideRotateHint && (
          <div className="pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-amber-400/50 bg-slate-950/90 backdrop-blur-sm px-3.5 py-1.5 text-[10px] font-tactical font-bold uppercase tracking-wider text-amber-200 shadow-xl">
            <Smartphone className="w-3.5 h-3.5 rotate-90 text-amber-400" />
            <span>Rotate phone for best FPS view</span>
            <button
              type="button"
              onClick={() => setHideRotateHint(true)}
              aria-label="Dismiss hint"
              className="ml-1 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* SNIPER SCOPE OVERLAY */}
        {combatHud.isSniperScoped && (
          <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
            <div className="relative w-72 h-72 sm:w-96 sm:h-96 rounded-full border-2 border-cyan-300/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.82)]">
              <div className="absolute inset-x-0 top-1/2 h-px bg-cyan-300/75" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-cyan-300/75" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-rose-500" />
            </div>
          </div>
        )}

        {/* CENTER CROSSHAIR & HITMARKER */}
        {!combatHud.isSniperScoped &&
          !extraHud.isDriving &&
          !combatHud.emoteActive &&
          combatHud.respawnSeconds <= 0 && (
            <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative flex items-center justify-center">
                {(() => {
                  const spreadGap = combatHud.isAds ? 4 : 9;
                  return (
                    <>
                      <span
                        className="absolute w-2.5 h-0.5 bg-white shadow-[0_0_2px_#000]"
                        style={{ transform: `translateX(-${spreadGap + 5}px)` }}
                      />
                      <span
                        className="absolute w-2.5 h-0.5 bg-white shadow-[0_0_2px_#000]"
                        style={{ transform: `translateX(${spreadGap + 5}px)` }}
                      />
                      <span
                        className="absolute h-2.5 w-0.5 bg-white shadow-[0_0_2px_#000]"
                        style={{ transform: `translateY(-${spreadGap + 5}px)` }}
                      />
                      <span
                        className="absolute h-2.5 w-0.5 bg-white shadow-[0_0_2px_#000]"
                        style={{ transform: `translateY(${spreadGap + 5}px)` }}
                      />
                      <span className="w-1 h-1 rounded-full bg-amber-400" />
                    </>
                  );
                })()}

                {combatHud.hitmarker !== 'none' && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span
                      className={`absolute w-5 h-0.5 rotate-45 ${
                        combatHud.hitmarker === 'head' ? 'bg-rose-500' : 'bg-white'
                      }`}
                    />
                    <span
                      className={`absolute w-5 h-0.5 -rotate-45 ${
                        combatHud.hitmarker === 'head' ? 'bg-rose-500' : 'bg-white'
                      }`}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

        {/* CONTEXTUAL PROMPTS / PICKUP NOTICES */}
        <div
          className="fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5"
          style={{
            bottom: isTouchDevice
              ? 'max(6.75rem, calc(env(safe-area-inset-bottom) + 6.5rem))'
              : '8rem',
          }}
        >
          {combatHud.pickupNotice && (
            <div className="border border-amber-400/70 bg-slate-950/90 px-3 py-1 font-display text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-amber-300 shadow-lg">
              {combatHud.pickupNotice}
            </div>
          )}

          {gameMode !== 'zombie' && extraHud.isDriving && (
            <div className="flex items-center gap-2 border border-amber-400/60 bg-slate-950/90 px-3 py-1 text-[10px] sm:text-xs font-tactical font-bold uppercase tracking-wider text-amber-200 shadow-lg">
              <Car className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {isTouchDevice
                  ? `${Math.round(extraHud.drivingSpeed)} m/s`
                  : `Driving (${Math.round(extraHud.drivingSpeed)} m/s) · Space Drift · [H] Horn · [F] Exit`}
              </span>
            </div>
          )}

          {!isTouchDevice && gameMode !== 'zombie' && !extraHud.isDriving && extraHud.nearVehicleKind && (
            <div className="flex items-center gap-1.5 border border-cyan-400/60 bg-slate-950/90 px-3 py-1 text-xs font-tactical font-bold uppercase tracking-wider text-cyan-200 shadow-lg">
              <Car className="w-3.5 h-3.5 text-cyan-400" />
              <span>Press [F] to Drive {extraHud.nearVehicleKind}</span>
            </div>
          )}

          {!extraHud.isDriving && combatHud.nearSupplyStation && (
            <button
              type="button"
              onClick={() => isTouchDevice && viewportRef.current?.touchInteract()}
              className={`border border-emerald-400/70 bg-slate-950/90 px-3 py-1 text-[10px] sm:text-xs font-tactical font-bold uppercase tracking-wider text-emerald-300 shadow-lg ${
                isTouchDevice ? 'pointer-events-auto rounded-full active:scale-95' : ''
              }`}
            >
              {isTouchDevice
                ? 'Tap: Supply Station (Swap Loadout)'
                : 'Supply Station · Press [E] to Swap Loadout'}
            </button>
          )}

          {combatHud.emoteActive && (
            <div className="flex items-center gap-1.5 border border-amber-400/60 bg-slate-950/90 px-3 py-1 text-xs font-display font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              Victory Emote!
            </div>
          )}
        </div>

        {/* ELIMINATION / 5s RESPAWN BANNER */}
        {combatHud.respawnSeconds > 0 && (
          <div className="fixed inset-x-0 top-1/3 flex justify-center">
            <div className="border-y-2 border-rose-500 bg-slate-950/92 px-8 py-4 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 font-display text-lg font-black uppercase tracking-widest text-rose-400">
                <Skull className="w-5 h-5" />
                Eliminated
              </div>
              <div className="mt-1 font-mono-num text-sm font-bold text-white">
                Redeploying in {combatHud.respawnSeconds.toFixed(1)}s
              </div>
            </div>
          </div>
        )}

        {/* BOTTOM-CENTER: Thin Horizontal HP Bar + 3 Compact Weapon Slots */}
        <div
          className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 ${
            isTouchDevice ? 'w-[228px] sm:w-[330px]' : 'w-[290px] sm:w-[390px]'
          }`}
          style={{ bottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}
        >
          {/* Thin HP Bar */}
          <div className="w-full border border-white/20 bg-slate-950/82 backdrop-blur-sm px-2 py-0.5 sm:px-2.5 sm:py-1 shadow-lg">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-display font-bold mb-0.5">
              <span className={isCriticalHp ? 'text-rose-400 animate-pulse' : 'text-white'}>
                HP {healthPct}/100
              </span>
              {combatHud.isReloading && (
                <span className="text-[9px] sm:text-[10px] tracking-widest uppercase text-amber-300 animate-pulse">
                  Reloading...
                </span>
              )}
            </div>
            <div className="h-1.5 sm:h-2 w-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  isCriticalHp
                    ? 'bg-gradient-to-r from-rose-600 to-rose-400'
                    : 'bg-gradient-to-r from-red-500 via-orange-500 to-white'
                }`}
                style={{ width: `${healthPct}%` }}
              />
            </div>
          </div>

          {/* 3 Compact Weapon Slots */}
          <div className="pointer-events-auto grid grid-cols-3 gap-1 w-full">
            {combatHud.slots.map((slot, idx) => {
              const slotIdx = idx as 0 | 1 | 2;
              const isActive = combatHud.activeSlot === slotIdx;
              const isInfinite = !Number.isFinite(slot.reserveAmmo);
              return (
                <button
                  key={`${slot.id}-${idx}`}
                  type="button"
                  onClick={() => viewportRef.current?.selectSlot(slotIdx)}
                  className={`flex flex-col justify-between px-1.5 py-1 sm:px-2 sm:py-1.5 text-left border backdrop-blur-sm transition-all ${
                    isActive
                      ? 'border-amber-400 bg-slate-900/92 shadow-[0_0_12px_rgba(255,153,0,0.4)]'
                      : 'border-white/15 bg-slate-950/78 text-slate-300 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`font-display text-[9px] sm:text-[10px] font-black truncate ${
                        isActive ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {isTouchDevice ? slot.shortName : `[${idx + 1}] ${slot.shortName}`}
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] sm:text-xs font-bold text-white leading-tight">
                    {slot.magAmmo}
                    <span className="text-[9px] sm:text-[10px] text-slate-400">
                      /{isInfinite ? '∞' : slot.reserveAmmo}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* BOTTOM-RIGHT (Desktop Only): Grenade + Gloo Shield Counters & Keybinds */}
        {!isTouchDevice && (
          <div className="fixed bottom-3 right-4 flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 border border-amber-400/45 bg-slate-950/88 px-2.5 py-1.5 shadow-lg">
                <Bomb className="w-4 h-4 text-amber-400" />
                <span className="font-mono-num text-xs font-bold text-white">
                  x{combatHud.grenades}
                </span>
                <span className="text-[10px] font-tactical uppercase text-slate-400">[G]</span>
              </div>

              <div className="flex items-center gap-1.5 border border-cyan-400/55 bg-slate-950/88 px-2.5 py-1.5 shadow-lg">
                <Shield className="w-4 h-4 text-cyan-400" />
                <span className="font-mono-num text-xs font-bold text-cyan-200">
                  x{combatHud.glooCharges}/{combatHud.glooMaxCharges}
                </span>
                <span className="text-[10px] font-tactical uppercase text-slate-400">[Q]</span>
              </div>
            </div>

            <div className="border border-white/10 bg-slate-950/80 px-2.5 py-1 font-tactical text-[10px] tracking-wider uppercase text-slate-300">
              {gameMode === 'zombie'
                ? 'RMB Scope · L Flashlight · Q Shield · B Emote · V Mic · R Reload · G Frag · ESC Lobby'
                : 'RMB Scope · Q Shield · F Car · B Emote · V Mic · R Reload · G Frag · ESC Lobby'}
            </div>
          </div>
        )}

        {/* MOBILE TOUCH CONTROLS (Rendered only when actively playing on touch devices) */}
        {isTouchDevice && (
          <TouchControls
            gameMode={gameMode}
            flashlightOn={extraHud.flashlightOn}
            isAds={combatHud.isAds}
            grenades={combatHud.grenades}
            glooCharges={combatHud.glooCharges}
            nearVehicle={extraHud.nearVehicleKind !== null}
            isDriving={extraHud.isDriving}
            onMove={(x, y) => viewportRef.current?.setTouchMove(x, y)}
            onLook={(dx, dy) => viewportRef.current?.addTouchLook(dx, dy)}
            onFireChange={(down) => viewportRef.current?.setTouchFire(down)}
            onToggleScope={() => viewportRef.current?.toggleTouchScope()}
            onJump={() => viewportRef.current?.touchJump()}
            onReload={() => viewportRef.current?.touchReload()}
            onGrenade={() => viewportRef.current?.touchGrenade()}
            onGlooWall={() => viewportRef.current?.touchGlooWall()}
            onToggleVehicle={() => viewportRef.current?.touchVehicle()}
            onHorn={() => viewportRef.current?.touchHorn()}
            onEmote={() => viewportRef.current?.touchEmote()}
            onToggleFlashlight={() => viewportRef.current?.touchFlashlight()}
          />
        )}
      </div>
    </main>
  );
}
