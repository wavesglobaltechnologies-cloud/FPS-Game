import type * as THREE from 'three';
import type { GlooWallManager } from './glooWallManager';
import { createSeededRandom } from './prng';
import type { ProceduralSoundEngine } from './soundEngine';
import type { AABB } from './types';

export interface ZombieTarget {
  id: string;
  x: number;
  y: number;
  z: number;
}

type ZombieVariant = 0 | 1 | 2; // 0: Shambler, 1: Feral Sprinter, 2: Heavy Brute

interface ZombieEntity {
  id: number;
  variant: ZombieVariant;
  group: THREE.Group;
  bodyRoot: THREE.Group;
  bodyHitMesh: THREE.Mesh;
  headHitMesh: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  walkPhase: number;
  speed: number;
  maxHp: number;
  hp: number;
  damage: number;
  alive: boolean;
  vanishing: boolean;
  vanishTimer: number;
  ghostTimer: number;
  respawnTimer: number;
  fallProgress: number;
  attackCooldown: number;
  lungeTimer: number;
  groanTimer: number;
  sidestepDir: number;
  sidestepTimer: number;
  optimisticDeadTimer: number;
}

const ZOMBIE_COUNT = 14;
const DISAPPEAR_DISTANCE = 54;
const ROAD_COORDS = [-92, -46, 0, 46, 92] as const;

