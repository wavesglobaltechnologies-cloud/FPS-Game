import type * as THREE from 'three';
import { createSeededRandom } from './prng';
import type { AABB, CityTheme } from './types';

const SIDEWALK_HEIGHT = 0.2;
const BLOCK_CENTERS = [-69, -23, 23, 69] as const;

interface NpcEntity {
  id: number;
  group: THREE.Group;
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
  baseSpeed: number;
  panicTimer: number;
  panicDirX: number;
  panicDirZ: number;
  waypointX: number;
  waypointZ: number;
  isMarketNpc: boolean;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  fallProgress: number;
  optimisticDeadTimer: number;
}

export class NpcManager {
  private THREE: typeof import('three');
  private root: THREE.Group;
  private npcs: NpcEntity[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private buildingColliders: AABB[];
  private rng;

  constructor(
    THREE_MOD: typeof import('three'),
    seed: number,
    theme: CityTheme,
    colliders: AABB[],
    _isSoftwareGl: boolean
  ) {
    this.THREE = THREE_MOD;
    this.root = new THREE_MOD.Group();
    this.root.name = 'NpcRoot';
    this.rng = createSeededRandom((seed ^ 0x91e10da5) >>> 0);
    this.buildingColliders = colliders.filter(
      (c) => c.kind === 'building' || c.kind === 'prop'
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const torsoGeo = trackGeo(new THREE_MOD.BoxGeometry(0.48, 0.62, 0.26));
    const headGeo = trackGeo(new THREE_MOD.BoxGeometry(0.32, 0.32, 0.32));
    const limbGeo = trackGeo(new THREE_MOD.BoxGeometry(0.16, 0.56, 0.16));
    limbGeo.translate(0, -0.28, 0);

    const bodyHitGeo = trackGeo(new THREE_MOD.BoxGeometry(0.66, 1.22, 0.5));
    const headHitGeo = trackGeo(new THREE_MOD.BoxGeometry(0.42, 0.42, 0.42));
    const hitMat = trackMat(
      new THREE_MOD.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );

    const skinColors = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
    const shirtColors =
      theme === 'Cyberpunk Night'
        ? [0x06b6d4, 0xec4899, 0x8b5cf6, 0x334155, 0x10b981]
        : theme === 'Desert Outpost'
        ? [0xd97706, 0x65a30d, 0x0d9488, 0xc2410c, 0x78716c]
        : [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xf43f5e];
    const pantsMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
    );

    // 8 NPCs for smooth 60 FPS: 4 inside Market Plaza, 4 across sidewalks
    for (let i = 0; i < 8; i++) {
      const isMarketNpc = i < 4;
      const skinMat = trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: this.rng.pick(skinColors),
          roughness: 0.75,
        })
      );
      const shirtMat = trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: this.rng.pick(shirtColors),
          roughness: 0.7,
        })
      );

      const group = new THREE_MOD.Group();

      const torso = new THREE_MOD.Mesh(torsoGeo, shirtMat);
      torso.position.y = 0.92;
      torso.castShadow = false;
      group.add(torso);

      const head = new THREE_MOD.Mesh(headGeo, skinMat);
      head.position.y = 1.42;
      head.castShadow = false;
      group.add(head);

      const leftArm = new THREE_MOD.Mesh(limbGeo, shirtMat);
      leftArm.position.set(-0.33, 1.2, 0);
      leftArm.castShadow = false;
      group.add(leftArm);

      const rightArm = new THREE_MOD.Mesh(limbGeo, shirtMat);
      rightArm.position.set(0.33, 1.2, 0);
      rightArm.castShadow = false;
      group.add(rightArm);

      const leftLeg = new THREE_MOD.Mesh(limbGeo, pantsMat);
      leftLeg.position.set(-0.13, 0.58, 0);
      leftLeg.castShadow = false;
      group.add(leftLeg);

      const rightLeg = new THREE_MOD.Mesh(limbGeo, pantsMat);
      rightLeg.position.set(0.13, 0.58, 0);
      rightLeg.castShadow = false;
      group.add(rightLeg);

      const bodyHitMesh = new THREE_MOD.Mesh(bodyHitGeo, hitMat);
      bodyHitMesh.position.y = 0.62;
      bodyHitMesh.userData = { npcId: i, isHead: false };
      group.add(bodyHitMesh);

      const headHitMesh = new THREE_MOD.Mesh(headHitGeo, hitMat);
      headHitMesh.position.y = 1.43;
      headHitMesh.userData = { npcId: i, isHead: true };
      group.add(headHitMesh);

      const spawn = this.pickWalkablePoint(isMarketNpc);
      const wp = this.pickWalkablePoint(isMarketNpc);

      group.position.set(spawn.x, SIDEWALK_HEIGHT, spawn.z);
      this.root.add(group);

      this.npcs.push({
        id: i,
        group,
        bodyHitMesh,
        headHitMesh,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        x: spawn.x,
        z: spawn.z,
        yaw: 0,
        walkPhase: this.rng.range(0, Math.PI * 2),
        baseSpeed: this.rng.range(2.1, 3.1),
        panicTimer: 0,
        panicDirX: 0,
        panicDirZ: 1,
        waypointX: wp.x,
        waypointZ: wp.z,
        isMarketNpc,
        hp: 100,
        alive: true,
        respawnTimer: 0,
        fallProgress: 0,
        optimisticDeadTimer: 0,
      });
    }

    this.rebuildHitList();
  }

  private rebuildHitList() {
    this.hitMeshes.length = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.alive) {
        this.hitMeshes.push(npc.bodyHitMesh, npc.headHitMesh);
      }
    }
  }

  private isBlocked(x: number, z: number): boolean {
    if (Math.abs(x) > 97 || Math.abs(z) > 97) return true;
    const r = 0.45;
    for (let i = 0; i < this.buildingColliders.length; i++) {
      const b = this.buildingColliders[i];
      if (b.maxY < 0.3) continue;
      if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) {
        return true;
      }
    }
    return false;
  }

  private pickWalkablePoint(marketOnly: boolean, avoidX?: number, avoidZ?: number): { x: number; z: number } {
    for (let attempt = 0; attempt < 40; attempt++) {
      let x = 0;
      let z = 0;
      if (marketOnly) {
        x = this.rng.range(9, 37);
        z = this.rng.range(-37, -9);
      } else {
        const bx = this.rng.pick(BLOCK_CENTERS);
        const bz = this.rng.pick(BLOCK_CENTERS);
        const edge = 15.6;
        const side = this.rng.int(0, 3);
        const along = this.rng.range(-15.5, 15.5);
        if (side === 0) {
          x = bx + along;
          z = bz - edge;
        } else if (side === 1) {
          x = bx + along;
          z = bz + edge;
        } else if (side === 2) {
          x = bx - edge;
          z = bz + along;
        } else {
          x = bx + edge;
          z = bz + along;
        }
      }
      if (
        avoidX !== undefined &&
        avoidZ !== undefined &&
        attempt < 25 &&
        Math.hypot(x - avoidX, z - avoidZ) < 6.0
      ) {
        continue;
      }
      if (!this.isBlocked(x, z)) {
        return { x, z };
      }
    }
    return marketOnly ? { x: 18, z: -20 } : { x: -8, z: 8 };
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public setEnabled(enabled: boolean) {
    this.root.visible = enabled;
  }

  public getHitMeshes(): THREE.Mesh[] {
    return this.hitMeshes;
  }

  public triggerPanic(originX: number, originZ: number, radius: number) {
    const rSq = radius * radius;
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      const dx = npc.x - originX;
      const dz = npc.z - originZ;
      const distSq = dx * dx + dz * dz;
      if (distSq <= rSq) {
        const dist = Math.sqrt(distSq) || 1;
        npc.panicDirX = dx / dist;
        npc.panicDirZ = dz / dist;
        npc.panicTimer = 6.5;
      }
    }
  }

  public damageNpc(npcId: number, amount: number): boolean {
    const npc = this.npcs[npcId];
    if (!npc || !npc.alive) return false;
    npc.hp -= amount;
    if (npc.hp <= 0) {
      npc.hp = 0;
      npc.alive = false;
      npc.respawnTimer = 5.0;
      npc.fallProgress = 0;
      npc.optimisticDeadTimer = 1.0;
      npc.bodyHitMesh.visible = false;
      npc.headHitMesh.visible = false;
      this.rebuildHitList();
      return true;
    }
    npc.panicTimer = 7.0;
    return false;
  }

  public damageInRadius(originX: number, originY: number, originZ: number, radius: number, maxDmg: number) {
    const rSq = radius * radius;
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      const dx = npc.x - originX;
      const dy = SIDEWALK_HEIGHT + 0.9 - originY;
      const dz = npc.z - originZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq <= rSq) {
        const dist = Math.sqrt(distSq);
        const dmg = maxDmg * (1 - dist / (radius * 1.15));
        this.damageNpc(npc.id, Math.max(25, dmg));
      }
    }
    this.triggerPanic(originX, originZ, radius * 3.5);
  }

  private animateDeadNpc(npc: NpcEntity, dt: number) {
    npc.fallProgress = Math.min(1, npc.fallProgress + dt * 1.8);
    if (npc.fallProgress < 0.45) {
      const fallT = npc.fallProgress / 0.45;
      npc.group.rotation.x = fallT * (Math.PI / 2);
      npc.group.position.y = SIDEWALK_HEIGHT + (1 - fallT) * 0.05 + fallT * 0.16;
      npc.group.scale.setScalar(1);
      npc.group.visible = true;
    } else {
      npc.group.rotation.x = Math.PI / 2;
      const dissolveT = Math.max(0, 1 - (npc.fallProgress - 0.45) / 0.55);
      npc.group.scale.setScalar(Math.max(0.01, dissolveT));
      npc.group.visible = dissolveT > 0.03;
    }
  }

  public update(dt: number) {
    for (const npc of this.npcs) {
      if (!npc.alive) {
        this.animateDeadNpc(npc, dt);

        npc.respawnTimer -= dt;
        if (npc.respawnTimer <= 0) {
          const pt = this.pickWalkablePoint(npc.isMarketNpc, npc.x, npc.z);
          const wp = this.pickWalkablePoint(npc.isMarketNpc, pt.x, pt.z);
          npc.x = pt.x;
          npc.z = pt.z;
          npc.waypointX = wp.x;
          npc.waypointZ = wp.z;
          npc.hp = 100;
          npc.alive = true;
          npc.panicTimer = 0;
          npc.fallProgress = 0;
          npc.bodyHitMesh.visible = true;
          npc.headHitMesh.visible = true;
          npc.group.visible = true;
          npc.group.scale.setScalar(1);
          npc.group.rotation.x = 0;
          npc.group.position.set(npc.x, SIDEWALK_HEIGHT, npc.z);
          this.rebuildHitList();
        }
        continue;
      }

      let dirX = 0;
      let dirZ = 0;
      let speed = npc.baseSpeed;

      if (npc.panicTimer > 0) {
        npc.panicTimer = Math.max(0, npc.panicTimer - dt);
        dirX = npc.panicDirX;
        dirZ = npc.panicDirZ;
        speed = npc.baseSpeed * 2.35;
      } else {
        const dx = npc.waypointX - npc.x;
        const dz = npc.waypointZ - npc.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.2) {
          const wp = this.pickWalkablePoint(npc.isMarketNpc);
          npc.waypointX = wp.x;
          npc.waypointZ = wp.z;
        } else {
          dirX = dx / dist;
          dirZ = dz / dist;
        }
      }

      const nextX = npc.x + dirX * speed * dt;
      const nextZ = npc.z + dirZ * speed * dt;

      if (!this.isBlocked(nextX, npc.z)) {
        npc.x = nextX;
      } else if (npc.panicTimer > 0) {
        npc.panicDirX = -npc.panicDirX;
      } else {
        const wp = this.pickWalkablePoint(npc.isMarketNpc);
        npc.waypointX = wp.x;
        npc.waypointZ = wp.z;
      }

      if (!this.isBlocked(npc.x, nextZ)) {
        npc.z = nextZ;
      } else if (npc.panicTimer > 0) {
        npc.panicDirZ = -npc.panicDirZ;
      } else {
        const wp = this.pickWalkablePoint(npc.isMarketNpc);
        npc.waypointX = wp.x;
        npc.waypointZ = wp.z;
      }

      if (Math.abs(dirX) + Math.abs(dirZ) > 0.01) {
        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = ((targetYaw - npc.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        npc.yaw += diff * Math.min(1, dt * 9);
      }

      npc.walkPhase += dt * speed * 3.2;
      const swing = Math.sin(npc.walkPhase) * (npc.panicTimer > 0 ? 0.78 : 0.48);
      npc.leftLeg.rotation.x = swing;
      npc.rightLeg.rotation.x = -swing;
      npc.leftArm.rotation.x = -swing * 0.85;
      npc.rightArm.rotation.x = swing * 0.85;

      const bounce = Math.abs(Math.cos(npc.walkPhase)) * 0.05;
      npc.group.position.set(npc.x, SIDEWALK_HEIGHT + bounce, npc.z);
      npc.group.rotation.y = npc.yaw;
    }
  }

  public exportStates(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      out.push(
        Math.round(n.x * 100) / 100,
        Math.round(n.z * 100) / 100,
        Math.round(n.yaw * 100) / 100,
        n.alive ? 1 : 0,
        n.panicTimer > 0 ? 1 : 0
      );
    }
    return out;
  }

  public applyRemoteStates(states: number[], dt: number) {
    const count = Math.min(this.npcs.length, Math.floor(states.length / 5));
    const lerpAlpha = 1 - Math.exp(-12 * dt);
    let hitListDirty = false;

    for (let i = 0; i < count; i++) {
      const n = this.npcs[i];
      const tx = states[i * 5];
      const tz = states[i * 5 + 1];
      const tyaw = states[i * 5 + 2];
      const remoteAlive = states[i * 5 + 3] === 1;
      const panicking = states[i * 5 + 4] === 1;

      if (n.optimisticDeadTimer > 0) {
        n.optimisticDeadTimer = Math.max(0, n.optimisticDeadTimer - dt);
      }

      const wasAlive = n.alive;
      if (!remoteAlive && wasAlive) {
        n.alive = false;
        n.hp = 0;
        n.fallProgress = 0;
        n.bodyHitMesh.visible = false;
        n.headHitMesh.visible = false;
        hitListDirty = true;
      } else if (remoteAlive && !wasAlive && n.optimisticDeadTimer <= 0) {
        n.alive = true;
        n.hp = 100;
        n.fallProgress = 0;
        n.x = tx;
        n.z = tz;
        n.yaw = tyaw;
        n.bodyHitMesh.visible = true;
        n.headHitMesh.visible = true;
        n.group.visible = true;
        n.group.scale.setScalar(1);
        n.group.rotation.x = 0;
        hitListDirty = true;
      }

      if (!n.alive) {
        this.animateDeadNpc(n, dt);
        continue;
      }

      const moveDist = Math.hypot(tx - n.x, tz - n.z);
      n.x += (tx - n.x) * lerpAlpha;
      n.z += (tz - n.z) * lerpAlpha;

      let diff = ((tyaw - n.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      n.yaw += diff * lerpAlpha;

      const estSpeed = panicking ? 6.0 : moveDist > 0.02 ? 2.6 : 0;
      n.walkPhase += dt * Math.max(2.2, estSpeed) * 3.2;
      const swing = Math.sin(n.walkPhase) * (panicking ? 0.78 : 0.48);
      n.leftLeg.rotation.x = swing;
      n.rightLeg.rotation.x = -swing;
      n.leftArm.rotation.x = -swing * 0.85;
      n.rightArm.rotation.x = swing * 0.85;
      n.group.position.set(n.x, SIDEWALK_HEIGHT + Math.abs(Math.cos(n.walkPhase)) * 0.04, n.z);
      n.group.rotation.y = n.yaw;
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
