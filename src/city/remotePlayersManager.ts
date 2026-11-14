import type * as THREE from 'three';
import type { WeaponId } from './types';
import { createWeaponModel, type BuiltWeaponModel } from './weapons';

export interface RemotePlayerState {
  id: string;
  name: string;
  color: string;
  suitColor?: string;
  visorColor?: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  weaponId: WeaponId;
  isAds: boolean;
  hp: number;
  speed: number;
  emoteTime?: number;
  inVehicle?: boolean;
  flashlightOn?: boolean;
}

export interface SoldierRig {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  weaponAnchor: THREE.Group;
  flashlightGroup: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  activeWeaponModel: BuiltWeaponModel | null;
  weaponId: WeaponId;
  disposeMaterials: () => void;
}

interface RemoteSoldierVisual extends SoldierRig {
  id: string;
  name: string;
  color: string;
  suitColor: string;
  visorColor: string;
  hp: number;
  bodyHitMesh: THREE.Mesh;
  headHitMesh: THREE.Mesh;
  nametagSprite: THREE.Sprite;
  nametagCanvas: HTMLCanvasElement;
  nametagTexture: THREE.CanvasTexture;
  targetPos: THREE.Vector3;
  curPos: THREE.Vector3;
  targetYaw: number;
  curYaw: number;
  targetPitch: number;
  isAds: boolean;
  speed: number;
  emoteTime: number;
  inVehicle: boolean;
  flashlightOn: boolean;
  walkPhase: number;
  deathAnim: number;
  optimisticDeadLockTimer: number;
  lastTagKey: string;
}

export function applyEmoteAnimationToRig(rig: SoldierRig, emoteTime: number) {
  // emoteTime counts down from 1.8 to 0
  const elapsed = Math.max(0, Math.min(1.8, 1.8 - emoteTime));
  if (elapsed < 0.85) {
    // 360-degree victory backflip
    const t = elapsed / 0.85;
    rig.bodyRoot.position.y = Math.sin(t * Math.PI) * 1.35;
    rig.bodyRoot.rotation.x = -t * Math.PI * 2;
    rig.leftArmPivot.rotation.x = -Math.PI * 0.75;
    rig.rightArmPivot.rotation.x = -Math.PI * 0.75;
    rig.leftArmPivot.rotation.z = -0.35;
    rig.rightArmPivot.rotation.z = 0.35;
  } else {
    // Energetic victory wave
    const waveT = (elapsed - 0.85) * 10.5;
    rig.bodyRoot.position.y = Math.abs(Math.sin(waveT * 0.5)) * 0.14;
    rig.bodyRoot.rotation.x = 0;
    rig.leftArmPivot.rotation.x = -Math.PI * 0.85;
    rig.rightArmPivot.rotation.x = -Math.PI * 0.85;
    rig.leftArmPivot.rotation.z = -0.45 + Math.sin(waveT) * 0.35;
    rig.rightArmPivot.rotation.z = 0.45 - Math.sin(waveT) * 0.35;
  }
  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
}