export class ZombieManager {
  private THREE: typeof import('three');
  private root: THREE.Group;
  private zombies: ZombieEntity[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private buildingColliders: AABB[] = [];
  private glooWalls: GlooWallManager | null = null;
  private rng;
  private enabled = false;

  constructor(
    THREE_MOD: typeof import('three'),
    seed: number,
    colliders: AABB[]
  ) {
    this.THREE = THREE_MOD;
    this.root = new THREE_MOD.Group();
    this.root.name = 'ZombieRoot';
    this.root.visible = false;
    this.rng = createSeededRandom((seed ^ 0x51a7b3c9) >>> 0);
    this.setColliders(colliders);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const torsoGeo = trackGeo(new THREE_MOD.BoxGeometry(0.52, 0.66, 0.28));
    const ribGeo = trackGeo(new THREE_MOD.BoxGeometry(0.42, 0.34, 0.31));
    const headGeo = trackGeo(new THREE_MOD.BoxGeometry(0.34, 0.34, 0.34));
    const jawGeo = trackGeo(new THREE_MOD.BoxGeometry(0.28, 0.1, 0.26));
    const eyeGeo = trackGeo(new THREE_MOD.BoxGeometry(0.065, 0.045, 0.04));
    const armGeo = trackGeo(new THREE_MOD.BoxGeometry(0.15, 0.6, 0.15));
    armGeo.translate(0, -0.26, 0);
    const legGeo = trackGeo(new THREE_MOD.BoxGeometry(0.17, 0.58, 0.17));
    legGeo.translate(0, -0.29, 0);

    const bodyHitGeo = trackGeo(new THREE_MOD.BoxGeometry(0.76, 1.26, 0.6));
    const headHitGeo = trackGeo(new THREE_MOD.BoxGeometry(0.48, 0.48, 0.48));
    const hitMat = trackMat(
      new THREE_MOD.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );

    const skinMats = [
      trackMat(new THREE_MOD.MeshStandardMaterial({ color: 0x55754a, roughness: 0.85 })),
      trackMat(new THREE_MOD.MeshStandardMaterial({ color: 0x4b5c49, roughness: 0.88 })),
      trackMat(new THREE_MOD.MeshStandardMaterial({ color: 0x627358, roughness: 0.82 })),
    ];
    const clothMats = [
      trackMat(new THREE_MOD.MeshStandardMaterial({ color: 0x2a2421, roughness: 0.9 })),
      trackMat(new THREE_MOD.MeshStandardMaterial({ color: 0x263238, roughness: 0.9 })),
      trackMat(new THREE_MOD.MeshStandardMaterial({ color: 0x3b1f22, roughness: 0.88 })),
    ];
    const ribMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x6e2424, roughness: 0.72 })
    );
    const pantsMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x151922, roughness: 0.92 })
    );

    const eyeMats = [
      trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: 0xff2222,
          emissive: 0xff1111,
          emissiveIntensity: 2.2,
          roughness: 0.2,
        })
      ),
      trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: 0xff9900,
          emissive: 0xff6600,
          emissiveIntensity: 2.6,
          roughness: 0.2,
        })
      ),
      trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xdc2626,
          emissiveIntensity: 2.4,
          roughness: 0.2,
        })
      ),
    ];

    for (let i = 0; i < ZOMBIE_COUNT; i++) {
      const variant: ZombieVariant = i % 6 === 0 ? 2 : i % 3 === 1 ? 1 : 0;
      const scale = variant === 2 ? 1.24 : variant === 1 ? 0.95 : 1.0;
      const maxHp = variant === 2 ? 190 : variant === 1 ? 80 : 110;
      const speed =
        variant === 2
          ? this.rng.range(3.7, 4.3)
          : variant === 1
          ? this.rng.range(6.4, 7.6)
          : this.rng.range(4.3, 5.4);
      const damage = variant === 2 ? 22 : variant === 1 ? 12 : 15;

      const skinMat = skinMats[i % skinMats.length];
      const clothMat = clothMats[i % clothMats.length];
      const eyeMat = eyeMats[variant];

      const group = new THREE_MOD.Group();
      const bodyRoot = new THREE_MOD.Group();
      bodyRoot.scale.setScalar(scale);
      group.add(bodyRoot);

      const torso = new THREE_MOD.Mesh(torsoGeo, clothMat);
      torso.position.y = 0.92;
      torso.rotation.x = 0.14; // Hunched posture
      torso.castShadow = false;
      bodyRoot.add(torso);

      const rib = new THREE_MOD.Mesh(ribGeo, ribMat);
      rib.position.set(0, 0.98, 0.02);
      rib.rotation.x = 0.14;
      rib.castShadow = false;
      bodyRoot.add(rib);

      const head = new THREE_MOD.Mesh(headGeo, skinMat);
      head.position.set(0, 1.44, 0.08);
      head.rotation.x = 0.1;
      head.castShadow = false;
      bodyRoot.add(head);

      const jaw = new THREE_MOD.Mesh(jawGeo, clothMat);
      jaw.position.set(0, 1.29, 0.12);
      jaw.castShadow = false;
      bodyRoot.add(jaw);

      const leftEye = new THREE_MOD.Mesh(eyeGeo, eyeMat);
      leftEye.position.set(-0.08, 1.47, 0.25);
      const rightEye = new THREE_MOD.Mesh(eyeGeo, eyeMat);
      rightEye.position.set(0.08, 1.47, 0.25);
      bodyRoot.add(leftEye, rightEye);

      const leftArm = new THREE_MOD.Mesh(armGeo, skinMat);
      leftArm.position.set(-0.35, 1.18, 0.06);
      leftArm.rotation.x = -Math.PI * 0.42;
      leftArm.castShadow = false;
      bodyRoot.add(leftArm);

      const rightArm = new THREE_MOD.Mesh(armGeo, skinMat);
      rightArm.position.set(0.35, 1.18, 0.06);
      rightArm.rotation.x = -Math.PI * 0.42;
      rightArm.castShadow = false;
      bodyRoot.add(rightArm);

      const leftLeg = new THREE_MOD.Mesh(legGeo, pantsMat);
      leftLeg.position.set(-0.14, 0.58, 0);
      leftLeg.castShadow = false;
      bodyRoot.add(leftLeg);

      const rightLeg = new THREE_MOD.Mesh(legGeo, pantsMat);
      rightLeg.position.set(0.14, 0.58, 0);
      rightLeg.castShadow = false;
      bodyRoot.add(rightLeg);

      const bodyHitMesh = new THREE_MOD.Mesh(bodyHitGeo, hitMat);
      bodyHitMesh.position.y = 0.64 * scale;
      bodyHitMesh.scale.setScalar(scale);
      bodyHitMesh.userData = { zombieId: i, isHead: false };
      group.add(bodyHitMesh);

      const headHitMesh = new THREE_MOD.Mesh(headHitGeo, hitMat);
      headHitMesh.position.set(0, 1.44 * scale, 0.08 * scale);
      headHitMesh.scale.setScalar(scale);
      headHitMesh.userData = { zombieId: i, isHead: true };
      group.add(headHitMesh);

      const spawn = this.pickStreetSpawn([{ id: 'local', x: 0, y: 0, z: 4.5 }]);
      group.position.set(spawn.x, 0, spawn.z);
      this.root.add(group);

      this.zombies.push({
        id: i,
        variant,
        group,
        bodyRoot,
        bodyHitMesh,
        headHitMesh,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        x: spawn.x,
        z: spawn.z,
        yaw: this.rng.range(0, Math.PI * 2),
        walkPhase: this.rng.range(0, Math.PI * 2),
        speed,
        maxHp,
        hp: maxHp,
        damage,
        alive: true,
        vanishing: false,
        vanishTimer: 0,
        ghostTimer: this.rng.range(24, 42),
        respawnTimer: 0,
        fallProgress: 0,
        attackCooldown: 0,
        lungeTimer: 0,
        groanTimer: this.rng.range(2.0, 9.0),
        sidestepDir: this.rng.pick([-1, 1]),
        sidestepTimer: 0,
        optimisticDeadTimer: 0,
      });
    }

    this.rebuildHitList();
  }

  public setColliders(colliders: AABB[]) {
    this.buildingColliders = colliders.filter(
      (c) => c.kind === 'building' || c.kind === 'prop'
    );
  }

  public setGlooWalls(glooWalls: GlooWallManager | null) {
    this.glooWalls = glooWalls;
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.root.visible = enabled;
    if (enabled) {
      this.rebuildHitList();
    } else {
      this.hitMeshes.length = 0;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public resetHorde(targets: ZombieTarget[]) {
    for (const z of this.zombies) {
      const pt = this.pickStreetSpawn(targets);
      z.x = pt.x;
      z.z = pt.z;
      z.hp = z.maxHp;
      z.alive = true;
      z.vanishing = false;
      z.vanishTimer = 0;
      z.ghostTimer = this.rng.range(24, 42);
      z.respawnTimer = 0;
      z.fallProgress = 0;
      z.attackCooldown = 0;
      z.lungeTimer = 0;
      z.optimisticDeadTimer = 0;
      z.group.visible = true;
      z.group.scale.setScalar(1);
      z.group.rotation.x = 0;
      z.group.position.set(z.x, 0, z.z);
      z.bodyHitMesh.visible = true;
      z.headHitMesh.visible = true;
    }
    this.rebuildHitList();
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public getHitMeshes(): THREE.Mesh[] {
    return this.enabled ? this.hitMeshes : [];
  }

  public getActiveCount(): number {
    if (!this.enabled) return 0;
    let count = 0;
    for (let i = 0; i < this.zombies.length; i++) {
      if (this.zombies[i].alive && !this.zombies[i].vanishing) count++;
    }
    return count;
  }

  private rebuildHitList() {
    this.hitMeshes.length = 0;
    if (!this.enabled) return;
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      if (z.alive && !z.vanishing) {
        this.hitMeshes.push(z.bodyHitMesh, z.headHitMesh);
      }
    }
  }

  private isBlocked(x: number, z: number): boolean {
    if (Math.abs(x) > 97 || Math.abs(z) > 97) return true;
    const r = 0.48;
    for (let i = 0; i < this.buildingColliders.length; i++) {
      const b = this.buildingColliders[i];
      if (b.maxY < 0.35) continue;
      if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) {
        return true;
      }
    }
    if (this.glooWalls && this.glooWalls.checkSphereCollision(x, 0.9, z, 0.48)) {
      return true;
    }
    return false;
  }

  private pickStreetSpawn(targets: ZombieTarget[]): { x: number; z: number } {
    const anchor = targets.length > 0 ? targets[Math.floor(Math.random() * targets.length)] : { x: 0, z: 4.5 };

    for (let attempt = 0; attempt < 45; attempt++) {
      const alongX = this.rng.chance(0.5);
      const lane = this.rng.pick(ROAD_COORDS);
      const coord = this.rng.range(-90, 90);
      const x = alongX ? coord : lane + this.rng.range(-4.2, 4.2);
      const z = alongX ? lane + this.rng.range(-4.2, 4.2) : coord;

      const distToAnchor = Math.hypot(x - anchor.x, z - anchor.z);
      if (distToAnchor < 18 || distToAnchor > 44) continue;

      let tooCloseToAny = false;
      for (let t = 0; t < targets.length; t++) {
        if (Math.hypot(x - targets[t].x, z - targets[t].z) < 16) {
          tooCloseToAny = true;
          break;
        }
      }
      if (tooCloseToAny) continue;

      if (!this.isBlocked(x, z)) {
        return { x, z };
      }
    }

    // Fallback ring spawn around anchor
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 22 + Math.random() * 14;
      const x = Math.max(-94, Math.min(94, anchor.x + Math.cos(angle) * dist));
      const z = Math.max(-94, Math.min(94, anchor.z + Math.sin(angle) * dist));
      if (!this.isBlocked(x, z)) {
        return { x, z };
      }
    }

    return { x: 0, z: -38 };
  }

  public damageZombie(
    zombieId: number,
    amount: number,
    sound?: ProceduralSoundEngine,
    listenerPos?: THREE.Vector3
  ): boolean {
    if (!this.enabled) return false;
    const z = this.zombies[zombieId];
    if (!z || !z.alive || z.vanishing) return false;
    z.hp -= amount;
    if (z.hp <= 0) {
      z.hp = 0;
      z.alive = false;
      z.respawnTimer = 2.6 + Math.random() * 1.4;
      z.fallProgress = 0;
      z.optimisticDeadTimer = 1.0;
      z.bodyHitMesh.visible = false;
      z.headHitMesh.visible = false;
      if (sound && listenerPos) {
        sound.playZombieDeath(Math.hypot(z.x - listenerPos.x, z.z - listenerPos.z));
      }
      this.rebuildHitList();
      return true;
    }
    return false;
  }

  public damageInRadius(
    originX: number,
    originY: number,
    originZ: number,
    radius: number,
    maxDmg: number,
    sound?: ProceduralSoundEngine,
    listenerPos?: THREE.Vector3
  ): number {
    if (!this.enabled) return 0;
    const rSq = radius * radius;
    let kills = 0;
    for (const z of this.zombies) {
      if (!z.alive || z.vanishing) continue;
      const dx = z.x - originX;
      const dy = 0.9 - originY;
      const dz = z.z - originZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq <= rSq) {
        const dist = Math.sqrt(distSq);
        const dmg = maxDmg * (1 - dist / (radius * 1.15));
        if (this.damageZombie(z.id, Math.max(30, dmg), sound, listenerPos)) {
          kills += 1;
        }
      }
    }
    return kills;
  }

  private animateDeadZombie(z: ZombieEntity, dt: number) {
    z.fallProgress = Math.min(1, z.fallProgress + dt * 2.0);
    if (z.fallProgress < 0.45) {
      const fallT = z.fallProgress / 0.45;
      z.group.rotation.x = fallT * (Math.PI / 2);
      z.group.position.y = fallT * 0.16;
      z.group.scale.setScalar(1);
      z.group.visible = true;
    } else {
      z.group.rotation.x = Math.PI / 2;
      const dissolveT = Math.max(0, 1 - (z.fallProgress - 0.45) / 0.55);
      z.group.scale.setScalar(Math.max(0.01, dissolveT));
      z.group.visible = dissolveT > 0.03;
    }
  }

  public update(
    dt: number,
    targets: ZombieTarget[],
    listenerPos: THREE.Vector3,
    sound: ProceduralSoundEngine,
    onAttackTarget: (targetId: string, damage: number, zx: number, zz: number) => void
  ) {
    if (!this.enabled) return;

    let hitListDirty = false;

    for (const z of this.zombies) {
      if (z.attackCooldown > 0) z.attackCooldown = Math.max(0, z.attackCooldown - dt);
      if (z.lungeTimer > 0) z.lungeTimer = Math.max(0, z.lungeTimer - dt);

      if (!z.alive) {
        this.animateDeadZombie(z, dt);
        z.respawnTimer -= dt;
        if (z.respawnTimer <= 0 && targets.length > 0) {
          const pt = this.pickStreetSpawn(targets);
          z.x = pt.x;
          z.z = pt.z;
          z.hp = z.maxHp;
          z.alive = true;
          z.vanishing = false;
          z.ghostTimer = this.rng.range(24, 42);
          z.fallProgress = 0;
          z.bodyHitMesh.visible = true;
          z.headHitMesh.visible = true;
          z.group.visible = true;
          z.group.scale.setScalar(1);
          z.group.rotation.x = 0;
          z.group.position.set(z.x, 0, z.z);
          hitListDirty = true;
        }
        continue;
      }

      // Disappearing into dark fog when player outruns them or random ghostly vanish
      if (z.vanishing) {
        z.vanishTimer += dt * 1.4;
        const remain = Math.max(0, 1 - z.vanishTimer);
        z.group.position.set(z.x, -z.vanishTimer * 0.9, z.z);
        z.group.scale.setScalar(Math.max(0.01, remain));
        z.group.visible = remain > 0.04;
        if (z.vanishTimer >= 1) {
          z.alive = false;
          z.vanishing = false;
          z.respawnTimer = 0.8 + Math.random() * 1.2;
          z.fallProgress = 1;
          z.group.visible = false;
        }
        continue;
      }

      if (targets.length === 0) continue;

      // Pick nearest alive squad player
      let nearest = targets[0];
      let bestDistSq = Infinity;
      for (let t = 0; t < targets.length; t++) {
        const cand = targets[t];
        const dx = cand.x - z.x;
        const dz = cand.z - z.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = cand;
        }
      }
      const dist = Math.sqrt(bestDistSq);

      // Player escaped far away -> zombie disappears into the mist
      if (dist > DISAPPEAR_DISTANCE) {
        z.vanishing = true;
        z.vanishTimer = 0;
        z.bodyHitMesh.visible = false;
        z.headHitMesh.visible = false;
        hitListDirty = true;
        continue;
      }

      // Periodic mysterious vanish when not right on top of player
      z.ghostTimer -= dt;
      if (z.ghostTimer <= 0 && dist > 11) {
        z.vanishing = true;
        z.vanishTimer = 0;
        z.bodyHitMesh.visible = false;
        z.headHitMesh.visible = false;
        hitListDirty = true;
        continue;
      }

      // Ambient spooky groan
      z.groanTimer -= dt;
      if (z.groanTimer <= 0) {
        z.groanTimer = this.rng.range(4.5, 11.5);
        const listenerDist = Math.hypot(z.x - listenerPos.x, z.z - listenerPos.z);
        if (listenerDist < 42) {
          sound.playZombieGroan(listenerDist);
        }
      }

      const dx = nearest.x - z.x;
      const dz = nearest.z - z.z;
      const dirX = dist > 0.01 ? dx / dist : 0;
      const dirZ = dist > 0.01 ? dz / dist : 0;

      // Attack if close and at reachable height
      if (dist < 1.85 && Math.abs(nearest.y) < 2.2) {
        if (z.attackCooldown <= 0) {
          z.attackCooldown = z.variant === 2 ? 1.35 : 1.0;
          z.lungeTimer = 0.28;
          onAttackTarget(nearest.id, z.damage, z.x, z.z);
        }
      } else {
        // Chase with building/shield obstacle slide
        if (z.sidestepTimer > 0) z.sidestepTimer = Math.max(0, z.sidestepTimer - dt);
        const moveX =
          (dirX + (z.sidestepTimer > 0 ? -dirZ * z.sidestepDir * 0.75 : 0)) * z.speed * dt;
        const moveZ =
          (dirZ + (z.sidestepTimer > 0 ? dirX * z.sidestepDir * 0.75 : 0)) * z.speed * dt;

        let blockedAxes = 0;
        if (!this.isBlocked(z.x + moveX, z.z)) {
          z.x += moveX;
        } else {
          blockedAxes++;
        }
        if (!this.isBlocked(z.x, z.z + moveZ)) {
          z.z += moveZ;
        } else {
          blockedAxes++;
        }
        if (blockedAxes > 0 && z.sidestepTimer <= 0) {
          z.sidestepDir = -z.sidestepDir;
          z.sidestepTimer = 0.9;
        }
      }

      const targetYaw = Math.atan2(dirX, dirZ);
      let yawDiff = ((targetYaw - z.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      z.yaw += yawDiff * Math.min(1, dt * 10);

      z.walkPhase += dt * z.speed * 2.7;
      const legSwing = Math.sin(z.walkPhase) * (z.variant === 1 ? 0.85 : 0.58);
      z.leftLeg.rotation.x = legSwing;
      z.rightLeg.rotation.x = -legSwing;

      const lungeBoost = z.lungeTimer > 0 ? Math.sin((z.lungeTimer / 0.28) * Math.PI) * 0.75 : 0;
      const armReach = -Math.PI * 0.44 - lungeBoost;
      z.leftArm.rotation.x = armReach + Math.sin(z.walkPhase * 0.7) * 0.16;
      z.rightArm.rotation.x = armReach - Math.sin(z.walkPhase * 0.7) * 0.16;

      const shambleSway = Math.sin(z.walkPhase * 0.5) * 0.08;
      z.bodyRoot.rotation.z = shambleSway;
      const bounce = Math.abs(Math.cos(z.walkPhase)) * 0.06;
      z.group.position.set(z.x, bounce, z.z);
      z.group.rotation.y = z.yaw;
    }

    if (hitListDirty) {
      this.rebuildHitList();
    }
  }

  public exportStates(): number[] {
    if (!this.enabled) return [];
    const out: number[] = [];
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      out.push(
        Math.round(z.x * 100) / 100,
        Math.round(z.z * 100) / 100,
        Math.round(z.yaw * 100) / 100,
        z.alive && !z.vanishing ? 1 : 0,
        z.lungeTimer > 0 ? 1 : 0
      );
    }
    return out;
  }

  public applyRemoteStates(states: number[], dt: number) {
    if (!this.enabled || states.length === 0) return;
    const count = Math.min(this.zombies.length, Math.floor(states.length / 5));
    const lerpAlpha = 1 - Math.exp(-12 * dt);
    let hitListDirty = false;

    for (let i = 0; i < count; i++) {
      const z = this.zombies[i];
      const tx = states[i * 5];
      const tz = states[i * 5 + 1];
      const tyaw = states[i * 5 + 2];
      const remoteAlive = states[i * 5 + 3] === 1;
      const lunging = states[i * 5 + 4] === 1;

      if (z.optimisticDeadTimer > 0) {
        z.optimisticDeadTimer = Math.max(0, z.optimisticDeadTimer - dt);
      }

      const wasAlive = z.alive;
      if (!remoteAlive && wasAlive) {
        z.alive = false;
        z.hp = 0;
        z.fallProgress = 0;
        z.bodyHitMesh.visible = false;
        z.headHitMesh.visible = false;
        hitListDirty = true;
      } else if (remoteAlive && !wasAlive && z.optimisticDeadTimer <= 0) {
        z.alive = true;
        z.vanishing = false;
        z.hp = z.maxHp;
        z.fallProgress = 0;
        z.x = tx;
        z.z = tz;
        z.yaw = tyaw;
        z.bodyHitMesh.visible = true;
        z.headHitMesh.visible = true;
        z.group.visible = true;
        z.group.scale.setScalar(1);
        z.group.rotation.x = 0;
        hitListDirty = true;
      }

      if (!z.alive) {
        this.animateDeadZombie(z, dt);
        continue;
      }

      z.x += (tx - z.x) * lerpAlpha;
      z.z += (tz - z.z) * lerpAlpha;

      let diff = ((tyaw - z.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      z.yaw += diff * lerpAlpha;

      z.walkPhase += dt * z.speed * 2.7;
      const swing = Math.sin(z.walkPhase) * (z.variant === 1 ? 0.85 : 0.58);
      z.leftLeg.rotation.x = swing;
      z.rightLeg.rotation.x = -swing;
      const armReach = -Math.PI * 0.44 - (lunging ? 0.55 : 0);
      z.leftArm.rotation.x = armReach + Math.sin(z.walkPhase * 0.7) * 0.16;
      z.rightArm.rotation.x = armReach - Math.sin(z.walkPhase * 0.7) * 0.16;
      z.bodyRoot.rotation.z = Math.sin(z.walkPhase * 0.5) * 0.08;
      z.group.position.set(z.x, Math.abs(Math.cos(z.walkPhase)) * 0.06, z.z);
      z.group.rotation.y = z.yaw;
    }

    if (hitListDirty) {
      this.rebuildHitList();
    }
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
