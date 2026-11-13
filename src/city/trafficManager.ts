import type * as THREE from 'three';
import { createSeededRandom } from './prng';
import type { ProceduralSoundEngine } from './soundEngine';
import type { AABB, CityTheme } from './types';

const ROAD_COORDS = [-92, -46, 0, 46, 92] as const;
const LANE_OFFSET = 2.4;

type HeadingDir = 0 | 1 | 2 | 3; // 0:+Z, 1:+X, 2:-Z, 3:-X

const DIR_VEC: Record<HeadingDir, [number, number]> = {
  0: [0, 1],
  1: [1, 0],
  2: [0, -1],
  3: [-1, 0],
};

const DIR_YAW: Record<HeadingDir, number> = {
  0: 0,
  1: Math.PI / 2,
  2: Math.PI,
  3: -Math.PI / 2,
};

interface VehicleEntity {
  id: number;
  kind: 'car' | 'truck';
  group: THREE.Group;
  bodyPivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheelMeshes: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  halfLen: number;
  halfWidth: number;
  height: number;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  maxSpeed: number;
  steerAngle: number;
  wheelSpin: number;
  bodyPitch: number;
  bodyRoll: number;
  dir: HeadingDir;
  targetIx: number;
  targetIz: number;
  hornCooldown: number;
  drivenByPeerId: string | null;
  remoteTargetX: number;
  remoteTargetZ: number;
  remoteTargetYaw: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function getLaneTarget(ix: number, iz: number, dir: HeadingDir): [number, number] {
  const rx = ROAD_COORDS[ix];
  const rz = ROAD_COORDS[iz];
  switch (dir) {
    case 0:
      return [rx - LANE_OFFSET, rz];
    case 1:
      return [rx, rz + LANE_OFFSET];
    case 2:
      return [rx + LANE_OFFSET, rz];
    case 3:
      return [rx, rz - LANE_OFFSET];
  }
}

export class TrafficManager {
  private THREE: typeof import('three');
  private root: THREE.Group;
  private vehicles: VehicleEntity[] = [];
  private aabbs: AABB[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private rng;
  private enabled = true;

  constructor(
    THREE_MOD: typeof import('three'),
    seed: number,
    theme: CityTheme,
    _isSoftwareGl: boolean
  ) {
    this.THREE = THREE_MOD;
    this.root = new THREE_MOD.Group();
    this.root.name = 'TrafficRoot';
    this.rng = createSeededRandom((seed ^ 0x4a7c91e3) >>> 0);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const boxGeo = trackGeo(new THREE_MOD.BoxGeometry(1, 1, 1));
    const wheelGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.38, 0.38, 0.3, 10));
    wheelGeo.rotateZ(Math.PI / 2);