export class RemotePlayersManager {
  private THREE: typeof import('three');
  private root: THREE.Group;
  private soldiers = new Map<string, RemoteSoldierVisual>();
  private hitMeshes: THREE.Mesh[] = [];
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];
  private hitMat: THREE.MeshBasicMaterial;
  private torsoGeo: THREE.BoxGeometry;
  private vestGeo: THREE.BoxGeometry;
  private headGeo: THREE.BoxGeometry;
  private helmetGeo: THREE.BoxGeometry;
  private visorGeo: THREE.BoxGeometry;
  private limbGeo: THREE.BoxGeometry;
  private bodyHitGeo: THREE.BoxGeometry;
  private headHitGeo: THREE.BoxGeometry;
  private flashlightBodyGeo: THREE.CylinderGeometry;
  private flashlightBeamGeo: THREE.ConeGeometry;
  private flashlightBodyMat: THREE.MeshStandardMaterial;
  private flashlightLensMat: THREE.MeshBasicMaterial;
  private flashlightBeamMat: THREE.MeshBasicMaterial;

  constructor(THREE_MOD: typeof import('three')) {
    this.THREE = THREE_MOD;
    this.root = new THREE_MOD.Group();
    this.root.name = 'RemotePlayersRoot';

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.sharedGeos.push(g);
      return g;
    };

    this.torsoGeo = trackGeo(new THREE_MOD.BoxGeometry(0.5, 0.64, 0.28));
    this.vestGeo = trackGeo(new THREE_MOD.BoxGeometry(0.54, 0.44, 0.32));
    this.headGeo = trackGeo(new THREE_MOD.BoxGeometry(0.32, 0.32, 0.32));
    this.helmetGeo = trackGeo(new THREE_MOD.BoxGeometry(0.37, 0.18, 0.37));
    this.visorGeo = trackGeo(new THREE_MOD.BoxGeometry(0.28, 0.1, 0.04));

    this.limbGeo = trackGeo(new THREE_MOD.BoxGeometry(0.16, 0.56, 0.16));
    this.limbGeo.translate(0, -0.28, 0);

    this.bodyHitGeo = trackGeo(new THREE_MOD.BoxGeometry(0.7, 1.24, 0.52));
    this.headHitGeo = trackGeo(new THREE_MOD.BoxGeometry(0.44, 0.44, 0.44));

    this.flashlightBodyGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.035, 0.03, 0.18, 8));
    this.flashlightBeamGeo = trackGeo(new THREE_MOD.ConeGeometry(1.5, 11.5, 12, 1, true));
    this.flashlightBeamGeo.translate(0, -5.75, 0);

    this.hitMat = new THREE_MOD.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.flashlightBodyMat = new THREE_MOD.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.6,
    });
    this.flashlightLensMat = new THREE_MOD.MeshBasicMaterial({
      color: 0xfff3c4,
    });
    this.flashlightBeamMat = new THREE_MOD.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: THREE_MOD.DoubleSide,
      blending: THREE_MOD.AdditiveBlending,
    });
    this.sharedMats.push(
      this.hitMat,
      this.flashlightBodyMat,
      this.flashlightLensMat,
      this.flashlightBeamMat
    );
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public getHitMeshes(): THREE.Mesh[] {
    return this.hitMeshes;
  }

  public getAliveTargets(): Array<{ id: string; x: number; y: number; z: number }> {
    const out: Array<{ id: string; x: number; y: number; z: number }> = [];
    for (const s of this.soldiers.values()) {
      if (s.hp > 0) {
        out.push({ id: s.id, x: s.curPos.x, y: s.curPos.y, z: s.curPos.z });
      }
    }
    return out;
  }

  public createStandaloneSoldierRig(
    suitColor: string,
    visorColor: string,
    weaponId: WeaponId
  ): SoldierRig {
    const group = new this.THREE.Group();
    const bodyRoot = new this.THREE.Group();
    group.add(bodyRoot);

    const armorMat = new this.THREE.MeshStandardMaterial({
      color: suitColor,
      roughness: 0.5,
      metalness: 0.28,
    });
    const darkMat = new this.THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
    });
    const skinMat = new this.THREE.MeshStandardMaterial({
      color: 0xe0ac69,
      roughness: 0.75,
    });
    const visorMat = new this.THREE.MeshStandardMaterial({
      color: visorColor,
      emissive: visorColor,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });

    const torso = new this.THREE.Mesh(this.torsoGeo, armorMat);
    torso.position.y = 0.92;
    torso.castShadow = false;
    bodyRoot.add(torso);

    const vest = new this.THREE.Mesh(this.vestGeo, darkMat);
    vest.position.y = 0.96;
    vest.castShadow = false;
    bodyRoot.add(vest);

    const headGroup = new this.THREE.Group();
    headGroup.position.y = 1.42;

    const head = new this.THREE.Mesh(this.headGeo, skinMat);
    head.castShadow = false;
    headGroup.add(head);

    const helmet = new this.THREE.Mesh(this.helmetGeo, armorMat);
    helmet.position.y = 0.11;
    helmet.castShadow = false;
    headGroup.add(helmet);

    const visor = new this.THREE.Mesh(this.visorGeo, visorMat);
    visor.position.set(0, 0.04, 0.16);
    headGroup.add(visor);
    bodyRoot.add(headGroup);

    const leftArmPivot = new this.THREE.Group();
    leftArmPivot.position.set(-0.35, 1.2, 0);
    const leftArmMesh = new this.THREE.Mesh(this.limbGeo, armorMat);
    leftArmMesh.castShadow = false;
    leftArmPivot.add(leftArmMesh);
    bodyRoot.add(leftArmPivot);

    const rightArmPivot = new this.THREE.Group();
    rightArmPivot.position.set(0.35, 1.18, 0);
    const rightArm = new this.THREE.Mesh(this.limbGeo, armorMat);
    rightArm.rotation.x = -Math.PI / 2.4;
    rightArm.castShadow = false;
    rightArmPivot.add(rightArm);

    const weaponAnchor = new this.THREE.Group();
    weaponAnchor.position.set(-0.08, -0.05, 0.44);
    rightArmPivot.add(weaponAnchor);

    const flashlightGroup = new this.THREE.Group();
    flashlightGroup.position.set(-0.24, 1.24, 0.24);
    const flBody = new this.THREE.Mesh(this.flashlightBodyGeo, this.flashlightBodyMat);
    flBody.rotation.x = Math.PI / 2;
    const flLens = new this.THREE.Mesh(this.flashlightBodyGeo, this.flashlightLensMat);
    flLens.rotation.x = Math.PI / 2;
    flLens.scale.set(0.85, 0.12, 0.85);
    flLens.position.z = 0.095;
    const flBeam = new this.THREE.Mesh(this.flashlightBeamGeo, this.flashlightBeamMat);
    flBeam.rotation.x = -Math.PI / 2;
    flBeam.position.z = 0.12;
    flashlightGroup.add(flBody, flLens, flBeam);
    flashlightGroup.visible = false;
    bodyRoot.add(flashlightGroup);

    bodyRoot.add(rightArmPivot);

    const leftLeg = new this.THREE.Mesh(this.limbGeo, darkMat);
    leftLeg.position.set(-0.14, 0.58, 0);
    leftLeg.castShadow = false;
    bodyRoot.add(leftLeg);

    const rightLeg = new this.THREE.Mesh(this.limbGeo, darkMat);
    rightLeg.position.set(0.14, 0.58, 0);
    rightLeg.castShadow = false;
    bodyRoot.add(rightLeg);

    const rig: SoldierRig = {
      group,
      bodyRoot,
      headGroup,
      leftArmPivot,
      rightArmPivot,
      leftLeg,
      rightLeg,
      weaponAnchor,
      flashlightGroup,
      armorMat,
      visorMat,
      activeWeaponModel: null,
      weaponId,
      disposeMaterials: () => {
        armorMat.dispose();
        darkMat.dispose();
        skinMat.dispose();
        visorMat.dispose();
        rig.activeWeaponModel?.dispose();
      },
    };
    this.equipRigWeapon(rig, weaponId);
    return rig;
  }

  public equipRigWeapon(rig: SoldierRig, weaponId: WeaponId) {
    if (rig.activeWeaponModel) {
      rig.weaponAnchor.remove(rig.activeWeaponModel.group);
      rig.activeWeaponModel.dispose();
      rig.activeWeaponModel = null;
    }
    const built = createWeaponModel(this.THREE, weaponId, false);
    built.group.rotation.y = Math.PI;
    built.group.scale.setScalar(0.95);
    rig.weaponAnchor.add(built.group);
    rig.activeWeaponModel = built;
    rig.weaponId = weaponId;
  }

  private rebuildHitList() {
    this.hitMeshes.length = 0;
    for (const s of this.soldiers.values()) {
      if (s.hp > 0 && !s.inVehicle) {
        this.hitMeshes.push(s.bodyHitMesh, s.headHitMesh);
      }
    }
  }

  private drawNametag(s: RemoteSoldierVisual) {
    const key = `${s.name}|${Math.round(s.hp)}|${s.suitColor}`;
    if (s.lastTagKey === key) return;
    s.lastTagKey = key;

    const ctx = s.nametagCanvas.getContext('2d');
    if (!ctx) return;
    const w = s.nametagCanvas.width;
    const h = s.nametagCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 15, 28, 0.82)';
    ctx.beginPath();
    ctx.roundRect(8, 6, w - 16, h - 12, 12);
    ctx.fill();

    ctx.strokeStyle = s.suitColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.name.slice(0, 14), w / 2, 28);

    const barW = w - 48;
    const barX = 24;
    const barY = 48;
    const barH = 11;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(barX, barY, barW, barH);

    const pct = Math.max(0, Math.min(1, s.hp / 100));
    ctx.fillStyle = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(barX, barY, barW * pct, barH);

    s.nametagTexture.needsUpdate = true;
  }

  private createSoldier(state: RemotePlayerState): RemoteSoldierVisual {
    const suitColor = state.suitColor || state.color;
    const visorColor = state.visorColor || '#38bdf8';
    const rig = this.createStandaloneSoldierRig(suitColor, visorColor, state.weaponId);

    const bodyHitMesh = new this.THREE.Mesh(this.bodyHitGeo, this.hitMat);
    bodyHitMesh.position.y = 0.62;
    bodyHitMesh.userData = { peerId: state.id, isHead: false };
    rig.group.add(bodyHitMesh);

    const headHitMesh = new this.THREE.Mesh(this.headHitGeo, this.hitMat);
    headHitMesh.position.y = 1.44;
    headHitMesh.userData = { peerId: state.id, isHead: true };
    rig.group.add(headHitMesh);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 72;
    const texture = new this.THREE.CanvasTexture(canvas);
    texture.colorSpace = this.THREE.SRGBColorSpace;
    const spriteMat = new this.THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
    });
    const nametagSprite = new this.THREE.Sprite(spriteMat);
    nametagSprite.position.set(0, 2.15, 0);
    nametagSprite.scale.set(1.85, 0.52, 1);
    rig.group.add(nametagSprite);

    rig.group.position.set(state.x, state.y, state.z);
    this.root.add(rig.group);

    const soldier: RemoteSoldierVisual = {
      ...rig,
      id: state.id,
      name: state.name,
      color: state.color,
      suitColor,
      visorColor,
      hp: state.hp,
      bodyHitMesh,
      headHitMesh,
      nametagSprite,
      nametagCanvas: canvas,
      nametagTexture: texture,
      targetPos: new this.THREE.Vector3(state.x, state.y, state.z),
      curPos: new this.THREE.Vector3(state.x, state.y, state.z),
      targetYaw: state.yaw,
      curYaw: state.yaw,
      targetPitch: state.pitch,
      isAds: state.isAds,
      speed: state.speed,
      emoteTime: state.emoteTime ?? 0,
      inVehicle: Boolean(state.inVehicle),
      flashlightOn: Boolean(state.flashlightOn),
      walkPhase: 0,
      deathAnim: state.hp <= 0 ? 1 : 0,
      optimisticDeadLockTimer: 0,
      lastTagKey: '',
    };

    rig.flashlightGroup.visible = soldier.flashlightOn;

    this.drawNametag(soldier);
    if (state.hp <= 0 || soldier.inVehicle) {
      rig.group.visible = false;
      nametagSprite.visible = false;
      bodyHitMesh.visible = false;
      headHitMesh.visible = false;
    }
    return soldier;
  }

  public applyLocalDamagePreview(peerId: string, damage: number): { killed: boolean; targetName: string } {
    const s = this.soldiers.get(peerId);
    if (!s || s.hp <= 0) return { killed: false, targetName: s?.name ?? 'Player' };
    s.hp = Math.max(0, s.hp - Math.round(damage));
    this.drawNametag(s);
    if (s.hp <= 0) {
      s.deathAnim = 0;
      s.optimisticDeadLockTimer = 1.25;
      s.bodyHitMesh.visible = false;
      s.headHitMesh.visible = false;
      this.rebuildHitList();
      return { killed: true, targetName: s.name };
    }
    return { killed: false, targetName: s.name };
  }

  public syncPlayers(states: RemotePlayerState[]) {
    const incomingIds = new Set<string>();
    let hitListChanged = false;

    for (const st of states) {
      incomingIds.add(st.id);
      let s = this.soldiers.get(st.id);
      if (!s) {
        s = this.createSoldier(st);
        this.soldiers.set(st.id, s);
        hitListChanged = true;
      } else {
        s.name = st.name;
        s.color = st.color;

        const nextSuit = st.suitColor || st.color;
        if (s.suitColor !== nextSuit) {
          s.suitColor = nextSuit;
          s.armorMat.color.set(nextSuit);
        }
        const nextVisor = st.visorColor || '#38bdf8';
        if (s.visorColor !== nextVisor) {
          s.visorColor = nextVisor;
          s.visorMat.color.set(nextVisor);
          s.visorMat.emissive.set(nextVisor);
        }

        const nextInVeh = Boolean(st.inVehicle);
        if (s.inVehicle !== nextInVeh) {
          s.inVehicle = nextInVeh;
          hitListChanged = true;
        }

        const ignoreStaleRevive = s.hp <= 0 && st.hp > 0 && s.optimisticDeadLockTimer > 0;
        if (!ignoreStaleRevive && s.hp !== st.hp) {
          const wasAlive = s.hp > 0;
          s.hp = st.hp;
          const nowAlive = st.hp > 0;
          if (wasAlive && !nowAlive) {
            s.deathAnim = 0;
            s.bodyHitMesh.visible = false;
            s.headHitMesh.visible = false;
            hitListChanged = true;
          } else if (!wasAlive && nowAlive) {
            s.deathAnim = 0;
            s.curPos.set(st.x, st.y, st.z);
            s.curYaw = st.yaw;
            s.group.visible = !s.inVehicle;
            s.group.scale.setScalar(1);
            s.group.rotation.x = 0;
            s.nametagSprite.visible = !s.inVehicle;
            s.bodyHitMesh.visible = !s.inVehicle;
            s.headHitMesh.visible = !s.inVehicle;
            hitListChanged = true;
          }
        }

        s.targetPos.set(st.x, st.y, st.z);
        s.targetYaw = st.yaw;
        s.targetPitch = st.pitch;
        s.isAds = st.isAds;
        s.speed = st.speed;
        s.emoteTime = st.emoteTime ?? 0;
        s.flashlightOn = Boolean(st.flashlightOn);
        s.flashlightGroup.visible = s.flashlightOn;
        if (s.weaponId !== st.weaponId) {
          this.equipRigWeapon(s, st.weaponId);
        }
        this.drawNametag(s);
      }
    }

    for (const [id, s] of this.soldiers.entries()) {
      if (!incomingIds.has(id)) {
        this.disposeSoldier(s);
        this.soldiers.delete(id);
        hitListChanged = true;
      }
    }

    if (hitListChanged) {
      this.rebuildHitList();
    }
  }

  public getPlayerMuzzleWorld(peerId: string, out: THREE.Vector3): boolean {
    const s = this.soldiers.get(peerId);
    if (!s || !s.activeWeaponModel) return false;
    s.activeWeaponModel.muzzleAnchor.getWorldPosition(out);
    return true;
  }

  public update(dt: number) {
    const alpha = 1 - Math.exp(-14 * dt);
    for (const s of this.soldiers.values()) {
      if (s.optimisticDeadLockTimer > 0) {
        s.optimisticDeadLockTimer = Math.max(0, s.optimisticDeadLockTimer - dt);
      }

      if (s.hp <= 0) {
        s.deathAnim = Math.min(1, s.deathAnim + dt * 1.8);
        if (s.deathAnim < 0.45) {
          const fallT = s.deathAnim / 0.45;
          s.group.rotation.x = fallT * (Math.PI / 2);
          s.group.scale.setScalar(1);
          s.group.visible = true;
        } else {
          s.group.rotation.x = Math.PI / 2;
          const dissolveT = Math.max(0, 1 - (s.deathAnim - 0.45) / 0.55);
          s.group.scale.setScalar(Math.max(0.01, dissolveT));
          s.group.visible = dissolveT > 0.03;
        }
        s.nametagSprite.visible = false;
        s.bodyHitMesh.visible = false;
        s.headHitMesh.visible = false;
        continue;
      }

      s.curPos.lerp(s.targetPos, alpha);

      let diff = ((s.targetYaw - s.curYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      s.curYaw += diff * alpha;

      if (s.inVehicle) {
        s.group.visible = false;
        s.nametagSprite.visible = false;
        s.bodyHitMesh.visible = false;
        s.headHitMesh.visible = false;
        continue;
      }

      s.group.position.copy(s.curPos);
      s.group.rotation.y = s.curYaw + Math.PI;
      s.group.rotation.x = 0;
      s.group.scale.setScalar(1);
      s.group.visible = true;
      s.nametagSprite.visible = true;
      s.bodyHitMesh.visible = true;
      s.headHitMesh.visible = true;

      if (s.emoteTime > 0) {
        s.emoteTime = Math.max(0, s.emoteTime - dt);
        applyEmoteAnimationToRig(s, s.emoteTime);
        continue;
      }

      s.bodyRoot.position.y = 0;
      s.bodyRoot.rotation.x = 0;
      s.leftArmPivot.rotation.z = 0;
      s.rightArmPivot.rotation.z = 0;
      s.headGroup.rotation.x = -s.targetPitch * 0.65;
      s.rightArmPivot.rotation.x = -s.targetPitch * 0.7;
      s.flashlightGroup.rotation.x = s.targetPitch * 0.7;
      s.weaponAnchor.position.x = s.isAds ? -0.22 : -0.08;

      if (s.speed > 0.35) {
        s.walkPhase += dt * Math.min(18, s.speed) * 1.15;
        const swing = Math.sin(s.walkPhase) * 0.65;
        s.leftLeg.rotation.x = swing;
        s.rightLeg.rotation.x = -swing;
        s.leftArmPivot.rotation.x = -swing * 0.8;
      } else {
        s.leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        s.rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        s.leftArmPivot.rotation.x *= Math.max(0, 1 - dt * 10);
      }
    }
  }

  private disposeSoldier(s: RemoteSoldierVisual) {
    this.root.remove(s.group);
    s.disposeMaterials();
    s.nametagTexture.dispose();
    (s.nametagSprite.material as THREE.Material).dispose();
  }

  public dispose() {
    for (const s of this.soldiers.values()) {
      this.disposeSoldier(s);
    }
    this.soldiers.clear();
    this.hitMeshes.length = 0;
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
