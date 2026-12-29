import type * as THREE from 'three';
import type { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import type { GlooWallManager } from './glooWallManager';
import type { ProceduralSoundEngine } from './soundEngine';
import type { AABB, JumpPadData, RampCollider } from './types';

export interface PlayerHudSnapshot {
  speed: number;
  altitude: number;
  isGrounded: boolean;
  isSprinting: boolean;
  onJumpPad: boolean;
  yaw: number;
  pitch: number;
  verticalVel: number;
}

export interface PlayerCombatCallbacks {
  onFireDown: () => void;
  onFireUp: () => void;
  onAdsChange: (aiming: boolean) => void;
  onReload: () => void;
  onThrowGrenade: () => void;
  onSwitchSlot: (slot: 0 | 1 | 2) => void;
  onCycleSlot: (delta: number) => void;
  onInteract: () => void;
  onDeployGlooWall: () => void;
  onToggleVehicle: () => void;
  onHonkHorn: () => void;
  onTriggerEmote: () => void;
  onToggleMic: () => void;
  onToggleFlashlight?: () => void;
}

const PLAYER_RADIUS = 0.45;
const PLAYER_HEIGHT = 1.8;
const EYE_HEIGHT = 1.65;
const STEP_UP_TOLERANCE = 0.55;
const GRAVITY = 30.0;
const JUMP_VELOCITY = 12.8;
const WALK_SPEED = 11.0;
const SPRINT_SPEED = 18.5;
const WORLD_LIMIT = 99.1;

function getRampSurfaceY(ramp: RampCollider, x: number, z: number): number {
  let t = 0;
  if (ramp.axis === 'z') {
    const span = ramp.maxZ - ramp.minZ;
    const raw = (z - ramp.minZ) / span;
    t = ramp.dir === 1 ? raw : 1 - raw;
  } else {
    const span = ramp.maxX - ramp.minX;
    const raw = (x - ramp.minX) / span;
    t = ramp.dir === 1 ? raw : 1 - raw;
  }
  const clamped = Math.max(0, Math.min(1, t));
  return ramp.baseY + clamped * (ramp.topY - ramp.baseY);
}

function overlapsXZ(
  px: number,
  pz: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): boolean {
  return (
    px + r > minX &&
    px - r < maxX &&
    pz + r > minZ &&
    pz - r < maxZ
  );
}

export class FirstPersonPlayerController {
  private THREE: typeof import('three');
  private camera: THREE.PerspectiveCamera;
  private controls: PointerLockControls;
  private sound: ProceduralSoundEngine;
  private combatCallbacks: PlayerCombatCallbacks | null = null;

  private colliders: AABB[] = [];
  private ramps: RampCollider[] = [];
  private jumpPads: JumpPadData[] = [];
  private glooWalls: GlooWallManager | null = null;

  private keys = new Set<string>();
  private velocity: THREE.Vector3;
  private forwardDir: THREE.Vector3;
  private rightDir: THREE.Vector3;
  private moveWish: THREE.Vector3;

  // Authoritative standing player position (separate from third-person lobby/emote/car camera)
  private playerPos: THREE.Vector3;
  private playerYaw = 0;
  private playerPitch = 0;

  private isGrounded = true;
  private jumpBufferTimer = 0;
  private padCooldown = 0;
  private currentFov = 75;
  private sensitivity = 1.0;
  private touchSensitivity = 1.25;
  private adsSensitivity = 0.55;
  private adsActive = false;
  private dragLooking = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private euler: THREE.Euler;
  private domEl: HTMLElement | null = null;

  private isTouchMode = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private drivingMode = false;
  private driveLookDx = 0;
  private driveLookDy = 0;

  constructor(
    THREE_MOD: typeof import('three'),
    camera: THREE.PerspectiveCamera,
    controls: PointerLockControls,
    domElement: HTMLElement,
    sound: ProceduralSoundEngine,
    combatCallbacks?: PlayerCombatCallbacks,
    isTouchMode = false
  ) {
    this.THREE = THREE_MOD;
    this.camera = camera;
    this.controls = controls;
    this.sound = sound;
    this.combatCallbacks = combatCallbacks ?? null;
    this.isTouchMode = isTouchMode;
    this.velocity = new THREE_MOD.Vector3();
    this.forwardDir = new THREE_MOD.Vector3();
    this.rightDir = new THREE_MOD.Vector3();
    this.moveWish = new THREE_MOD.Vector3();
    this.playerPos = new THREE_MOD.Vector3(0, EYE_HEIGHT + 0.05, 4.5);
    this.euler = new THREE_MOD.Euler(0, 0, 0, 'YXZ');

    this.bindEvents(domElement);
    this.respawn();
  }

  public setSensitivity(sens: number) {
    this.sensitivity = Math.max(0.3, Math.min(3.0, sens));
    this.syncPointerSpeed();
  }

  public setTouchSensitivity(sens: number) {
    this.touchSensitivity = Math.max(0.3, Math.min(3.0, sens));
  }

  public setAdsSensitivity(sens: number) {
    this.adsSensitivity = Math.max(0.2, Math.min(1.5, sens));
    this.syncPointerSpeed();
  }

  public setAdsActive(active: boolean) {
    if (this.adsActive === active) return;
    this.adsActive = active;
    this.syncPointerSpeed();
  }

  private syncPointerSpeed() {
    const ctrl = this.controls as PointerLockControls & { pointerSpeed?: number };
    ctrl.pointerSpeed = this.sensitivity * (this.adsActive ? this.adsSensitivity : 1.0);
  }

  public setGlooWalls(glooWalls: GlooWallManager | null) {
    this.glooWalls = glooWalls;
  }

  public setTouchMode(enabled: boolean) {
    this.isTouchMode = enabled;
  }

  public setTouchMove(x: number, y: number) {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  public setDrivingMode(active: boolean) {
    this.drivingMode = active;
    this.driveLookDx = 0;
    this.driveLookDy = 0;
  }

  public consumeDriveLookDelta(): { dx: number; dy: number } {
    const dx = this.driveLookDx;
    const dy = this.driveLookDy;
    this.driveLookDx = 0;
    this.driveLookDy = 0;
    return { dx, dy };
  }

  public addTouchLook(dx: number, dy: number) {
    const clampedDx = Math.max(-90, Math.min(90, dx));
    const clampedDy = Math.max(-90, Math.min(90, dy));
    const effectiveSens = this.touchSensitivity * (this.adsActive ? this.adsSensitivity : 1.0);
    if (this.drivingMode) {
      this.driveLookDx += clampedDx * 0.0046 * effectiveSens;
      this.driveLookDy += clampedDy * 0.004 * effectiveSens;
      return;
    }
    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.euler.y -= clampedDx * 0.0046 * effectiveSens;
    this.euler.x -= clampedDy * 0.004 * effectiveSens;
    this.euler.x = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, this.euler.x));
    this.playerYaw = this.euler.y;
    this.playerPitch = this.euler.x;
    this.camera.quaternion.setFromEuler(this.euler);
  }

  public triggerTouchJump() {
    this.jumpBufferTimer = 0.16;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      return;
    }
    this.keys.add(e.code);
    const activePlay = this.controls.isLocked || this.isTouchMode;

    if (e.code === 'Space') {
      this.jumpBufferTimer = 0.14;
      if (this.controls.isLocked) e.preventDefault();
    } else if (e.code === 'Digit1' && !e.repeat) {
      this.combatCallbacks?.onSwitchSlot(0);
    } else if (e.code === 'Digit2' && !e.repeat) {
      this.combatCallbacks?.onSwitchSlot(1);
    } else if (e.code === 'Digit3' && !e.repeat) {
      this.combatCallbacks?.onSwitchSlot(2);
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.combatCallbacks?.onInteract();
    } else if (e.code === 'KeyQ' && !e.repeat && activePlay) {
      this.combatCallbacks?.onDeployGlooWall();
    } else if (e.code === 'KeyF' && !e.repeat && activePlay) {
      this.combatCallbacks?.onToggleVehicle();
    } else if (e.code === 'KeyH' && !e.repeat && activePlay) {
      this.combatCallbacks?.onHonkHorn();
    } else if (e.code === 'KeyB' && !e.repeat && activePlay) {
      this.combatCallbacks?.onTriggerEmote();
    } else if (e.code === 'KeyV' && !e.repeat) {
      this.combatCallbacks?.onToggleMic();
    } else if (e.code === 'KeyL' && !e.repeat && activePlay) {
      this.combatCallbacks?.onToggleFlashlight?.();
    } else if (e.code === 'KeyR' && !e.repeat && activePlay) {
      this.combatCallbacks?.onReload();
    } else if (e.code === 'KeyG' && !e.repeat && activePlay) {
      this.combatCallbacks?.onThrowGrenade();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.dragLooking = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.combatCallbacks?.onFireUp();
    this.combatCallbacks?.onAdsChange(false);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (!this.controls.isLocked) return;
    if (e.button === 0) {
      this.sound.unlock();
      this.combatCallbacks?.onFireDown();
    } else if (e.button === 2) {
      this.combatCallbacks?.onAdsChange(true);
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.combatCallbacks?.onFireUp();
    } else if (e.button === 2) {
      this.combatCallbacks?.onAdsChange(false);
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.controls.isLocked) return;
    if (Math.abs(e.deltaY) > 4) {
      this.combatCallbacks?.onCycleSlot(e.deltaY > 0 ? 1 : -1);
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.isTouchMode || e.pointerType === 'touch') return;
    if (!this.controls.isLocked && e.button === 0) {
      this.dragLooking = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.isTouchMode || e.pointerType === 'touch') return;
    if (this.controls.isLocked || !this.dragLooking) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.euler.y -= dx * 0.0025 * this.sensitivity;
    this.euler.x -= dy * 0.0025 * this.sensitivity;
    this.euler.x = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, this.euler.x));
    this.camera.quaternion.setFromEuler(this.euler);
  };

  private onPointerUp = () => {
    this.dragLooking = false;
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.drivingMode || !this.controls.isLocked) return;
    this.driveLookDx += e.movementX * 0.0022 * this.sensitivity;
    this.driveLookDy += e.movementY * 0.0022 * this.sensitivity;
  };

  private bindEvents(domElement: HTMLElement) {
    this.domEl = domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    domElement.addEventListener('contextmenu', this.onContextMenu);
    domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  public setWorldData(
    colliders: AABB[],
    ramps: RampCollider[],
    jumpPads: JumpPadData[]
  ) {
    this.colliders = colliders;
    this.ramps = ramps;
    this.jumpPads = jumpPads;
  }

  public getFeetY(): number {
    return this.playerPos.y - EYE_HEIGHT;
  }

  public getStandingPosition(): THREE.Vector3 {
    return this.playerPos;
  }

  public getStandingYaw(): number {
    return this.playerYaw;
  }

  public setPositionAndYaw(x: number, feetY: number, z: number, yaw: number) {
    this.playerPos.set(x, feetY + EYE_HEIGHT, z);
    this.playerYaw = yaw;
    this.playerPitch = 0;
    this.velocity.set(0, 0, 0);
    this.isGrounded = true;
    this.restoreFirstPersonCamera();
  }

  public setStandingPositionOnly(x: number, feetY: number, z: number, yaw: number) {
    this.playerPos.set(x, feetY + EYE_HEIGHT, z);
    this.playerYaw = yaw;
    this.velocity.set(0, 0, 0);
    this.isGrounded = true;
  }

  public restoreFirstPersonCamera() {
    this.camera.position.copy(this.playerPos);
    this.euler.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  public getDriveInput(canAct: boolean): { throttle: number; steer: number; handbrake: boolean } {
    if (!canAct) return { throttle: 0, steer: 0, handbrake: false };
    let throttle = 0;
    let steer = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;

    if (Math.abs(this.touchMoveX) > 0.08 || Math.abs(this.touchMoveY) > 0.08) {
      throttle += this.touchMoveY;
      steer += this.touchMoveX;
    }
    const handbrake = this.keys.has('Space');
    return {
      throttle: Math.max(-1, Math.min(1, throttle)),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
    };
  }

  public respawn(randomSpawn = false) {
    if (randomSpawn) {
      const spawns: Array<[number, number]> = [
        [0, 4.5],
        [-46, 0],
        [46, 0],
        [0, -46],
        [0, 46],
        [23, -10],
      ];
      const curX = this.playerPos.x;
      const curZ = this.playerPos.z;
      const candidates = spawns.filter(([sx, sz]) => Math.hypot(sx - curX, sz - curZ) > 12);
      const pick =
        candidates[Math.floor(Math.random() * candidates.length)] ?? spawns[0];
      this.playerPos.set(pick[0], EYE_HEIGHT + 0.05, pick[1]);
    } else {
      this.playerPos.set(0, EYE_HEIGHT + 0.05, 4.5);
    }
    this.velocity.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.restoreFirstPersonCamera();
    this.isGrounded = true;
  }

  public update(
    delta: number,
    dynamicColliders: AABB[] = [],
    desiredFovOverride?: number,
    isEliminated = false,
    externalCameraMode = false
  ): PlayerHudSnapshot {
    const dt = Math.min(delta, 0.05);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    this.padCooldown = Math.max(0, this.padCooldown - dt);

    if (externalCameraMode) {
      const targetFov = desiredFovOverride ?? 75;
      this.currentFov = this.THREE.MathUtils.damp(this.currentFov, targetFov, 12, dt);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.06) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      return {
        speed: 0,
        altitude: Math.max(0, this.getFeetY()),
        isGrounded: true,
        isSprinting: false,
        onJumpPad: false,
        yaw: this.playerYaw,
        pitch: this.playerPitch,
        verticalVel: 0,
      };
    }

    const activeMovement =
      !isEliminated && (this.controls.isLocked || this.dragLooking || this.isTouchMode);

    this.camera.getWorldDirection(this.forwardDir);
    this.forwardDir.y = 0;
    if (this.forwardDir.lengthSq() > 1e-6) {
      this.forwardDir.normalize();
    } else {
      this.forwardDir.set(0, 0, -1);
    }
    this.rightDir.crossVectors(this.forwardDir, this.camera.up).normalize();

    let inputForward = 0;
    let inputRight = 0;
    if (activeMovement) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputRight -= 1;

      if (Math.abs(this.touchMoveX) > 0.06 || Math.abs(this.touchMoveY) > 0.06) {
        inputRight += this.touchMoveX;
        inputForward += this.touchMoveY;
      }
    }

    const touchMag = Math.hypot(this.touchMoveX, this.touchMoveY);
    const isSprinting =
      activeMovement &&
      ((this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) || touchMag > 0.86) &&
      (Math.abs(inputForward) > 0.05 || Math.abs(inputRight) > 0.05);

    const targetSpeed = isSprinting ? SPRINT_SPEED : WALK_SPEED;

    this.moveWish.set(0, 0, 0);
    this.moveWish.addScaledVector(this.forwardDir, inputForward);
    this.moveWish.addScaledVector(this.rightDir, inputRight);
    const wishLen = this.moveWish.length();
    if (wishLen > 1e-4) {
      const magScale = Math.min(1, wishLen);
      this.moveWish.normalize().multiplyScalar(targetSpeed * magScale);
    }

    const accelLambda = this.isGrounded ? 16 : 6.5;
    this.velocity.x = this.THREE.MathUtils.damp(
      this.velocity.x,
      this.moveWish.x,
      accelLambda,
      dt
    );
    this.velocity.z = this.THREE.MathUtils.damp(
      this.velocity.z,
      this.moveWish.z,
      accelLambda,
      dt
    );

    if (this.jumpBufferTimer > 0 && this.isGrounded && activeMovement) {
      this.velocity.y = JUMP_VELOCITY;
      this.isGrounded = false;
      this.jumpBufferTimer = 0;
      this.sound.playJump();
    }

    const subSteps = Math.max(1, Math.ceil(dt / (1 / 60)));
    const subDt = dt / subSteps;

    let px = this.playerPos.x;
    let pz = this.playerPos.z;
    let feetY = this.playerPos.y - EYE_HEIGHT;
    let onJumpPad = false;

    const resolveAxisX = (list: AABB[], curX: number, curZ: number): number => {
      let nextX = curX;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (feetY >= b.maxY - STEP_UP_TOLERANCE || feetY + PLAYER_HEIGHT <= b.minY) {
          continue;
        }
        if (overlapsXZ(nextX, curZ, PLAYER_RADIUS, b.minX, b.maxX, b.minZ, b.maxZ)) {
          const centerX = (b.minX + b.maxX) * 0.5;
          nextX = px < centerX ? b.minX - PLAYER_RADIUS - 0.001 : b.maxX + PLAYER_RADIUS + 0.001;
          this.velocity.x = 0;
        }
      }
      return nextX;
    };

    const resolveAxisZ = (list: AABB[], curX: number, curZ: number): number => {
      let nextZ = curZ;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (feetY >= b.maxY - STEP_UP_TOLERANCE || feetY + PLAYER_HEIGHT <= b.minY) {
          continue;
        }
        if (overlapsXZ(curX, nextZ, PLAYER_RADIUS, b.minX, b.maxX, b.minZ, b.maxZ)) {
          const centerZ = (b.minZ + b.maxZ) * 0.5;
          nextZ = pz < centerZ ? b.minZ - PLAYER_RADIUS - 0.001 : b.maxZ + PLAYER_RADIUS + 0.001;
          this.velocity.z = 0;
        }
      }
      return nextZ;
    };

    for (let s = 0; s < subSteps; s++) {
      let nextX = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, px + this.velocity.x * subDt));
      nextX = resolveAxisX(this.colliders, nextX, pz);
      nextX = resolveAxisX(dynamicColliders, nextX, pz);

      for (let i = 0; i < this.ramps.length; i++) {
        const ramp = this.ramps[i];
        if (overlapsXZ(nextX, pz, PLAYER_RADIUS, ramp.minX, ramp.maxX, ramp.minZ, ramp.maxZ)) {
          const surfY = getRampSurfaceY(ramp, nextX, pz);
          if (feetY < surfY - STEP_UP_TOLERANCE) {
            const centerX = (ramp.minX + ramp.maxX) * 0.5;
            nextX = px < centerX ? ramp.minX - PLAYER_RADIUS - 0.001 : ramp.maxX + PLAYER_RADIUS + 0.001;
            this.velocity.x = 0;
          }
        }
      }
      px = nextX;

      let nextZ = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, pz + this.velocity.z * subDt));
      nextZ = resolveAxisZ(this.colliders, px, nextZ);
      nextZ = resolveAxisZ(dynamicColliders, px, nextZ);

      for (let i = 0; i < this.ramps.length; i++) {
        const ramp = this.ramps[i];
        if (overlapsXZ(px, nextZ, PLAYER_RADIUS, ramp.minX, ramp.maxX, ramp.minZ, ramp.maxZ)) {
          const surfY = getRampSurfaceY(ramp, px, nextZ);
          if (feetY < surfY - STEP_UP_TOLERANCE) {
            const centerZ = (ramp.minZ + ramp.maxZ) * 0.5;
            nextZ = pz < centerZ ? ramp.minZ - PLAYER_RADIUS - 0.001 : ramp.maxZ + PLAYER_RADIUS + 0.001;
            this.velocity.z = 0;
          }
        }
      }
      pz = nextZ;

      if (this.glooWalls) {
        const pushed = this.glooWalls.resolvePlayerPosition(
          px,
          feetY,
          pz,
          PLAYER_RADIUS,
          PLAYER_HEIGHT
        );
        px = pushed.x;
        pz = pushed.z;
      }

      this.velocity.y -= GRAVITY * subDt;
      let nextFeetY = feetY + this.velocity.y * subDt;
      let supportY = 0;

      for (let i = 0; i < this.colliders.length; i++) {
        const b = this.colliders[i];
        if (
          overlapsXZ(px, pz, PLAYER_RADIUS, b.minX, b.maxX, b.minZ, b.maxZ) &&
          b.maxY <= feetY + STEP_UP_TOLERANCE + 0.05
        ) {
          if (b.maxY > supportY) supportY = b.maxY;
        }
      }

      for (let i = 0; i < dynamicColliders.length; i++) {
        const b = dynamicColliders[i];
        if (
          overlapsXZ(px, pz, PLAYER_RADIUS, b.minX, b.maxX, b.minZ, b.maxZ) &&
          b.maxY <= feetY + STEP_UP_TOLERANCE + 0.05
        ) {
          if (b.maxY > supportY) supportY = b.maxY;
        }
      }

      for (let i = 0; i < this.ramps.length; i++) {
        const ramp = this.ramps[i];
        if (overlapsXZ(px, pz, PLAYER_RADIUS, ramp.minX, ramp.maxX, ramp.minZ, ramp.maxZ)) {
          const surfY = getRampSurfaceY(ramp, px, pz);
          if (surfY <= feetY + STEP_UP_TOLERANCE + 0.14 && surfY > supportY) {
            supportY = surfY;
          }
        }
      }

      if (this.velocity.y <= 0 && nextFeetY <= supportY) {
        nextFeetY = supportY;
        this.velocity.y = 0;
        this.isGrounded = true;
      } else {
        this.isGrounded = false;
      }

      if (this.padCooldown <= 0) {
        for (let i = 0; i < this.jumpPads.length; i++) {
          const pad = this.jumpPads[i];
          const dx = px - pad.x;
          const dz = pz - pad.z;
          const triggerR = pad.radius + PLAYER_RADIUS * 0.5;
          if (
            dx * dx + dz * dz <= triggerR * triggerR &&
            nextFeetY >= pad.y - 0.2 &&
            nextFeetY <= pad.topY + 0.75
          ) {
            this.velocity.y = pad.launchVelocity;
            this.isGrounded = false;
            this.padCooldown = 0.25;
            pad.pulseTimer = 1.0;
            onJumpPad = true;
            this.sound.playJumpPad();
            break;
          }
        }
      }

      feetY = nextFeetY;
    }

    this.playerPos.set(px, feetY + EYE_HEIGHT, pz);
    this.camera.position.copy(this.playerPos);

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const targetFov = desiredFovOverride ?? (isSprinting || this.velocity.y > 14 ? 81 : 75);
    this.currentFov = this.THREE.MathUtils.damp(this.currentFov, targetFov, 12, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.06) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.playerYaw = this.euler.y;
    this.playerPitch = this.euler.x;

    return {
      speed: horizSpeed,
      altitude: Math.max(0, feetY),
      isGrounded: this.isGrounded,
      isSprinting,
      onJumpPad,
      yaw: this.playerYaw,
      pitch: this.playerPitch,
      verticalVel: this.velocity.y,
    };
  }

  public dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    if (this.domEl) {
      this.domEl.removeEventListener('contextmenu', this.onContextMenu);
      this.domEl.removeEventListener('pointerdown', this.onPointerDown);
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
  }
}
