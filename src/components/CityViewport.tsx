import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type * as THREE from 'three';
import type { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { AirdropManager } from '../city/airdropManager';
import { buildCity } from '../city/cityGenerator';
import { CombatSystem, type CombatHudSnapshot } from '../city/combatSystem';
import { GlooWallManager } from '../city/glooWallManager';
import { MultiplayerManager } from '../city/multiplayerManager';
import { NpcManager } from '../city/npcManager';
import { FirstPersonPlayerController, type PlayerHudSnapshot } from '../city/playerController';
import {
  applyEmoteAnimationToRig,
  RemotePlayersManager,
  type SoldierRig,
} from '../city/remotePlayersManager';
import { ProceduralSoundEngine } from '../city/soundEngine';
import { THEME_PALETTES } from '../city/themes';
import { TrafficManager } from '../city/trafficManager';
import type {
  AABB,
  CharacterAppearance,
  CityBuildResult,
  CityStats,
  CityTheme,
  KillFeedItem,
  LoadoutConfig,
  MultiplayerStatusSnapshot,
} from '../city/types';
import { loadThreeFromCdn, type ThreeBundle } from '../threeCdn';

export interface ExtraHudSnapshot {
  nearVehicleKind: 'car' | 'truck' | null;
  isDriving: boolean;
  drivingSpeed: number;
  airdropActive: boolean;
  nextAirdropSec: number;
}

export interface CityViewportHandle {
  lockPointer: () => void;
  unlockPointer: () => void;
  respawn: () => void;
  selectSlot: (slot: 0 | 1 | 2) => void;
  setTouchMove: (x: number, y: number) => void;
  addTouchLook: (dx: number, dy: number) => void;
  setTouchFire: (down: boolean) => void;
  toggleTouchScope: () => void;
  touchJump: () => void;
  touchReload: () => void;
  touchGrenade: () => void;
  touchGlooWall: () => void;
  touchVehicle: () => void;
  touchHorn: () => void;
  touchEmote: () => void;
  toggleMic: () => void;
  hostNewRoom: () => void;
  joinRoom: (roomId: string) => void;
  broadcastMapConfig: (seed: number, theme: CityTheme) => void;
}

interface CityViewportProps {
  seed: number;
  theme: CityTheme;
  loadout: LoadoutConfig;
  playerName: string;
  appearance: CharacterAppearance;
  sensitivity: number;
  isTouchDevice: boolean;
  cityLifeEnabled: boolean;
  lobbyOpen: boolean;
  onLockChange: (locked: boolean) => void;
  onStatsChange: (stats: CityStats) => void;
  onTelemetry: (snap: PlayerHudSnapshot, combat: CombatHudSnapshot, extra: ExtraHudSnapshot) => void;
  onMultiplayerStatus: (status: MultiplayerStatusSnapshot) => void;
  onKillFeed: (item: KillFeedItem) => void;
  onRemoteMapSync: (seed: number, theme: CityTheme) => void;
  onOpenLoadout: () => void;
  onReady: () => void;
  onError: (message: string) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const CityViewport = forwardRef<CityViewportHandle, CityViewportProps>(
  function CityViewport(
    {
      seed,
      theme,
      loadout,
      playerName,
      appearance,
      sensitivity,
      isTouchDevice,
      cityLifeEnabled,
      lobbyOpen,
      onLockChange,
      onStatsChange,
      onTelemetry,
      onMultiplayerStatus,
      onKillFeed,
      onRemoteMapSync,
      onOpenLoadout,
      onReady,
      onError,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);

    const callbacksRef = useRef({
      onLockChange,
      onStatsChange,
      onTelemetry,
      onMultiplayerStatus,
      onKillFeed,
      onRemoteMapSync,
      onOpenLoadout,
      onReady,
      onError,
    });
    callbacksRef.current = {
      onLockChange,
      onStatsChange,
      onTelemetry,
      onMultiplayerStatus,
      onKillFeed,
      onRemoteMapSync,
      onOpenLoadout,
      onReady,
      onError,
    };

    const runtimeRef = useRef<{
      bundle: ThreeBundle;
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: PointerLockControls;
      controller: FirstPersonPlayerController;
      sound: ProceduralSoundEngine;
      combat: CombatSystem;
      remotePlayers: RemotePlayersManager;
      localAvatar: SoldierRig;
      glooWalls: GlooWallManager;
      airdrops: AirdropManager;
      multiplayer: MultiplayerManager;
      hemiLight: THREE.HemisphereLight;
      sunLight: THREE.DirectionalLight;
      fillLight: THREE.DirectionalLight;
      rimLight: THREE.DirectionalLight;
      city: CityBuildResult | null;
      traffic: TrafficManager | null;
      npcs: NpcManager | null;
      drivenVehicleId: number | null;
      toggleVehicleFn: () => void;
      isSoftwareGl: boolean;
      lastSeed: number;
      pendingWorldSync: { traffic: number[]; npcs: number[] } | null;
    } | null>(null);

    const latestPropsRef = useRef({
      seed,
      theme,
      loadout,
      playerName,
      appearance,
      sensitivity,
      isTouchDevice,
      cityLifeEnabled,
      lobbyOpen,
    });
    latestPropsRef.current = {
      seed,
      theme,
      loadout,
      playerName,
      appearance,
      sensitivity,
      isTouchDevice,
      cityLifeEnabled,
      lobbyOpen,
    };

    const applyCityAndTheme = (nextSeed: number, nextTheme: CityTheme, shouldRespawn: boolean) => {
      const rt = runtimeRef.current;
      if (!rt) return;
      const { THREE } = rt.bundle;
      const palette = THEME_PALETTES[nextTheme];

      if (rt.drivenVehicleId !== null) {
        rt.drivenVehicleId = null;
        rt.sound.updateEngineAudio(false, 0);
      }

      if (rt.city) {
        rt.scene.remove(rt.city.root);
        rt.city.dispose();
        rt.city = null;
      }
      if (rt.traffic) {
        rt.scene.remove(rt.traffic.getGroup());
        rt.traffic.dispose();
        rt.traffic = null;
      }
      if (rt.npcs) {
        rt.scene.remove(rt.npcs.getGroup());
        rt.npcs.dispose();
        rt.npcs = null;
      }

      rt.glooWalls.clearAll();
      rt.airdrops.reset();

      const city = buildCity(THREE, nextSeed, nextTheme, rt.isSoftwareGl);
      const traffic = new TrafficManager(THREE, nextSeed, nextTheme, rt.isSoftwareGl);
      const npcs = new NpcManager(THREE, nextSeed, nextTheme, city.colliders, rt.isSoftwareGl);

      rt.city = city;
      rt.traffic = traffic;
      rt.npcs = npcs;

      const lifeEnabled = latestPropsRef.current.cityLifeEnabled;
      traffic.setEnabled(lifeEnabled);
      npcs.setEnabled(lifeEnabled);

      rt.scene.add(city.root);
      rt.scene.add(traffic.getGroup());
      rt.scene.add(npcs.getGroup());

      rt.controller.setWorldData(city.colliders, city.ramps, city.jumpPads);
      rt.combat.setCityLifeEnabled(lifeEnabled);
      rt.combat.setWorldContext(
        city.colliders,
        city.ramps,
        city.barrels,
        city.supplyStations,
        npcs,
        traffic.getColliders(),
        rt.remotePlayers,
        rt.glooWalls,
        rt.airdrops
      );

      if (shouldRespawn) {
        rt.controller.respawn();
        rt.combat.resetStats();
      }

      rt.scene.background = new THREE.Color(palette.skyColor);
      rt.scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
      rt.renderer.toneMappingExposure = palette.toneMappingExposure;

      rt.hemiLight.color.setHex(palette.hemiSkyColor);
      rt.hemiLight.groundColor.setHex(palette.hemiGroundColor);
      rt.hemiLight.intensity = palette.hemiIntensity;

      rt.sunLight.color.setHex(palette.sunColor);
      rt.sunLight.intensity = palette.sunIntensity;
      rt.sunLight.position.set(
        palette.sunPosition[0],
        palette.sunPosition[1],
        palette.sunPosition[2]
      );

      rt.fillLight.color.setHex(palette.fillColor);
      rt.fillLight.intensity = palette.fillIntensity;

      rt.rimLight.color.setHex(palette.rimColor);
      rt.rimLight.intensity = palette.rimIntensity;

      if (!rt.isSoftwareGl) {
        rt.renderer.shadowMap.needsUpdate = true;
        rt.renderer.compile(rt.scene, rt.camera);
      }

      callbacksRef.current.onStatsChange(city.stats);
    };

    useImperativeHandle(
      ref,
      () => ({
        lockPointer: () => {
          const rt = runtimeRef.current;
          if (!rt) return;
          rt.sound.unlock();
          rt.controller.restoreFirstPersonCamera();
          if (latestPropsRef.current.isTouchDevice) return;
          try {
            rt.controls.lock();
          } catch {
            // Ignore sandbox lock rejections
          }
        },
        unlockPointer: () => {
          try {
            if (document.pointerLockElement) {
              document.exitPointerLock();
            }
          } catch {
            // ignore
          }
        },
        respawn: () => {
          const rt = runtimeRef.current;
          if (!rt) return;
          if (rt.drivenVehicleId !== null && rt.city && rt.traffic) {
            rt.traffic.exitVehicle(rt.drivenVehicleId, rt.city.colliders);
            rt.multiplayer.sendVehicleClaim(rt.drivenVehicleId, false);
            rt.drivenVehicleId = null;
            rt.controller.setDrivingMode(false);
            rt.sound.updateEngineAudio(false, 0);
          }
          rt.controller.respawn();
          rt.combat.resetStats();
        },
        selectSlot: (slot) => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.combat.switchSlot(slot);
        },
        setTouchMove: (x, y) => {
          runtimeRef.current?.controller.setTouchMove(x, y);
        },
        addTouchLook: (dx, dy) => {
          runtimeRef.current?.controller.addTouchLook(dx, dy);
        },
        setTouchFire: (down) => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.combat.setMouseDown(down);
        },
        toggleTouchScope: () => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.combat.toggleAds();
        },
        touchJump: () => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.controller.triggerTouchJump();
        },
        touchReload: () => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.combat.startReload();
        },
        touchGrenade: () => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.combat.throwGrenade();
        },
        touchGlooWall: () => {
          const rt = runtimeRef.current;
          if (!rt) return;
          rt.sound.unlock();
          rt.combat.deployGlooWall(
            rt.controller.getStandingPosition(),
            rt.controller.getStandingYaw()
          );
        },
        touchVehicle: () => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.toggleVehicleFn();
        },
        touchHorn: () => {
          const rt = runtimeRef.current;
          if (!rt || rt.drivenVehicleId === null) return;
          rt.sound.unlock();
          rt.sound.playCarHorn();
        },
        touchEmote: () => {
          const rt = runtimeRef.current;
          if (!rt) return;
          rt.sound.unlock();
          rt.combat.triggerEmote(rt.drivenVehicleId !== null);
        },
        toggleMic: () => {
          runtimeRef.current?.sound.unlock();
          runtimeRef.current?.multiplayer.toggleMic().catch(() => {});
        },
        hostNewRoom: () => {
          runtimeRef.current?.multiplayer.startHosting();
        },
        joinRoom: (roomId) => {
          runtimeRef.current?.multiplayer.joinRoom(roomId);
        },
        broadcastMapConfig: (nextSeed, nextTheme) => {
          runtimeRef.current?.multiplayer.broadcastMapConfig(nextSeed, nextTheme);
        },
      }),
      []
    );

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      let disposed = false;
      let frameId = 0;
      let resizeObserver: ResizeObserver | null = null;
      let canvasEl: HTMLCanvasElement | null = null;

      const init = async () => {
        try {
          const bundle = await loadThreeFromCdn();
          if (disposed) return undefined;

          const { THREE, PointerLockControls } = bundle;
          const isSoftwareGl = detectSoftwareWebGL();

          const width = container.clientWidth || window.innerWidth;
          const height = container.clientHeight || window.innerHeight;

          const renderer = new THREE.WebGLRenderer({
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
          });
          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.05;
          renderer.setPixelRatio(
            isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, latestPropsRef.current.isTouchDevice ? 1.15 : 1.25)
          );
          renderer.setSize(width, height);
          renderer.shadowMap.enabled = !isSoftwareGl;
          renderer.shadowMap.type = THREE.PCFShadowMap;
          renderer.shadowMap.autoUpdate = false;

          canvasEl = renderer.domElement;
          canvasEl.style.display = 'block';
          canvasEl.style.width = '100%';
          canvasEl.style.height = '100%';
          container.appendChild(canvasEl);

          const onContextLost = (e: Event) => {
            e.preventDefault();
          };
          canvasEl.addEventListener('webglcontextlost', onContextLost);

          const scene = new THREE.Scene();

          const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 420);
          scene.add(camera);

          const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x5c5346, 1.15);
          hemiLight.position.set(0, 60, 0);
          scene.add(hemiLight);

          const sunLight = new THREE.DirectionalLight(0xfff3d6, 2.25);
          sunLight.position.set(75, 115, 55);
          sunLight.castShadow = !isSoftwareGl;
          sunLight.shadow.mapSize.width = 1024;
          sunLight.shadow.mapSize.height = 1024;
          sunLight.shadow.camera.near = 10;
          sunLight.shadow.camera.far = 320;
          const d = 115;
          sunLight.shadow.camera.left = -d;
          sunLight.shadow.camera.right = d;
          sunLight.shadow.camera.top = d;
          sunLight.shadow.camera.bottom = -d;
          sunLight.shadow.bias = -0.0005;
          sunLight.shadow.normalBias = 0.02;
          scene.add(sunLight);

          const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
          fillLight.position.set(-70, 50, -60);
          scene.add(fillLight);

          const rimLight = new THREE.DirectionalLight(0xffffff, 0.4);
          rimLight.position.set(0, 65, -95);
          scene.add(rimLight);

          const sound = new ProceduralSoundEngine();
          const controls = new PointerLockControls(camera, canvasEl);
          const onLock = () => {
            sound.unlock();
            controllerRef?.restoreFirstPersonCamera();
            callbacksRef.current.onLockChange(true);
          };
          const onUnlock = () => {
            combat.setMouseDown(false);
            combat.setAds(false);
            callbacksRef.current.onLockChange(false);
          };
          controls.addEventListener('lock', onLock);
          controls.addEventListener('unlock', onUnlock);

          const onPointerLockError = () => {
            callbacksRef.current.onLockChange(false);
          };
          document.addEventListener('pointerlockerror', onPointerLockError);

          const onCanvasClick = () => {
            sound.unlock();
            if (latestPropsRef.current.isTouchDevice || latestPropsRef.current.lobbyOpen) return;
            if (!controls.isLocked) {
              try {
                controls.lock();
              } catch {
                // Ignore sandbox pointer-lock errors
              }
            }
          };
          canvasEl.addEventListener('click', onCanvasClick);

          const remotePlayers = new RemotePlayersManager(THREE);
          scene.add(remotePlayers.getGroup());

          const glooWalls = new GlooWallManager(THREE);
          scene.add(glooWalls.getGroup());

          const airdrops = new AirdropManager(THREE);
          scene.add(airdrops.getGroup());

          const localAvatar = remotePlayers.createStandaloneSoldierRig(
            latestPropsRef.current.appearance.suitColor,
            latestPropsRef.current.appearance.visorColor,
            latestPropsRef.current.loadout.primary1
          );
          localAvatar.group.visible = false;
          scene.add(localAvatar.group);

          let controllerRef: FirstPersonPlayerController | null = null;
          let combatRef: CombatSystem | null = null;
          let lastNearStation = false;

          const combat = new CombatSystem(
            THREE,
            scene,
            camera,
            sound,
            (randomSpawn) => controllerRef?.respawn(randomSpawn),
            latestPropsRef.current.loadout
          );
          combatRef = combat;

          const multiplayer = new MultiplayerManager(
            latestPropsRef.current.seed,
            latestPropsRef.current.theme,
            {
              onStatusChange: (status) => {
                callbacksRef.current.onMultiplayerStatus(status);
              },
              onMapConfigSync: (syncedSeed, syncedTheme) => {
                callbacksRef.current.onRemoteMapSync(syncedSeed, syncedTheme);
              },
              onRemotePlayersSync: (players) => {
                remotePlayers.syncPlayers(players);
              },
              onWorldSync: (trafficStates, npcStates) => {
                if (runtimeRef.current) {
                  runtimeRef.current.pendingWorldSync = {
                    traffic: trafficStates,
                    npcs: npcStates,
                  };
                }
              },
              onRemoteShotFx: (_shooterId, start, end, weaponId) => {
                combat.spawnRemoteTracer(start, end, weaponId);
              },
              onRemoteGrenadeFx: (pos, vel) => {
                combat.spawnRemoteGrenade(pos, vel);
              },
              onRemoteRocketFx: (start, dir) => {
                combat.spawnRemoteRocket(start, dir);
              },
              onRemoteBarrelHit: (barrelId) => {
                combat.detonateBarrel(barrelId);
              },
              onRemoteNpcHit: (npcId, dmg) => {
                runtimeRef.current?.npcs?.damageNpc(npcId, dmg);
              },
              onRemoteGlooWall: (id, x, y, z, yaw) => {
                glooWalls.spawnShield(id, x, y, z, yaw);
                sound.playGlooDeploy();
              },
              onRemoteVehicleClaim: (vehicleId, peerId) => {
                runtimeRef.current?.traffic?.applyRemoteVehicleClaim(vehicleId, peerId);
              },
              onRemoteVehicleDrive: (vehicleId, x, z, yaw, speed) => {
                runtimeRef.current?.traffic?.applyRemoteVehicleDrive(vehicleId, x, z, yaw, speed);
              },
              onRemoteAirdropSpawn: (id, x, z) => {
                airdrops.spawnDrop(id, x, z, 62);
              },
              onRemoteAirdropClaim: (id, claimer) => {
                airdrops.claimDrop(id);
                if (claimer) {
                  sound.playAirdropChime();
                }
              },
              onLocalDamage: (amount, killerName, weaponName, isHeadshot) => {
                combat.applyIncomingDamage(amount, killerName, weaponName, isHeadshot);
              },
              onKillFeed: (item) => {
                callbacksRef.current.onKillFeed(item);
              },
            }
          );
          multiplayer.setLocalName(latestPropsRef.current.playerName);
          multiplayer.setLocalAppearance(
            latestPropsRef.current.appearance.suitColor,
            latestPropsRef.current.appearance.visorColor
          );

          combat.setNetworkHooks({
            getLocalName: () => multiplayer.getLocalName(),
            isAuthoritativeHost: () => multiplayer.isAuthoritativeHost(),
            onShotFx: (start, end, weaponId) => multiplayer.sendShotFx(start, end, weaponId),
            onGrenadeFx: (pos, vel) => multiplayer.sendGrenadeFx(pos, vel),
            onRocketFx: (start, dir) => multiplayer.sendRocketFx(start, dir),
            onGlooWall: (id, x, y, z, yaw) => multiplayer.sendGlooWall(id, x, y, z, yaw),
            onAirdropClaim: (id) => multiplayer.sendAirdropClaim(id),
            onBarrelHit: (barrelId) => multiplayer.sendBarrelHit(barrelId),
            onNpcHit: (npcId, dmg) => multiplayer.sendNpcHit(npcId, dmg),
            onPlayerHit: (targetId, dmg, weaponName, headshot) =>
              multiplayer.sendDamagePlayer(targetId, dmg, weaponName, headshot),
            onKillFeed: (killer, victim, weapon, headshot) =>
              multiplayer.pushKillFeed(killer, victim, weapon, headshot),
          });

          const toggleVehicleFn = () => {
            const rt = runtimeRef.current;
            if (!rt || !rt.traffic || !rt.city || combat.isEliminated()) return;
            if (rt.drivenVehicleId !== null) {
              const exitSpot = rt.traffic.exitVehicle(rt.drivenVehicleId, rt.city.colliders);
              rt.multiplayer.sendVehicleClaim(rt.drivenVehicleId, false);
              rt.drivenVehicleId = null;
              rt.controller.setDrivingMode(false);
              rt.sound.updateEngineAudio(false, 0);
              if (exitSpot) {
                rt.controller.setPositionAndYaw(exitSpot.x, 0.05, exitSpot.z, rt.controller.getStandingYaw());
              }
              return;
            }
            const pos = rt.controller.getStandingPosition();
            const near = rt.traffic.findNearestDrivableVehicle(pos.x, rt.controller.getFeetY(), pos.z);
            if (near && rt.traffic.enterVehicle(near.id, 'local')) {
              rt.drivenVehicleId = near.id;
              rt.controller.setDrivingMode(true);
              rt.combat.setAds(false);
              rt.combat.setMouseDown(false);
              rt.multiplayer.sendVehicleClaim(near.id, true);
              rt.sound.playCarHorn();
            }
          };

          const controller = new FirstPersonPlayerController(
            THREE,
            camera,
            controls,
            canvasEl,
            sound,
            {
              onFireDown: () => {
                if (runtimeRef.current?.drivenVehicleId === null) {
                  combatRef?.setMouseDown(true);
                }
              },
              onFireUp: () => combatRef?.setMouseDown(false),
              onAdsChange: (aiming) => {
                if (runtimeRef.current?.drivenVehicleId === null) {
                  combatRef?.setAds(aiming);
                }
              },
              onReload: () => combatRef?.startReload(),
              onThrowGrenade: () => combatRef?.throwGrenade(),
              onSwitchSlot: (slot) => combatRef?.switchSlot(slot),
              onCycleSlot: (dir) => combatRef?.cycleSlot(dir),
              onInteract: () => {
                if (lastNearStation) {
                  try {
                    if (document.pointerLockElement) document.exitPointerLock();
                  } catch {
                    // ignore
                  }
                  callbacksRef.current.onOpenLoadout();
                }
              },
              onDeployGlooWall: () => {
                const rt = runtimeRef.current;
                if (!rt || rt.drivenVehicleId !== null) return;
                combatRef?.deployGlooWall(
                  rt.controller.getStandingPosition(),
                  rt.controller.getStandingYaw()
                );
              },
              onToggleVehicle: () => toggleVehicleFn(),
              onHonkHorn: () => {
                if (runtimeRef.current?.drivenVehicleId !== null) {
                  sound.playCarHorn();
                }
              },
              onTriggerEmote: () => {
                combatRef?.triggerEmote(runtimeRef.current?.drivenVehicleId !== null);
              },
              onToggleMic: () => {
                multiplayer.toggleMic().catch(() => {});
              },
            },
            latestPropsRef.current.isTouchDevice
          );
          controller.setSensitivity(latestPropsRef.current.sensitivity);
          controller.setGlooWalls(glooWalls);
          controllerRef = controller;

          runtimeRef.current = {
            bundle,
            renderer,
            scene,
            camera,
            controls,
            controller,
            sound,
            combat,
            remotePlayers,
            localAvatar,
            glooWalls,
            airdrops,
            multiplayer,
            hemiLight,
            sunLight,
            fillLight,
            rimLight,
            city: null,
            traffic: null,
            npcs: null,
            drivenVehicleId: null,
            toggleVehicleFn,
            isSoftwareGl,
            lastSeed: latestPropsRef.current.seed,
            pendingWorldSync: null,
          };

          applyCityAndTheme(
            latestPropsRef.current.seed,
            latestPropsRef.current.theme,
            true
          );

          const handleResize = () => {
            const w = container.clientWidth || window.innerWidth;
            const h = container.clientHeight || window.innerHeight;
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
            renderer.setPixelRatio(
              isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, latestPropsRef.current.isTouchDevice ? 1.15 : 1.25)
            );
          };
          resizeObserver = new ResizeObserver(handleResize);
          resizeObserver.observe(container);
          window.addEventListener('resize', handleResize);

          callbacksRef.current.onReady();

          const clock = new THREE.Clock();
          let telemetryTimer = 0;
          let lastHudSig = '';
          let prevSprint = false;
          let prevVerticalVel = 0;
          let lobbyOrbitYaw = 0.65;
          let prevExternalCam = false;
          let prevDriving = false;
          let driveCamYawOffset = 0;
          let driveCamPitch = 0.24;
          let driveCamIdleTimer = 0;
          let currentDriveSpeed = 0;
          const chaseCamTarget = new THREE.Vector3();
          const chaseLookTarget = new THREE.Vector3();

          const afterDraw = (cb: () => void) => {
            const gl = renderer.getContext() as WebGL2RenderingContext;
            if (typeof gl.fenceSync === 'function') {
              const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
              gl.flush();
              const poll = () => {
                if (disposed) {
                  if (sync) gl.deleteSync(sync);
                  return;
                }
                const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
                if (state === gl.UNSIGNALED) {
                  frameId = window.setTimeout(poll, 5);
                } else {
                  if (sync) gl.deleteSync(sync);
                  frameId = window.setTimeout(cb, 80);
                }
              };
              frameId = window.setTimeout(poll, 5);
            } else {
              frameId = window.setTimeout(cb, 80);
            }
          };

          const clipChaseCamera = (
            originX: number,
            originY: number,
            originZ: number,
            target: THREE.Vector3,
            colliders: AABB[]
          ) => {
            const dx = target.x - originX;
            const dy = target.y - originY;
            const dz = target.z - originZ;
            const dist = Math.hypot(dx, dy, dz);
            if (dist < 0.5) return;
            const dirX = dx / dist;
            const dirY = dy / dist;
            const dirZ = dz / dist;
            const invX = Math.abs(dirX) > 1e-6 ? 1 / dirX : 1e8;
            const invY = Math.abs(dirY) > 1e-6 ? 1 / dirY : 1e8;
            const invZ = Math.abs(dirZ) > 1e-6 ? 1 / dirZ : 1e8;
            let hitDist = dist;
            for (let i = 0; i < colliders.length; i++) {
              const b = colliders[i];
              if (b.maxY < 0.5) continue;
              const tx1 = (b.minX - originX) * invX;
              const tx2 = (b.maxX - originX) * invX;
              let tmin = Math.min(tx1, tx2);
              let tmax = Math.max(tx1, tx2);
              const ty1 = (b.minY - originY) * invY;
              const ty2 = (b.maxY - originY) * invY;
              tmin = Math.max(tmin, Math.min(ty1, ty2));
              tmax = Math.min(tmax, Math.max(ty1, ty2));
              const tz1 = (b.minZ - originZ) * invZ;
              const tz2 = (b.maxZ - originZ) * invZ;
              tmin = Math.max(tmin, Math.min(tz1, tz2));
              tmax = Math.min(tmax, Math.max(tz1, tz2));
              if (tmax >= Math.max(0.2, tmin) && tmin >= 0.2 && tmin < hitDist) {
                hitDist = Math.max(1.8, tmin - 0.35);
              }
            }
            if (hitDist < dist) {
              target.set(originX + dirX * hitDist, originY + dirY * hitDist, originZ + dirZ * hitDist);
            }
          };

          const tick = () => {
            if (disposed) return;
            const rt = runtimeRef.current;
            if (!rt) return;

            const delta = Math.min(clock.getDelta(), 0.05);
            const elapsed = clock.getElapsedTime();

            const cityLife = latestPropsRef.current.cityLifeEnabled;
            const isLobby = latestPropsRef.current.lobbyOpen;
            const isDriving = rt.drivenVehicleId !== null;
            const emoteTime = combat.getEmoteTimer();
            const isEmoting = emoteTime > 0 && !isDriving && !combat.isEliminated();
            const externalCam = isLobby || isDriving || isEmoting;

            if (isDriving && !prevDriving) {
              driveCamYawOffset = 0;
              driveCamPitch = 0.22;
              driveCamIdleTimer = 0;
              const vState = rt.traffic?.getVehicleState(rt.drivenVehicleId!);
              if (vState) {
                const backX = -Math.sin(vState.yaw);
                const backZ = -Math.cos(vState.yaw);
                const dist = vState.kind === 'truck' ? 8.8 : 7.4;
                camera.position.set(vState.x + backX * dist, 3.2, vState.z + backZ * dist);
              }
            }
            prevDriving = isDriving;

            if (prevExternalCam && !externalCam) {
              controller.restoreFirstPersonCamera();
            }
            prevExternalCam = externalCam;

            const dynamicColliders = cityLife && rt.traffic ? rt.traffic.getColliders() : [];
            const desiredFov = externalCam
              ? isDriving
                ? 74 + Math.min(16, currentDriveSpeed * 0.48)
                : 75
              : combat.getDesiredFov(prevSprint, prevVerticalVel);

            const snap = controller.update(
              delta,
              isDriving ? [] : dynamicColliders,
              desiredFov,
              combat.isEliminated(),
              externalCam
            );
            prevSprint = snap.isSprinting;
            prevVerticalVel = snap.verticalVel;

            rt.city?.update(elapsed, delta);
            rt.glooWalls.update(delta);
            rt.airdrops.update(delta, multiplayer.isAuthoritativeHost(), (dropId, dx, dz) => {
              multiplayer.sendAirdropSpawn(dropId, dx, dz);
            });

            // Handle local driving physics & orbitable collision-safe chase camera
            let drivingSpeed = 0;
            if (isDriving && rt.traffic && rt.city && rt.drivenVehicleId !== null) {
              const canDriveAct = !isLobby && (controls.isLocked || latestPropsRef.current.isTouchDevice) && !combat.isEliminated();
              const { throttle, steer, handbrake } = controller.getDriveInput(canDriveAct);
              const driven = rt.traffic.driveLocalVehicle(
                rt.drivenVehicleId,
                delta,
                throttle,
                steer,
                handbrake,
                rt.city.colliders,
                sound
              );
              if (driven) {
                drivingSpeed = Math.abs(driven.speed);
                currentDriveSpeed = drivingSpeed;
                controller.setStandingPositionOnly(driven.x, 0.05, driven.z, driven.yaw);
                multiplayer.sendVehicleDrive(
                  delta,
                  rt.drivenVehicleId,
                  driven.x,
                  driven.z,
                  driven.yaw,
                  driven.speed
                );

                // Orbit camera smoothly with mouse/touch look and auto-recenter when moving
                const { dx, dy } = controller.consumeDriveLookDelta();
                if (Math.abs(dx) > 0.0002 || Math.abs(dy) > 0.0002) {
                  driveCamYawOffset -= dx;
                  driveCamPitch = Math.max(0.06, Math.min(0.68, driveCamPitch + dy));
                  driveCamIdleTimer = 1.4;
                } else if (driveCamIdleTimer > 0) {
                  driveCamIdleTimer -= delta;
                } else if (drivingSpeed > 2.0) {
                  driveCamYawOffset = THREE.MathUtils.damp(driveCamYawOffset, 0, 2.4, delta);
                  driveCamPitch = THREE.MathUtils.damp(driveCamPitch, 0.22, 2.0, delta);
                }

                const vInfo = rt.traffic.getVehicleState(rt.drivenVehicleId);
                const camDist = vInfo?.kind === 'truck' ? 9.0 : 7.5;
                const camYaw = driven.yaw + driveCamYawOffset;
                const horizDist = Math.cos(driveCamPitch) * camDist;
                const vertOffset = 1.65 + Math.sin(driveCamPitch) * camDist;

                chaseCamTarget.set(
                  driven.x - Math.sin(camYaw) * horizDist,
                  vertOffset,
                  driven.z - Math.cos(camYaw) * horizDist
                );
                clipChaseCamera(driven.x, 1.85, driven.z, chaseCamTarget, rt.city.colliders);
                camera.position.lerp(chaseCamTarget, 1 - Math.exp(-12 * delta));

                chaseLookTarget.set(
                  driven.x + Math.sin(driven.yaw) * 3.8,
                  1.35,
                  driven.z + Math.cos(driven.yaw) * 3.8
                );
                camera.lookAt(chaseLookTarget);
              }
            } else {
              currentDriveSpeed = 0;
              sound.updateEngineAudio(false, 0);
            }

            // Update traffic & NPCs
            if (rt.traffic) {
              rt.traffic.update(
                delta,
                controller.getStandingPosition(),
                controller.getFeetY(),
                sound,
                multiplayer.isAuthoritativeHost()
              );
              if (!multiplayer.isAuthoritativeHost() && rt.pendingWorldSync && cityLife) {
                rt.traffic.applyRemoteStates(rt.pendingWorldSync.traffic, delta);
              }
            }
            if (cityLife && rt.npcs) {
              if (multiplayer.isAuthoritativeHost()) {
                rt.npcs.update(delta);
              } else if (rt.pendingWorldSync) {
                rt.npcs.applyRemoteStates(rt.pendingWorldSync.npcs, delta);
              }
            }

            rt.remotePlayers.update(delta);

            const standingPos = controller.getStandingPosition();
            const standingYaw = controller.getStandingYaw();
            const feetY = controller.getFeetY();

            // Local 3rd-person character & camera for Lobby Orbit OR Quick Emote ('B')
            if ((isLobby || isEmoting) && !isDriving && !combat.isEliminated()) {
              rt.localAvatar.group.visible = true;
              rt.localAvatar.group.position.set(standingPos.x, feetY, standingPos.z);
              rt.localAvatar.group.rotation.y = standingYaw + Math.PI;
              const activeWep = combat.getActiveWeaponId();
              if (rt.localAvatar.weaponId !== activeWep) {
                rt.remotePlayers.equipRigWeapon(rt.localAvatar, activeWep);
              }

              if (isEmoting) {
                applyEmoteAnimationToRig(rt.localAvatar, emoteTime);
                const backX = Math.sin(standingYaw);
                const backZ = Math.cos(standingYaw);
                chaseCamTarget.set(
                  standingPos.x + backX * 3.4,
                  feetY + 2.0,
                  standingPos.z + backZ * 3.4
                );
                camera.position.lerp(chaseCamTarget, 1 - Math.exp(-10 * delta));
                chaseLookTarget.set(standingPos.x, feetY + 1.1, standingPos.z);
                camera.lookAt(chaseLookTarget);
              } else {
                rt.localAvatar.bodyRoot.position.y = 0;
                rt.localAvatar.bodyRoot.rotation.x = 0;
                rt.localAvatar.leftArmPivot.rotation.set(0, 0, 0);
                rt.localAvatar.rightArmPivot.rotation.set(0, 0, 0);
                rt.localAvatar.leftLeg.rotation.x = 0;
                rt.localAvatar.rightLeg.rotation.x = 0;
                lobbyOrbitYaw += delta * 0.28;
                camera.position.set(
                  standingPos.x + Math.sin(lobbyOrbitYaw) * 3.9,
                  feetY + 2.05,
                  standingPos.z + Math.cos(lobbyOrbitYaw) * 3.9
                );
                chaseLookTarget.set(standingPos.x, feetY + 1.15, standingPos.z);
                camera.lookAt(chaseLookTarget);
              }
            } else {
              rt.localAvatar.group.visible = false;
            }

            const canAct = !isLobby && (controls.isLocked || latestPropsRef.current.isTouchDevice);
            const combatSnap = combat.update(
              delta,
              canAct,
              snap.speed,
              snap.isGrounded,
              snap.isSprinting,
              standingPos,
              externalCam
            );
            lastNearStation = combatSnap.nearSupplyStation;

            multiplayer.update(
              delta,
              {
                x: standingPos.x,
                y: feetY,
                z: standingPos.z,
                yaw: standingYaw,
                pitch: snap.pitch,
                weaponId: combatSnap.activeWeaponId,
                isAds: combatSnap.isAds,
                hp: combatSnap.health,
                speed: isDriving ? 0 : snap.speed,
                emoteTime,
                inVehicle: isDriving,
              },
              multiplayer.isAuthoritativeHost()
                ? () => ({
                    traffic: cityLife && rt.traffic ? rt.traffic.exportStates() : [],
                    npcs: cityLife && rt.npcs ? rt.npcs.exportStates() : [],
                  })
                : undefined
            );

            telemetryTimer += delta;
            if (telemetryTimer >= 0.08) {
              telemetryTimer = 0;
              const nearVeh =
                !isDriving && rt.traffic
                  ? rt.traffic.findNearestDrivableVehicle(standingPos.x, feetY, standingPos.z)
                  : null;
              const dropInfo = rt.airdrops.getActiveDropInfo();
              const nextDropSec = rt.airdrops.getSecondsUntilNextDrop();
              const activeSlotObj = combatSnap.slots[combatSnap.activeSlot];
              const roundedSpd = Math.round(drivingSpeed);
              const sig = `${combatSnap.health}|${combatSnap.respawnSeconds}|${combatSnap.kills}|${combatSnap.activeSlot}|${combatSnap.activeWeaponId}|${activeSlotObj.magAmmo}|${activeSlotObj.reserveAmmo}|${combatSnap.grenades}|${combatSnap.glooCharges}|${combatSnap.isReloading}|${combatSnap.isAds}|${combatSnap.isSniperScoped}|${combatSnap.hitmarker}|${combatSnap.nearSupplyStation}|${combatSnap.pickupNotice ?? ''}|${combatSnap.emoteActive}|${nearVeh?.kind ?? ''}|${isDriving}|${roundedSpd}|${dropInfo !== null}|${nextDropSec}`;
              if (sig !== lastHudSig) {
                lastHudSig = sig;
                callbacksRef.current.onTelemetry(snap, combatSnap, {
                  nearVehicleKind: nearVeh ? nearVeh.kind : null,
                  isDriving,
                  drivingSpeed: roundedSpd,
                  airdropActive: dropInfo !== null,
                  nextAirdropSec: nextDropSec,
                });
              }
            }

            const shake = combat.getScreenShakeOffset();
            camera.position.x += shake.x;
            camera.position.y += shake.y;
            renderer.render(scene, camera);
            camera.position.x -= shake.x;
            camera.position.y -= shake.y;

            if (isSoftwareGl) {
              afterDraw(tick);
            } else {
              frameId = requestAnimationFrame(tick);
            }
          };

          if (isSoftwareGl) {
            renderer.render(scene, camera);
            afterDraw(tick);
          } else {
            frameId = requestAnimationFrame(tick);
          }

          const cleanupListeners = () => {
            window.removeEventListener('resize', handleResize);
            controls.removeEventListener('lock', onLock);
            controls.removeEventListener('unlock', onUnlock);
            document.removeEventListener('pointerlockerror', onPointerLockError);
            canvasEl?.removeEventListener('click', onCanvasClick);
            canvasEl?.removeEventListener('webglcontextlost', onContextLost);
            controls.dispose();
            controller.dispose();
            combat.dispose();
            localAvatar.disposeMaterials();
            remotePlayers.dispose();
            glooWalls.dispose();
            airdrops.dispose();
            multiplayer.dispose();
            sound.dispose();
          };

          if (disposed) {
            cleanupListeners();
            return undefined;
          }

          return cleanupListeners;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to initialize Three.js CDN engine.';
          callbacksRef.current.onError(msg);
          return undefined;
        }
      };

      let innerCleanup: (() => void) | undefined;
      init().then((fn) => {
        if (disposed) {
          fn?.();
        } else {
          innerCleanup = fn;
        }
      });

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver?.disconnect();
        innerCleanup?.();

        const rt = runtimeRef.current;
        if (rt) {
          if (rt.city) {
            rt.scene.remove(rt.city.root);
            rt.city.dispose();
          }
          if (rt.traffic) {
            rt.scene.remove(rt.traffic.getGroup());
            rt.traffic.dispose();
          }
          if (rt.npcs) {
            rt.scene.remove(rt.npcs.getGroup());
            rt.npcs.dispose();
          }
          rt.scene.remove(rt.remotePlayers.getGroup());
          rt.scene.remove(rt.glooWalls.getGroup());
          rt.scene.remove(rt.airdrops.getGroup());
          rt.scene.remove(rt.localAvatar.group);
          rt.renderer.dispose();
          if (canvasEl && canvasEl.parentElement === container) {
            container.removeChild(canvasEl);
          }
          runtimeRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      const rt = runtimeRef.current;
      if (!rt) return;
      const seedChanged = rt.lastSeed !== seed;
      rt.lastSeed = seed;
      applyCityAndTheme(seed, theme, seedChanged);
    }, [seed, theme]);

    useEffect(() => {
      runtimeRef.current?.combat.setLoadout(loadout);
    }, [loadout]);

    useEffect(() => {
      runtimeRef.current?.multiplayer.setLocalName(playerName);
    }, [playerName]);

    useEffect(() => {
      const rt = runtimeRef.current;
      if (!rt) return;
      rt.localAvatar.armorMat.color.set(appearance.suitColor);
      rt.localAvatar.visorMat.color.set(appearance.visorColor);
      rt.localAvatar.visorMat.emissive.set(appearance.visorColor);
      rt.multiplayer.setLocalAppearance(appearance.suitColor, appearance.visorColor);
    }, [appearance]);

    useEffect(() => {
      runtimeRef.current?.controller.setSensitivity(sensitivity);
    }, [sensitivity]);

    useEffect(() => {
      runtimeRef.current?.controller.setTouchMode(isTouchDevice);
    }, [isTouchDevice]);

    useEffect(() => {
      const rt = runtimeRef.current;
      if (!rt) return;
      rt.traffic?.setEnabled(cityLifeEnabled);
      rt.npcs?.setEnabled(cityLifeEnabled);
      rt.combat.setCityLifeEnabled(cityLifeEnabled);
    }, [cityLifeEnabled]);

    return <div ref={mountRef} className="w-full h-full relative" />;
  }
);