    const wheelMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 })
    );
    const hubMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 })
    );
    const glassMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.15,
        metalness: 0.75,
      })
    );
    const headlightMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfef08a,
        emissiveIntensity: theme === 'Cyberpunk Night' ? 2.4 : 1.5,
      })
    );
    const taillightMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 1.6,
      })
    );
    const cargoMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: theme === 'Desert Outpost' ? 0xd6c7b2 : 0xe2e8f0,
        roughness: 0.72,
      })
    );

    const carColors =
      theme === 'Cyberpunk Night'
        ? [0x0ea5e9, 0xec4899, 0x8b5cf6, 0x1e293b, 0x10b981]
        : theme === 'Desert Outpost'
        ? [0xb45309, 0x4d7c0f, 0x0f766e, 0x9a3412, 0x475569]
        : [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xf8fafc, 0x6366f1];

    const spawnConfigs: Array<{ ix: number; iz: number; dir: HeadingDir; kind: 'car' | 'truck' }> = [
      { ix: 2, iz: 1, dir: 0, kind: 'car' },
      { ix: 1, iz: 2, dir: 1, kind: 'truck' },
      { ix: 3, iz: 2, dir: 3, kind: 'car' },
      { ix: 2, iz: 3, dir: 2, kind: 'truck' },
    ];

    const hubGeo = trackGeo(new THREE_MOD.BoxGeometry(0.34, 0.24, 0.24));

    spawnConfigs.forEach((cfg, idx) => {
      const isTruck = cfg.kind === 'truck';
      const bodyColor = carColors[idx % carColors.length];
      const bodyMat = trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: bodyColor,
          roughness: 0.42,
          metalness: 0.35,
        })
      );

      const group = new THREE_MOD.Group();
      const bodyPivot = new THREE_MOD.Group();
      group.add(bodyPivot);

      const halfWidth = isTruck ? 1.15 : 1.0;
      const halfLen = isTruck ? 2.85 : 2.1;
      const height = isTruck ? 2.55 : 1.55;

      let mainHitMesh: THREE.Mesh;
      const wheelMeshes: THREE.Mesh[] = [];
      const frontWheelPivots: THREE.Group[] = [];

      const addWheel = (wx: number, wz: number, isFront: boolean) => {
        const pivot = new THREE_MOD.Group();
        pivot.position.set(wx, 0.38, wz);
        const wheel = new THREE_MOD.Mesh(wheelGeo, wheelMat);
        const hub = new THREE_MOD.Mesh(hubGeo, hubMat);
        wheel.add(hub);
        pivot.add(wheel);
        group.add(pivot);
        wheelMeshes.push(wheel);
        if (isFront) {
          frontWheelPivots.push(pivot);
        }
      };

      if (isTruck) {
        const cab = new THREE_MOD.Mesh(boxGeo, bodyMat);
        cab.scale.set(2.15, 1.8, 1.75);
        cab.position.set(0, 1.25, 1.85);
        cab.castShadow = false;
        cab.receiveShadow = true;
        bodyPivot.add(cab);

        const wind = new THREE_MOD.Mesh(boxGeo, glassMat);
        wind.scale.set(1.9, 0.72, 0.12);
        wind.position.set(0, 1.6, 2.72);
        bodyPivot.add(wind);

        const cargo = new THREE_MOD.Mesh(boxGeo, cargoMat);
        cargo.scale.set(2.25, 2.15, 3.6);
        cargo.position.set(0, 1.45, -0.95);
        cargo.castShadow = false;
        cargo.receiveShadow = true;
        bodyPivot.add(cargo);
        mainHitMesh = cargo;

        for (const wz of [-2.0, 1.7]) {
          const isFront = wz > 0;
          for (const wx of [-1.05, 1.05]) {
            addWheel(wx, wz, isFront);
          }
        }
      } else {
        const chassis = new THREE_MOD.Mesh(boxGeo, bodyMat);
        chassis.scale.set(1.95, 0.72, 4.1);
        chassis.position.set(0, 0.62, 0);
        chassis.castShadow = false;
        chassis.receiveShadow = true;
        bodyPivot.add(chassis);
        mainHitMesh = chassis;

        const cabin = new THREE_MOD.Mesh(boxGeo, bodyMat);
        cabin.scale.set(1.65, 0.62, 2.05);
        cabin.position.set(0, 1.24, -0.15);
        cabin.castShadow = false;
        bodyPivot.add(cabin);

        const winBand = new THREE_MOD.Mesh(boxGeo, glassMat);
        winBand.scale.set(1.7, 0.44, 1.85);
        winBand.position.set(0, 1.24, -0.15);
        bodyPivot.add(winBand);

        for (const wz of [-1.25, 1.25]) {
          const isFront = wz > 0;
          for (const wx of [-0.95, 0.95]) {
            addWheel(wx, wz, isFront);
          }
        }
      }

      const lightZFront = halfLen + 0.02;
      const lightZRear = -halfLen - 0.02;
      for (const lx of [-0.68, 0.68]) {
        const hl = new THREE_MOD.Mesh(boxGeo, headlightMat);
        hl.scale.set(0.32, 0.18, 0.08);
        hl.position.set(lx, 0.65, lightZFront);
        bodyPivot.add(hl);

        const tl = new THREE_MOD.Mesh(boxGeo, taillightMat);
        tl.scale.set(0.32, 0.18, 0.08);
        tl.position.set(lx, 0.65, lightZRear);
        bodyPivot.add(tl);
      }

      const [dx, dz] = DIR_VEC[cfg.dir];
      const targetIx = Math.max(0, Math.min(4, cfg.ix + dx));
      const targetIz = Math.max(0, Math.min(4, cfg.iz + dz));
      const [startX, startZ] = getLaneTarget(cfg.ix, cfg.iz, cfg.dir);
      const x = startX + dx * 18;
      const z = startZ + dz * 18;
      const yaw = DIR_YAW[cfg.dir];
      const initSpeed = isTruck ? 8.5 : 11.0;

      group.position.set(x, 0.02, z);
      group.rotation.y = yaw;
      this.root.add(group);
      this.hitMeshes.push(mainHitMesh);

      this.vehicles.push({
        id: idx,
        kind: cfg.kind,
        group,
        bodyPivot,
        bodyMesh: mainHitMesh,
        wheelMeshes,
        frontWheelPivots,
        halfLen,
        halfWidth,
        height,
        x,
        z,
        yaw,
        vx: Math.sin(yaw) * initSpeed,
        vz: Math.cos(yaw) * initSpeed,
        speed: initSpeed,
        maxSpeed: isTruck ? 9.5 + this.rng.range(0, 1.5) : 12.0 + this.rng.range(0, 2.5),
        steerAngle: 0,
        wheelSpin: 0,
        bodyPitch: 0,
        bodyRoll: 0,
        dir: cfg.dir,
        targetIx,
        targetIz,
        hornCooldown: 0,
        drivenByPeerId: null,
        remoteTargetX: x,
        remoteTargetZ: z,
        remoteTargetYaw: yaw,
      });

      this.aabbs.push({
        minX: x - halfWidth,
        maxX: x + halfWidth,
        minY: 0,
        maxY: height,
        minZ: z - halfLen,
        maxZ: z + halfLen,
        kind: 'prop',
      });
    });
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    for (const v of this.vehicles) {
      v.group.visible = enabled || v.drivenByPeerId !== null;
    }
  }

  public getColliders(): AABB[] {
    return this.aabbs;
  }

  public getHitMeshes(): THREE.Mesh[] {
    return this.hitMeshes;
  }

  private updateVehicleAABB(v: VehicleEntity) {
    const cosA = Math.abs(Math.cos(v.yaw));
    const sinA = Math.abs(Math.sin(v.yaw));
    const extX = v.halfWidth * cosA + v.halfLen * sinA;
    const extZ = v.halfWidth * sinA + v.halfLen * cosA;
    const box = this.aabbs[v.id];
    box.minX = v.x - extX;
    box.maxX = v.x + extX;
    box.minY = 0;
    box.maxY = v.height;
    box.minZ = v.z - extZ;
    box.maxZ = v.z + extZ;
  }

  private applyWheelAndSuspensionVisuals(v: VehicleEntity, dt: number, signedSpeed: number) {
    v.wheelSpin += (signedSpeed * dt) / 0.38;
    for (let i = 0; i < v.wheelMeshes.length; i++) {
      v.wheelMeshes[i].rotation.x = v.wheelSpin;
    }
    for (let i = 0; i < v.frontWheelPivots.length; i++) {
      v.frontWheelPivots[i].rotation.y = -v.steerAngle * 0.48;
    }
    v.bodyPivot.rotation.x = v.bodyPitch;
    v.bodyPivot.rotation.z = v.bodyRoll;
  }

  public findNearestDrivableVehicle(
    px: number,
    py: number,
    pz: number,
    maxDist = 5.4
  ): { id: number; kind: 'car' | 'truck' } | null {
    if (py > 3.2) return null;
    let best: { id: number; kind: 'car' | 'truck' } | null = null;
    let bestDist = maxDist;
    for (const v of this.vehicles) {
      if (!v.group.visible) continue;
      if (v.drivenByPeerId !== null && v.drivenByPeerId !== 'local') continue;
      const d = Math.hypot(v.x - px, v.z - pz);
      if (d < bestDist) {
        bestDist = d;
        best = { id: v.id, kind: v.kind };
      }
    }
    return best;
  }

  public enterVehicle(vehicleId: number, peerId: string): boolean {
    const v = this.vehicles[vehicleId];
    if (!v) return false;
    if (v.drivenByPeerId !== null && v.drivenByPeerId !== peerId) return false;
    v.drivenByPeerId = peerId;
    v.vx = Math.sin(v.yaw) * v.speed;
    v.vz = Math.cos(v.yaw) * v.speed;
    v.group.visible = true;
    return true;
  }

  public exitVehicle(
    vehicleId: number,
    staticColliders: AABB[]
  ): { x: number; z: number } | null {
    const v = this.vehicles[vehicleId];
    if (!v) return null;
    v.drivenByPeerId = null;
    v.speed = 0;
    v.vx = 0;
    v.vz = 0;
    v.steerAngle = 0;
    v.bodyPitch = 0;
    v.bodyRoll = 0;
    this.applyWheelAndSuspensionVisuals(v, 0, 0);
    v.group.visible = this.enabled;

    const sideX = Math.cos(v.yaw) * (v.halfWidth + 1.25);
    const sideZ = -Math.sin(v.yaw) * (v.halfWidth + 1.25);
    const candidates: Array<[number, number]> = [
      [v.x + sideX, v.z + sideZ],
      [v.x - sideX, v.z - sideZ],
      [v.x, v.z],
    ];
    for (const [cx, cz] of candidates) {
      const clampedX = Math.max(-97, Math.min(97, cx));
      const clampedZ = Math.max(-97, Math.min(97, cz));
      let blocked = false;
      for (let i = 0; i < staticColliders.length; i++) {
        const b = staticColliders[i];
        if (b.maxY < 0.4) continue;
        if (
          clampedX + 0.45 > b.minX &&
          clampedX - 0.45 < b.maxX &&
          clampedZ + 0.45 > b.minZ &&
          clampedZ - 0.45 < b.maxZ
        ) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        return { x: clampedX, z: clampedZ };
      }
    }
    return {
      x: Math.max(-97, Math.min(97, v.x)),
      z: Math.max(-97, Math.min(97, v.z)),
    };
  }

  public getVehicleState(vehicleId: number) {
    const v = this.vehicles[vehicleId];
    if (!v) return null;
    return {
      id: v.id,
      kind: v.kind,
      x: v.x,
      z: v.z,
      yaw: v.yaw,
      speed: v.speed,
      halfLen: v.halfLen,
    };
  }

  public driveLocalVehicle(
    vehicleId: number,
    dt: number,
    throttle: number,
    steer: number,
    handbrake: boolean,
    staticColliders: AABB[],
    sound: ProceduralSoundEngine
  ) {
    const v = this.vehicles[vehicleId];
    if (!v) return null;

    const isTruck = v.kind === 'truck';
    const topFwd = isTruck ? 26.0 : 34.0;
    const topRev = -12.5;

    let fx = Math.sin(v.yaw);
    let fz = Math.cos(v.yaw);
    let rx = -Math.cos(v.yaw);
    let rz = Math.sin(v.yaw);

    // Decompose current velocity into forward & lateral tire axes
    let vFwd = v.vx * fx + v.vz * fz;
    let vLat = v.vx * rx + v.vz * rz;

    const prevVFwd = vFwd;

    // Acceleration, braking & reverse
    if (handbrake) {
      const decel = 14.0 * dt;
      if (Math.abs(vFwd) <= decel) vFwd = 0;
      else vFwd -= Math.sign(vFwd) * decel;
    } else if (throttle > 0.05) {
      if (vFwd < -0.6) {
        vFwd = Math.min(0, vFwd + 48.0 * dt);
      } else {
        const accel = (isTruck ? 21.0 : 31.0) * throttle * (1 - Math.max(0, vFwd / topFwd) * 0.42);
        vFwd = Math.min(topFwd, vFwd + accel * dt);
      }
    } else if (throttle < -0.05) {
      if (vFwd > 0.6) {
        vFwd = Math.max(0, vFwd - 52.0 * dt);
      } else {
        const revAccel = (isTruck ? 16.0 : 22.0) * Math.abs(throttle);
        vFwd = Math.max(topRev, vFwd - revAccel * dt);
      }
    } else {
      vFwd *= Math.exp(-1.45 * dt);
      if (Math.abs(vFwd) < 0.06) vFwd = 0;
    }

    // Smooth responsive steering
    v.steerAngle = this.THREE.MathUtils.damp(v.steerAngle, steer, 13, dt);
    const absSpeed = Math.abs(vFwd);
    if (absSpeed > 0.25 && Math.abs(v.steerAngle) > 0.02) {
      const dirSign = vFwd >= 0 ? 1 : -1;
      const lowSpeedBoost = Math.min(1, absSpeed / 3.2);
      const highSpeedControl = 1 - Math.min(0.28, absSpeed / 48);
      const baseSteerRate = (isTruck ? 1.9 : 2.4) * (handbrake ? 1.28 : 1.0);
      v.yaw -= v.steerAngle * baseSteerRate * lowSpeedBoost * highSpeedControl * dirSign * dt;
    }

    fx = Math.sin(v.yaw);
    fz = Math.cos(v.yaw);
    rx = -Math.cos(v.yaw);
    rz = Math.sin(v.yaw);

    // Lateral tire grip (lower grip during handbrake allows smooth drifts)
    const latGrip = handbrake ? 2.4 : isTruck ? 6.8 : 8.8;
    vLat *= Math.exp(-latGrip * dt);

    v.vx = fx * vFwd + rx * vLat;
    v.vz = fz * vFwd + rz * vLat;

    // Two-axle circle check for tight rectangular vehicle collision + smooth wall sliding
    const wheelR = v.halfWidth * 0.92;
    const axleOffset = v.halfLen * 0.56;
    const checkBlocked = (nx: number, nz: number): boolean => {
      const ax1x = nx + fx * axleOffset;
      const ax1z = nz + fz * axleOffset;
      const ax2x = nx - fx * axleOffset;
      const ax2z = nz - fz * axleOffset;

      if (
        ax1x < -98.5 || ax1x > 98.5 || ax1z < -98.5 || ax1z > 98.5 ||
        ax2x < -98.5 || ax2x > 98.5 || ax2z < -98.5 || ax2z > 98.5
      ) {
        return true;
      }

      for (let i = 0; i < staticColliders.length; i++) {
        const b = staticColliders[i];
        if (b.maxY < 0.45) continue;
        if (
          (ax1x + wheelR > b.minX && ax1x - wheelR < b.maxX && ax1z + wheelR > b.minZ && ax1z - wheelR < b.maxZ) ||
          (ax2x + wheelR > b.minX && ax2x - wheelR < b.maxX && ax2z + wheelR > b.minZ && ax2z - wheelR < b.maxZ)
        ) {
          return true;
        }
      }

      for (let i = 0; i < this.vehicles.length; i++) {
        const other = this.vehicles[i];
        if (other.id === v.id || !other.group.visible) continue;
        const minSep = wheelR + other.halfWidth + 0.35;
        if (
          Math.hypot(ax1x - other.x, ax1z - other.z) < minSep ||
          Math.hypot(ax2x - other.x, ax2z - other.z) < minSep
        ) {
          return true;
        }
      }
      return false;
    };

    const nextX = v.x + v.vx * dt;
    if (!checkBlocked(nextX, v.z)) {
      v.x = nextX;
    } else {
      // Smooth wall-slide: zero perpendicular velocity instead of pinball bouncing
      v.vx *= 0.08;
    }

    const nextZ = v.z + v.vz * dt;
    if (!checkBlocked(v.x, nextZ)) {
      v.z = nextZ;
    } else {
      v.vz *= 0.08;
    }

    vFwd = v.vx * fx + v.vz * fz;
    v.speed = vFwd;

    // Suspension pitch (accel/brake) and body roll (cornering)
    const accelG = Math.max(-1, Math.min(1, (vFwd - prevVFwd) / Math.max(0.001, dt) / 28));
    const targetPitch = -accelG * 0.045;
    const speedFrac = Math.min(1, Math.abs(vFwd) / 14);
    const targetRoll = -v.steerAngle * speedFrac * (vFwd >= 0 ? 1 : -1) * 0.055;
    v.bodyPitch = this.THREE.MathUtils.damp(v.bodyPitch, targetPitch, 10, dt);
    v.bodyRoll = this.THREE.MathUtils.damp(v.bodyRoll, targetRoll, 10, dt);

    v.group.position.set(v.x, 0.02, v.z);
    v.group.rotation.y = v.yaw;
    this.applyWheelAndSuspensionVisuals(v, dt, vFwd);
    this.updateVehicleAABB(v);

    sound.updateEngineAudio(true, Math.min(1, Math.abs(v.speed) / topFwd));

    return {
      x: v.x,
      y: 0.02,
      z: v.z,
      yaw: v.yaw,
      speed: v.speed,
      steer: v.steerAngle,
    };
  }

  public applyRemoteVehicleClaim(vehicleId: number, peerId: string | null) {
    const v = this.vehicles[vehicleId];
    if (!v) return;
    if (v.drivenByPeerId === 'local') return;
    v.drivenByPeerId = peerId;
    v.group.visible = this.enabled || peerId !== null;
    if (peerId !== null) {
      v.remoteTargetX = v.x;
      v.remoteTargetZ = v.z;
      v.remoteTargetYaw = v.yaw;
    }
  }

  public applyRemoteVehicleDrive(
    vehicleId: number,
    x: number,
    z: number,
    yaw: number,
    speed: number
  ) {
    const v = this.vehicles[vehicleId];
    if (!v || v.drivenByPeerId === 'local') return;
    v.remoteTargetX = x;
    v.remoteTargetZ = z;
    v.remoteTargetYaw = yaw;
    v.speed = speed;
    v.group.visible = true;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerFeetY: number,
    sound: ProceduralSoundEngine,
    isAuthoritativeHost = true
  ) {
    const remoteAlpha = 1 - Math.exp(-14 * dt);

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];

      if (v.drivenByPeerId === 'local') continue;

      if (v.drivenByPeerId !== null) {
        v.x += (v.remoteTargetX - v.x) * remoteAlpha;
        v.z += (v.remoteTargetZ - v.z) * remoteAlpha;
        v.yaw += shortestAngleDiff(v.yaw, v.remoteTargetYaw) * remoteAlpha;
        v.group.position.set(v.x, 0.02, v.z);
        v.group.rotation.y = v.yaw;
        this.applyWheelAndSuspensionVisuals(v, dt, v.speed);
        this.updateVehicleAABB(v);
        continue;
      }

      if (!this.enabled || !isAuthoritativeHost) continue;

      v.hornCooldown = Math.max(0, v.hornCooldown - dt);

      const [fx, fz] = DIR_VEC[v.dir];
      const [tx, tz] = getLaneTarget(v.targetIx, v.targetIz, v.dir);

      const distToTarget = (tx - v.x) * fx + (tz - v.z) * fz;
      if (distToTarget <= 1.2) {
        const candidates: HeadingDir[] = [];
        for (const d of [0, 1, 2, 3] as const) {
          if ((d + 2) % 4 === v.dir) continue;
          const [ndx, ndz] = DIR_VEC[d];
          const nix = v.targetIx + ndx;
          const niz = v.targetIz + ndz;
          if (nix >= 0 && nix <= 4 && niz >= 0 && niz <= 4) {
            candidates.push(d);
            if (d === v.dir) {
              candidates.push(d);
            }
          }
        }
        if (candidates.length === 0) {
          v.dir = ((v.dir + 2) % 4) as HeadingDir;
        } else {
          v.dir = this.rng.pick(candidates);
        }
        const [ndx, ndz] = DIR_VEC[v.dir];
        v.targetIx = Math.max(0, Math.min(4, v.targetIx + ndx));
        v.targetIz = Math.max(0, Math.min(4, v.targetIz + ndz));
      }

      let blockedByVehicle = false;
      let blockedByPlayer = false;
      const [hfx, hfz] = DIR_VEC[v.dir];
      const rightX = -hfz;
      const rightZ = hfx;

      for (let j = 0; j < this.vehicles.length; j++) {
        if (i === j) continue;
        const other = this.vehicles[j];
        const dx = other.x - v.x;
        const dz = other.z - v.z;
        const forwardDist = dx * hfx + dz * hfz;
        const lateralDist = Math.abs(dx * rightX + dz * rightZ);
        if (forwardDist > 0.5 && forwardDist < v.halfLen + other.halfLen + 4.2 && lateralDist < 2.1) {
          blockedByVehicle = true;
          break;
        }
      }

      if (playerFeetY < 2.2) {
        const pdx = playerPos.x - v.x;
        const pdz = playerPos.z - v.z;
        const pForward = pdx * hfx + pdz * hfz;
        const pLateral = Math.abs(pdx * rightX + pdz * rightZ);
        if (pForward > 0.5 && pForward < v.halfLen + 5.2 && pLateral < 1.85) {
          blockedByPlayer = true;
          if (v.hornCooldown <= 0) {
            v.hornCooldown = 2.1;
            sound.playCarHorn();
          }
        }
      }

      const desiredSpeed = blockedByVehicle || blockedByPlayer ? 0 : v.maxSpeed;
      const accelRate = desiredSpeed === 0 ? 11.0 : 4.5;
      v.speed = this.THREE.MathUtils.damp(v.speed, desiredSpeed, accelRate, dt);

      const targetYaw = DIR_YAW[v.dir];
      const angleDiff = shortestAngleDiff(v.yaw, targetYaw);
      v.steerAngle = this.THREE.MathUtils.clamp(-angleDiff * 1.4, -0.7, 0.7);
      v.yaw += angleDiff * Math.min(1, dt * 8.5);

      const [laneX, laneZ] = getLaneTarget(v.targetIx, v.targetIz, v.dir);
      if (v.dir === 0 || v.dir === 2) {
        v.x = this.THREE.MathUtils.damp(v.x, laneX, 7.5, dt);
        v.z += hfz * v.speed * dt;
      } else {
        v.z = this.THREE.MathUtils.damp(v.z, laneZ, 7.5, dt);
        v.x += hfx * v.speed * dt;
      }

      v.vx = Math.sin(v.yaw) * v.speed;
      v.vz = Math.cos(v.yaw) * v.speed;
      v.group.position.set(v.x, 0.02, v.z);
      v.group.rotation.y = v.yaw;
      this.applyWheelAndSuspensionVisuals(v, dt, v.speed);
      this.updateVehicleAABB(v);
    }
  }

  public exportStates(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      out.push(
        Math.round(v.x * 100) / 100,
        Math.round(v.z * 100) / 100,
        Math.round(v.yaw * 1000) / 1000
      );
    }
    return out;
  }

  public applyRemoteStates(states: number[], dt: number) {
    if (!this.enabled) return;
    const count = Math.min(this.vehicles.length, Math.floor(states.length / 3));
    const lerpAlpha = 1 - Math.exp(-12 * dt);
    for (let i = 0; i < count; i++) {
      const v = this.vehicles[i];
      if (v.drivenByPeerId !== null) continue;
      const tx = states[i * 3];
      const tz = states[i * 3 + 1];
      const tyaw = states[i * 3 + 2];

      v.x += (tx - v.x) * lerpAlpha;
      v.z += (tz - v.z) * lerpAlpha;
      v.yaw += shortestAngleDiff(v.yaw, tyaw) * lerpAlpha;

      v.group.position.set(v.x, 0.02, v.z);
      v.group.rotation.y = v.yaw;
      this.applyWheelAndSuspensionVisuals(v, dt, 10);
      this.updateVehicleAABB(v);
    }
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
