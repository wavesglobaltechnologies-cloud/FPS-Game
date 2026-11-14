import type * as THREE from 'three';
import type { AirdropManager } from './airdropManager';
import type { GlooWallManager } from './glooWallManager';
import type { NpcManager } from './npcManager';
import type { RemotePlayersManager } from './remotePlayersManager';
import type { ProceduralSoundEngine } from './soundEngine';
import type {
  AABB,
  ExplosiveBarrelData,
  GameMode,
  LoadoutConfig,
  PrimaryWeaponId,
  RampCollider,
  SupplyStationData,
  WeaponId,
} from './types';
import { createWeaponModel, WEAPONS, type BuiltWeaponModel } from './weapons';
import type { ZombieManager } from './zombieManager';

export interface WeaponSlotHud {
  id: WeaponId;
  name: string;
  shortName: string;
  magAmmo: number;
  reserveAmmo: number;
}

export interface CombatHudSnapshot {
  health: number;
  respawnSeconds: number;
  kills: number;
  activeSlot: 0 | 1 | 2;
  activeWeaponId: WeaponId;
  activeWeaponName: string;
  slots: [WeaponSlotHud, WeaponSlotHud, WeaponSlotHud];
  grenades: number;
  glooCharges: number;
  glooMaxCharges: number;
  isReloading: boolean;
  isAds: boolean;
  adsAlpha: number;
  isSniperScoped: boolean;
  hitmarker: 'none' | 'body' | 'head';
  nearSupplyStation: boolean;
  pickupNotice: string | null;
  emoteActive: boolean;
}

export interface CombatNetworkHooks {
  getLocalName: () => string;
  isAuthoritativeHost: () => boolean;
  onShotFx: (
    start: [number, number, number],
    end: [number, number, number],
    weaponId: WeaponId
  ) => void;
  onGrenadeFx: (pos: [number, number, number], vel: [number, number, number]) => void;
  onRocketFx: (start: [number, number, number], dir: [number, number, number]) => void;
  onGlooWall: (id: string, x: number, y: number, z: number, yaw: number) => void;
  onAirdropClaim: (id: number, playerName: string) => void;
  onBarrelHit: (barrelId: number) => void;
  onNpcHit: (npcId: number, damage: number) => void;
  onZombieHit?: (zombieId: number, damage: number) => void;
  onPlayerHit: (targetId: string, damage: number, weaponName: string, headshot: boolean) => void;
  onKillFeed: (killer: string, victim: string, weapon: string, headshot: boolean) => void;
}

interface WeaponSlotRuntime {
  id: WeaponId;
  magAmmo: number;
  reserveAmmo: number;
}

interface BulletTracer {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ActiveGrenade {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  dealsLocalDamage: boolean;
}

interface ActiveRocket {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  dealsLocalDamage: boolean;
}

interface ExplosionParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
}

const MAX_GRENADES = 3;
const MAX_GLOO_CHARGES = 3;
const GLOO_REGEN_SEC = 12.0;
const RESPAWN_DELAY = 5.0;

function intersectRayAABB(
  ox: number,
  oy: number,
  oz: number,
  invDx: number,
  invDy: number,
  invDz: number,
  maxDist: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number
): number {
  const tx1 = (minX - ox) * invDx;
  const tx2 = (maxX - ox) * invDx;
  let tmin = Math.min(tx1, tx2);
  let tmax = Math.max(tx1, tx2);

  const ty1 = (minY - oy) * invDy;
  const ty2 = (maxY - oy) * invDy;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  const tz1 = (minZ - oz) * invDz;
  const tz2 = (maxZ - oz) * invDz;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  if (tmax >= Math.max(0.35, tmin) && tmin <= maxDist) {
    return tmin >= 0.35 ? tmin : tmax;
  }
  return Infinity;
}

export class CombatSystem {
  private THREE: typeof import('three');
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sound: ProceduralSoundEngine;
  private onPlayerRespawn: (randomSpawn: boolean) => void;
  private netHooks: CombatNetworkHooks | null = null;

  private riflePivot: THREE.Group;
  private activeModel: BuiltWeaponModel | null = null;
  private magOrigY = 0;
  private muzzleFlashTimer = 0;

  private recoilOffset = 0;
  private recoilPitch = 0;
  private swayTime = 0;
  private adsAlpha = 0;
  private sprintAlpha = 0;
  private drawTimer = 0;
  private reloadTimer = 0;

  private fxRoot: THREE.Group;
  private tracers: BulletTracer[] = [];
  private grenades: ActiveGrenade[] = [];
  private rockets: ActiveRocket[] = [];
  private particles: ExplosionParticle[] = [];
  private explosionLight: THREE.PointLight;
  private explosionLightTimer = 0;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private cachedMats = new Map<number, THREE.MeshBasicMaterial>();
  private tracerGeo: THREE.CylinderGeometry;
  private particleGeo: THREE.BoxGeometry;
  private grenadeBodyGeo: THREE.CylinderGeometry;
  private grenadeCapGeo: THREE.BoxGeometry;
  private rocketBodyGeo: THREE.CylinderGeometry;
  private rocketTipGeo: THREE.ConeGeometry;
  private grenadeMat: THREE.MeshStandardMaterial;
  private grenadePinMat: THREE.MeshStandardMaterial;
  private rocketMat: THREE.MeshStandardMaterial;
  private rocketFlameMat: THREE.MeshBasicMaterial;

  private health = 100;
  private respawnTimer = 0;
  private localKills = 0;
  private basePrimary1: PrimaryWeaponId = 'assault';
  private slots: [WeaponSlotRuntime, WeaponSlotRuntime, WeaponSlotRuntime];
  private activeSlot: 0 | 1 | 2 = 0;
  private grenadesLeft = MAX_GRENADES;
  private glooCharges = MAX_GLOO_CHARGES;
  private glooRegenTimer = 0;
  private glooSeq = 1;
  private emoteTimer = 0;

  private fireCooldown = 0;
  private isMouseDown = false;
  private triggerJustPressed = false;
  private isAds = false;
  private screenShake = 0;
  private hitmarkerState: 'none' | 'body' | 'head' = 'none';
  private hitmarkerTimer = 0;
  private nearSupplyStation = false;
  private pickupNotice: string | null = null;
  private pickupNoticeTimer = 0;
  private cityLifeEnabled = true;

  private raycaster: THREE.Raycaster;
  private _muzzleWorld: THREE.Vector3;
  private _hitPoint: THREE.Vector3;
  private _dir: THREE.Vector3;
  private _camRight: THREE.Vector3;
  private _camUp: THREE.Vector3;
  private _up: THREE.Vector3;
  private _zAxis: THREE.Vector3;
  private _tmpPos: THREE.Vector3;
  private _quat: THREE.Quaternion;
  private _pelletDir: THREE.Vector3;
  private _actorTargets: THREE.Object3D[] = [];

  private colliders: AABB[] = [];
  private ramps: RampCollider[] = [];
  private barrels: ExplosiveBarrelData[] = [];
  private supplyStations: SupplyStationData[] = [];
  private npcManager: NpcManager | null = null;
  private zombieManager: ZombieManager | null = null;
  private gameMode: GameMode = 'sandbox';
  private trafficColliders: AABB[] = [];
  private remotePlayers: RemotePlayersManager | null = null;
  private glooWalls: GlooWallManager | null = null;
  private airdrops: AirdropManager | null = null;

  constructor(
    THREE_MOD: typeof import('three'),
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sound: ProceduralSoundEngine,
    onPlayerRespawn: (randomSpawn: boolean) => void,
    initialLoadout: LoadoutConfig = { primary1: 'assault', primary2: 'sniper' }
  ) {
    this.THREE = THREE_MOD;
    this.scene = scene;
    this.camera = camera;
    this.sound = sound;
    this.onPlayerRespawn = onPlayerRespawn;
    this.basePrimary1 = initialLoadout.primary1;

    this.raycaster = new THREE_MOD.Raycaster();
    this.raycaster.far = 260;
    this._muzzleWorld = new THREE_MOD.Vector3();
    this._hitPoint = new THREE_MOD.Vector3();
    this._dir = new THREE_MOD.Vector3();
    this._camRight = new THREE_MOD.Vector3();
    this._camUp = new THREE_MOD.Vector3();
    this._up = new THREE_MOD.Vector3(0, 1, 0);
    this._zAxis = new THREE_MOD.Vector3(0, 0, 1);
    this._tmpPos = new THREE_MOD.Vector3();
    this._quat = new THREE_MOD.Quaternion();
    this._pelletDir = new THREE_MOD.Vector3();

    this.fxRoot = new THREE_MOD.Group();
    this.fxRoot.name = 'CombatFxRoot';
    this.scene.add(this.fxRoot);

    this.explosionLight = new THREE_MOD.PointLight(0xff7a1a, 0, 38, 1.5);
    this.fxRoot.add(this.explosionLight);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    this.tracerGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.022, 0.022, 1, 5));
    this.particleGeo = trackGeo(new THREE_MOD.BoxGeometry(0.45, 0.45, 0.45));
    this.grenadeBodyGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.11, 0.11, 0.28, 8));
    this.grenadeCapGeo = trackGeo(new THREE_MOD.BoxGeometry(0.08, 0.08, 0.14));
    this.rocketBodyGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.075, 0.075, 0.52, 8));
    this.rocketTipGeo = trackGeo(new THREE_MOD.ConeGeometry(0.105, 0.24, 8));

    this.grenadeMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.55, metalness: 0.35 })
    );
    this.grenadePinMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 1.5,
      })
    );
    this.rocketMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 })
    );
    this.rocketFlameMat = trackMat(
      new THREE_MOD.MeshBasicMaterial({ color: 0xff9900 })
    );

    this.riflePivot = new THREE_MOD.Group();
    this.camera.add(this.riflePivot);

    this.slots = [
      this.makeSlotRuntime(initialLoadout.primary1),
      this.makeSlotRuntime(initialLoadout.primary2),
      this.makeSlotRuntime('pistol'),
    ];
    this.buildActiveViewmodel();
  }

  private getPooledBasicMat(colorHex: number): THREE.MeshBasicMaterial {
    let mat = this.cachedMats.get(colorHex);
    if (!mat) {
      mat = new this.THREE.MeshBasicMaterial({ color: colorHex });
      this.cachedMats.set(colorHex, mat);
      this.materials.push(mat);
    }
    return mat;
  }

  private makeSlotRuntime(id: WeaponId): WeaponSlotRuntime {
    const spec = WEAPONS[id];
    return {
      id,
      magAmmo: spec.magSize,
      reserveAmmo: spec.reserveMax,
    };
  }

  private buildActiveViewmodel() {
    if (this.activeModel) {
      this.riflePivot.remove(this.activeModel.group);
      this.activeModel.dispose();
      this.activeModel = null;
    }
    const slot = this.slots[this.activeSlot];
    const built = createWeaponModel(this.THREE, slot.id, true);
    this.riflePivot.add(built.group);
    this.activeModel = built;
    this.magOrigY = built.magMesh.position.y;
    this.muzzleFlashTimer = 0;
    built.muzzleFlashGroup.visible = false;
  }

  public setNetworkHooks(hooks: CombatNetworkHooks) {
    this.netHooks = hooks;
  }

  public setCityLifeEnabled(enabled: boolean) {
    this.cityLifeEnabled = enabled;
  }

  public setGameMode(mode: GameMode) {
    this.gameMode = mode;
  }

  public setZombieManager(zm: ZombieManager | null) {
    this.zombieManager = zm;
  }

  public setWorldContext(
    colliders: AABB[],
    ramps: RampCollider[],
    barrels: ExplosiveBarrelData[],
    supplyStations: SupplyStationData[],
    npcManager: NpcManager,
    trafficColliders: AABB[],
    remotePlayers: RemotePlayersManager | null,
    glooWalls: GlooWallManager | null,
    airdrops: AirdropManager | null
  ) {
    this.colliders = colliders;
    this.ramps = ramps;
    this.barrels = barrels;
    this.supplyStations = supplyStations;
    this.npcManager = npcManager;
    this.trafficColliders = trafficColliders;
    this.remotePlayers = remotePlayers;
    this.glooWalls = glooWalls;
    this.airdrops = airdrops;

    for (const t of this.tracers) this.fxRoot.remove(t.mesh);
    this.tracers.length = 0;
    for (const g of this.grenades) this.fxRoot.remove(g.group);
    this.grenades.length = 0;
    for (const r of this.rockets) this.fxRoot.remove(r.group);
    this.rockets.length = 0;
    for (const p of this.particles) this.fxRoot.remove(p.mesh);
    this.particles.length = 0;
  }

  public setLoadout(loadout: LoadoutConfig) {
    this.basePrimary1 = loadout.primary1;
    const activeBefore = this.slots[this.activeSlot].id;
    if (this.slots[0].id !== loadout.primary1 && this.slots[0].id !== 'rpg') {
      this.slots[0] = this.makeSlotRuntime(loadout.primary1);
    }
    if (this.slots[1].id !== loadout.primary2) {
      this.slots[1] = this.makeSlotRuntime(loadout.primary2);
    }
    if (this.slots[this.activeSlot].id !== activeBefore) {
      this.reloadTimer = 0;
      this.drawTimer = WEAPONS[this.slots[this.activeSlot].id].drawDuration;
      this.buildActiveViewmodel();
    }
  }

  public switchSlot(slotIndex: 0 | 1 | 2) {
    if (slotIndex === this.activeSlot || this.respawnTimer > 0) return;
    this.activeSlot = slotIndex;
    this.reloadTimer = 0;
    this.isMouseDown = false;
    this.triggerJustPressed = false;
    this.drawTimer = WEAPONS[this.slots[slotIndex].id].drawDuration;
    this.buildActiveViewmodel();
    this.sound.playSwitchWeapon();
  }

  public cycleSlot(delta: number) {
    const dir = delta > 0 ? 1 : -1;
    const next = ((this.activeSlot + dir + 3) % 3) as 0 | 1 | 2;
    this.switchSlot(next);
  }

  public getActiveWeaponId(): WeaponId {
    return this.slots[this.activeSlot].id;
  }

  public getIsAds(): boolean {
    return this.isAds;
  }

  public getHealth(): number {
    return this.health;
  }

  public isEliminated(): boolean {
    return this.respawnTimer > 0;
  }

  public getEmoteTimer(): number {
    return this.emoteTimer;
  }

  public triggerEmote(isDriving: boolean) {
    if (this.respawnTimer > 0 || isDriving) return;
    this.emoteTimer = 1.8;
    this.isAds = false;
    this.isMouseDown = false;
    this.sound.playEmoteChime();
  }

  public setAds(aiming: boolean) {
    this.isAds = this.respawnTimer > 0 ? false : aiming;
  }

  public toggleAds() {
    if (this.respawnTimer > 0) return;
    this.isAds = !this.isAds;
  }

  public getDesiredFov(isSprinting: boolean, verticalVel: number): number {
    const spec = WEAPONS[this.slots[this.activeSlot].id];
    const baseFov = isSprinting || verticalVel > 14 ? 81 : 75;
    return this.THREE.MathUtils.lerp(baseFov, spec.adsFov, this.adsAlpha);
  }

  public resetStats() {
    this.health = 100;
    this.respawnTimer = 0;
    this.slots[0] = this.makeSlotRuntime(this.basePrimary1);
    this.slots[1] = this.makeSlotRuntime(this.slots[1].id);
    this.slots[2] = this.makeSlotRuntime('pistol');
    this.grenadesLeft = MAX_GRENADES;
    this.glooCharges = MAX_GLOO_CHARGES;
    this.glooRegenTimer = 0;
    this.emoteTimer = 0;
    this.reloadTimer = 0;
    this.drawTimer = 0;
    this.isMouseDown = false;
    this.triggerJustPressed = false;
    this.isAds = false;
    this.adsAlpha = 0;
    this.buildActiveViewmodel();
    this.riflePivot.visible = true;
  }

  public setMouseDown(down: boolean) {
    if (down && !this.isMouseDown) {
      this.triggerJustPressed = true;
    }
    this.isMouseDown = down;
  }

  public startReload() {
    if (this.respawnTimer > 0 || this.reloadTimer > 0) return;
    const slot = this.slots[this.activeSlot];
    const spec = WEAPONS[slot.id];
    if (slot.magAmmo >= spec.magSize) return;
    if (Number.isFinite(slot.reserveAmmo) && slot.reserveAmmo <= 0) return;
    this.reloadTimer = spec.reloadDuration;
    this.sound.playReload();
  }

  public deployGlooWall(standingPos: THREE.Vector3, standingYaw: number) {
    if (this.respawnTimer > 0 || !this.glooWalls) return;
    if (this.glooCharges <= 0) {
      this.pickupNotice = 'Gloo Wall recharging...';
      this.pickupNoticeTimer = 1.4;
      return;
    }

    this.glooCharges -= 1;
    const fx = -Math.sin(standingYaw);
    const fz = -Math.cos(standingYaw);
    const sx = Math.max(-96, Math.min(96, standingPos.x + fx * 3.1));
    const sz = Math.max(-96, Math.min(96, standingPos.z + fz * 3.1));
    const sy = Math.max(0, standingPos.y - 1.65);

    const id = `${this.netHooks?.getLocalName() ?? 'p'}-${Date.now()}-${this.glooSeq++}`;
    this.glooWalls.spawnShield(id, sx, sy, sz, standingYaw);
    this.sound.playGlooDeploy();
    this.netHooks?.onGlooWall(id, sx, sy, sz, standingYaw);
    this.pickupNotice = `Gloo Wall Deployed (${this.glooCharges}/${MAX_GLOO_CHARGES} left)`;
    this.pickupNoticeTimer = 1.6;
  }

  public equipRpgFromAirdrop() {
    this.slots[0] = this.makeSlotRuntime('rpg');
    this.activeSlot = 0;
    this.reloadTimer = 0;
    this.drawTimer = WEAPONS.rpg.drawDuration;
    this.buildActiveViewmodel();
    this.sound.playAirdropChime();
    this.pickupNotice = 'GOLDEN AIRDROP: Heavy RPG-7 Equipped!';
    this.pickupNoticeTimer = 3.2;
  }

  public throwGrenade() {
    if (this.respawnTimer > 0 || this.grenadesLeft <= 0) return;
    this.grenadesLeft -= 1;
    this.sound.playGrenadePinThrow();

    this.camera.getWorldDirection(this._dir);
    const startPos = this.camera.position.clone().addScaledVector(this._dir, 0.9);
    startPos.y -= 0.15;

    const vel = this._dir.clone().multiplyScalar(22);
    vel.y += 5.5;

    this.spawnGrenadeInternal(startPos, vel, true);
    this.netHooks?.onGrenadeFx(
      [startPos.x, startPos.y, startPos.z],
      [vel.x, vel.y, vel.z]
    );
  }

  public spawnRemoteGrenade(
    posArr: [number, number, number],
    velArr: [number, number, number]
  ) {
    this.sound.playGrenadePinThrow();
    this.spawnGrenadeInternal(
      new this.THREE.Vector3(posArr[0], posArr[1], posArr[2]),
      new this.THREE.Vector3(velArr[0], velArr[1], velArr[2]),
      false
    );
  }

  public spawnRemoteRocket(
    startArr: [number, number, number],
    dirArr: [number, number, number]
  ) {
    const start = new this.THREE.Vector3(startArr[0], startArr[1], startArr[2]);
    const dir = new this.THREE.Vector3(dirArr[0], dirArr[1], dirArr[2]).normalize();
    this.sound.playRocketLaunch(start.distanceTo(this.camera.position));
    this.spawnRocketInternal(start, dir, false);
  }

  private spawnGrenadeInternal(
    startPos: THREE.Vector3,
    vel: THREE.Vector3,
    dealsLocalDamage: boolean
  ) {
    const gGroup = new this.THREE.Group();
    const body = new this.THREE.Mesh(this.grenadeBodyGeo, this.grenadeMat);
    const cap = new this.THREE.Mesh(this.grenadeCapGeo, this.grenadePinMat);
    cap.position.y = 0.16;
    gGroup.add(body, cap);
    gGroup.position.copy(startPos);
    this.fxRoot.add(gGroup);

    this.grenades.push({
      group: gGroup,
      pos: startPos,
      vel,
      fuse: 2.5,
      dealsLocalDamage,
    });
  }

  private spawnRocketInternal(
    startPos: THREE.Vector3,
    dir: THREE.Vector3,
    dealsLocalDamage: boolean
  ) {
    const rGroup = new this.THREE.Group();
    const body = new this.THREE.Mesh(this.rocketBodyGeo, this.rocketMat);
    body.rotation.x = Math.PI / 2;
    const tip = new this.THREE.Mesh(this.rocketTipGeo, this.grenadePinMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.36;
    const flame = new this.THREE.Mesh(this.rocketTipGeo, this.rocketFlameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.scale.set(0.85, 1.3, 0.85);
    flame.position.z = -0.36;
    rGroup.add(body, tip, flame);

    rGroup.position.copy(startPos);
    this._quat.setFromUnitVectors(this._zAxis, dir);
    rGroup.quaternion.copy(this._quat);
    this.fxRoot.add(rGroup);

    this.rockets.push({
      group: rGroup,
      pos: startPos.clone(),
      vel: dir.clone().multiplyScalar(48),
      life: 4.0,
      dealsLocalDamage,
    });
  }

  public spawnRemoteTracer(
    startArr: [number, number, number],
    endArr: [number, number, number],
    weaponId: WeaponId
  ) {
    const start = new this.THREE.Vector3(startArr[0], startArr[1], startArr[2]);
    const end = new this.THREE.Vector3(endArr[0], endArr[1], endArr[2]);
    const distToPlayer = start.distanceTo(this.camera.position);
    this.sound.playGunshot(weaponId, distToPlayer);
    this.spawnTracer(start, end, WEAPONS[weaponId].tracerColor);
  }

  private beginLocalElimination(attackerName: string, weaponName: string, headshot: boolean) {
    this.health = 0;
    this.respawnTimer = RESPAWN_DELAY;
    this.isMouseDown = false;
    this.triggerJustPressed = false;
    this.isAds = false;
    this.reloadTimer = 0;
    this.emoteTimer = 0;
    this.riflePivot.visible = false;
    this.netHooks?.onKillFeed(
      attackerName,
      this.netHooks.getLocalName(),
      weaponName,
      headshot
    );
    this.pickupNotice = `Eliminated by ${attackerName} (${weaponName}${headshot ? ' · HEADSHOT!' : ''})`;
    this.pickupNoticeTimer = RESPAWN_DELAY;
  }

  public applyIncomingDamage(
    amount: number,
    attackerName: string,
    weaponName: string,
    headshot: boolean
  ) {
    if (this.respawnTimer > 0 || this.health <= 0) return;
    // Zero friendly fire in Zombie Mode: only zombies can hurt players
    if (this.gameMode === 'zombie' && attackerName !== 'Zombie') return;
    this.health = Math.max(0, this.health - Math.round(amount));
    this.screenShake = Math.min(1.0, this.screenShake + 0.42);
    if (this.health <= 0) {
      this.beginLocalElimination(attackerName, weaponName, headshot);
    }
  }

  private raycastEnvironment(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): { dist: number; barrelId: number; hitShield: boolean } {
    const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;

    let closestDist = maxDist;
    let hitBarrelId = -1;
    let hitShield = false;

    if (dy < -1e-5 && oy > 0) {
      const tGround = -oy / dy;
      if (tGround >= 0.35 && tGround < closestDist) {
        closestDist = tGround;
      }
    }

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      const t = intersectRayAABB(
        ox, oy, oz, invDx, invDy, invDz, closestDist,
        b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ
      );
      if (t < closestDist) {
        closestDist = t;
      }
    }

    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      const rise = r.topY - r.baseY;
      if (r.axis === 'z') {
        const span = r.maxZ - r.minZ;
        const zStart = r.dir === 1 ? r.minZ : r.maxZ;
        const slope = (rise / span) * r.dir;
        const denom = dy - slope * dz;
        if (Math.abs(denom) > 1e-5) {
          const t = (r.baseY + (oz - zStart) * slope - oy) / denom;
          if (t >= 0.35 && t < closestDist) {
            const hx = ox + dx * t;
            const hz = oz + dz * t;
            if (hx >= r.minX && hx <= r.maxX && hz >= r.minZ && hz <= r.maxZ) {
              closestDist = t;
            }
          }
        }
      } else {
        const span = r.maxX - r.minX;
        const xStart = r.dir === 1 ? r.minX : r.maxX;
        const slope = (rise / span) * r.dir;
        const denom = dy - slope * dx;
        if (Math.abs(denom) > 1e-5) {
          const t = (r.baseY + (ox - xStart) * slope - oy) / denom;
          if (t >= 0.35 && t < closestDist) {
            const hx = ox + dx * t;
            const hz = oz + dz * t;
            if (hx >= r.minX && hx <= r.maxX && hz >= r.minZ && hz <= r.maxZ) {
              closestDist = t;
            }
          }
        }
      }
    }

    if (this.cityLifeEnabled) {
      for (let i = 0; i < this.trafficColliders.length; i++) {
        const v = this.trafficColliders[i];
        const t = intersectRayAABB(
          ox, oy, oz, invDx, invDy, invDz, closestDist,
          v.minX, v.maxX, v.minY, v.maxY, v.minZ, v.maxZ
        );
        if (t < closestDist) {
          closestDist = t;
        }
      }
    }

    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (!b.alive) continue;
      const t = intersectRayAABB(
        ox, oy, oz, invDx, invDy, invDz, closestDist,
        b.x - b.radius, b.x + b.radius,
        b.y, b.y + b.height,
        b.z - b.radius, b.z + b.radius
      );
      if (t < closestDist) {
        closestDist = t;
        hitBarrelId = b.id;
      }
    }

    if (this.glooWalls) {
      const shieldT = this.glooWalls.raycast(ox, oy, oz, dx, dy, dz, closestDist);
      if (shieldT < closestDist) {
        closestDist = shieldT;
        hitBarrelId = -1;
        hitShield = true;
      }
    }

    return { dist: closestDist, barrelId: hitBarrelId, hitShield };
  }

  private fireShot() {
    if (this.respawnTimer > 0 || this.reloadTimer > 0 || this.drawTimer > 0) return;
    const slot = this.slots[this.activeSlot];
    const spec = WEAPONS[slot.id];

    if (slot.magAmmo <= 0) {
      if (!Number.isFinite(slot.reserveAmmo) || slot.reserveAmmo > 0) {
        this.startReload();
      }
      return;
    }

    slot.magAmmo -= 1;
    this.fireCooldown = spec.fireInterval;
    this.recoilOffset = Math.min(0.16, this.recoilOffset + spec.recoilKick);
    this.recoilPitch = Math.min(0.22, this.recoilPitch + spec.recoilPitch);
    this.muzzleFlashTimer = 0.045;
    if (this.activeModel) {
      this.activeModel.muzzleFlashGroup.visible = true;
      this.activeModel.muzzleFlashGroup.rotation.z = Math.random() * Math.PI;
      this.activeModel.muzzleAnchor.getWorldPosition(this._muzzleWorld);
    } else {
      this._muzzleWorld.copy(this.camera.position);
    }

    this.sound.playGunshot(spec.id, 0);
    if (this.gameMode !== 'zombie' && this.cityLifeEnabled) {
      this.npcManager?.triggerPanic(this.camera.position.x, this.camera.position.z, 36);
    }

    this.camera.getWorldDirection(this._dir);

    // Special projectile handling for Heavy RPG
    if (spec.id === 'rpg') {
      const startPos = this.camera.position.clone().addScaledVector(this._dir, 1.05);
      this.spawnRocketInternal(startPos, this._dir, true);
      this.netHooks?.onRocketFx(
        [startPos.x, startPos.y, startPos.z],
        [this._dir.x, this._dir.y, this._dir.z]
      );
      if (slot.magAmmo === 0 && slot.reserveAmmo > 0) {
        this.startReload();
      }
      return;
    }

    this._actorTargets.length = 0;
    if (this.gameMode === 'zombie') {
      // Zombie Mode: zero friendly fire (skip teammate meshes), shoot zombies only
      if (this.zombieManager) {
        const zHits = this.zombieManager.getHitMeshes();
        for (let i = 0; i < zHits.length; i++) this._actorTargets.push(zHits[i]);
      }
    } else {
      if (this.cityLifeEnabled && this.npcManager) {
        const npcHits = this.npcManager.getHitMeshes();
        for (let i = 0; i < npcHits.length; i++) this._actorTargets.push(npcHits[i]);
      }
      if (this.remotePlayers) {
        const playerHits = this.remotePlayers.getHitMeshes();
        for (let i = 0; i < playerHits.length; i++) this._actorTargets.push(playerHits[i]);
      }
    }

    this._camRight.crossVectors(this._dir, this.camera.up).normalize();
    this._camUp.crossVectors(this._camRight, this._dir).normalize();

    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;
    const spread = this.THREE.MathUtils.lerp(spec.hipSpread, spec.adsSpread, this.adsAlpha);
    let scoredBody = false;
    let scoredHead = false;

    for (let p = 0; p < spec.pellets; p++) {
      const rx = (Math.random() - 0.5) * 2 * spread;
      const ry = (Math.random() - 0.5) * 2 * spread;
      this._pelletDir
        .copy(this._dir)
        .addScaledVector(this._camRight, rx)
        .addScaledVector(this._camUp, ry)
        .normalize();

      const envHit = this.raycastEnvironment(
        ox, oy, oz,
        this._pelletDir.x, this._pelletDir.y, this._pelletDir.z,
        240
      );

      let actorHit: THREE.Intersection | null = null;
      if (this._actorTargets.length > 0) {
        this.raycaster.far = envHit.dist;
        this.raycaster.set(this.camera.position, this._pelletDir);
        const hits = this.raycaster.intersectObjects(this._actorTargets, false);
        for (let i = 0; i < hits.length; i++) {
          if (hits[i].distance >= 0.35 && hits[i].distance < envHit.dist) {
            actorHit = hits[i];
            break;
          }
        }
      }

      if (actorHit) {
        this._hitPoint.copy(actorHit.point);
        const ud = actorHit.object.userData;
        if (typeof ud.peerId === 'string') {
          const isHead = Boolean(ud.isHead);
          const dmg = isHead ? Math.round(spec.damage * 2.5) : spec.damage;
          const preview = this.remotePlayers?.applyLocalDamagePreview(ud.peerId, dmg);
          if (preview?.killed) this.localKills += 1;
          this.netHooks?.onPlayerHit(ud.peerId, dmg, spec.name, isHead);
          this.spawnImpactSparks(this._hitPoint, isHead ? 0xfbbf24 : 0xef4444, isHead ? 5 : 3);
          if (isHead) scoredHead = true;
          else scoredBody = true;
        } else if (typeof ud.npcId === 'number') {
          const isHead = Boolean(ud.isHead);
          const dmg = isHead ? Math.round(spec.damage * 2.5) : spec.damage;
          const isAuth = this.netHooks ? this.netHooks.isAuthoritativeHost() : true;
          const killed = this.npcManager?.damageNpc(ud.npcId, dmg) ?? false;
          if (!isAuth) {
            this.netHooks?.onNpcHit(ud.npcId, dmg);
          }
          if (killed) {
            this.localKills += 1;
            this.netHooks?.onKillFeed(
              this.netHooks.getLocalName(),
              'Citizen',
              spec.name,
              isHead
            );
          } else if (isHead) {
            this.netHooks?.onKillFeed(
              this.netHooks.getLocalName(),
              'Citizen (Crit)',
              spec.name,
              true
            );
          }
          this.spawnImpactSparks(this._hitPoint, isHead ? 0xfbbf24 : 0xef4444, isHead ? 5 : 3);
          if (isHead) scoredHead = true;
          else scoredBody = true;
        } else if (typeof ud.zombieId === 'number') {
          const isHead = Boolean(ud.isHead);
          const dmg = isHead ? Math.round(spec.damage * 2.5) : spec.damage;
          const isAuth = this.netHooks ? this.netHooks.isAuthoritativeHost() : true;
          const killed =
            this.zombieManager?.damageZombie(ud.zombieId, dmg, this.sound, this.camera.position) ??
            false;
          if (!isAuth) {
            this.netHooks?.onZombieHit?.(ud.zombieId, dmg);
          }
          if (killed) {
            this.localKills += 1;
            this.netHooks?.onKillFeed(
              this.netHooks.getLocalName(),
              'Zombie',
              spec.name,
              isHead
            );
          } else if (isHead) {
            this.netHooks?.onKillFeed(
              this.netHooks.getLocalName(),
              'Zombie (Crit)',
              spec.name,
              true
            );
          }
          this.spawnImpactSparks(this._hitPoint, isHead ? 0xfbbf24 : 0x84cc16, isHead ? 5 : 3);
          if (isHead) scoredHead = true;
          else scoredBody = true;
        }
      } else if (envHit.dist < 240) {
        this._hitPoint.copy(this.camera.position).addScaledVector(this._pelletDir, envHit.dist);
        if (envHit.hitShield) {
          this.sound.playShieldImpact();
          this.spawnImpactSparks(this._hitPoint, 0x22d3ee, 4);
        } else if (envHit.barrelId >= 0) {
          this.detonateBarrel(envHit.barrelId);
          this.netHooks?.onBarrelHit(envHit.barrelId);
        } else {
          this.spawnImpactSparks(this._hitPoint, 0xfef08a, 2);
        }
      } else {
        this._hitPoint.copy(this.camera.position).addScaledVector(this._pelletDir, 150);
      }

      this.spawnTracer(this._muzzleWorld, this._hitPoint, spec.tracerColor);
      this.netHooks?.onShotFx(
        [this._muzzleWorld.x, this._muzzleWorld.y, this._muzzleWorld.z],
        [this._hitPoint.x, this._hitPoint.y, this._hitPoint.z],
        spec.id
      );
    }

    if (scoredHead) {
      this.hitmarkerState = 'head';
      this.hitmarkerTimer = 0.24;
      this.sound.playHeadshot();
    } else if (scoredBody) {
      this.hitmarkerState = 'body';
      this.hitmarkerTimer = 0.16;
      this.sound.playHitmarker();
    }

    if (slot.magAmmo === 0 && (!Number.isFinite(slot.reserveAmmo) || slot.reserveAmmo > 0)) {
      this.startReload();
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number) {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;

    const tracer = new this.THREE.Mesh(this.tracerGeo, this.getPooledBasicMat(colorHex));
    tracer.castShadow = false;
    tracer.scale.set(1, dist, 1);
    tracer.position.lerpVectors(start, end, 0.5);

    this._dir.subVectors(end, start).normalize();
    this._quat.setFromUnitVectors(this._up, this._dir);
    tracer.quaternion.copy(this._quat);

    this.fxRoot.add(tracer);
    this.tracers.push({ mesh: tracer, life: 0.075, maxLife: 0.075 });
  }

  private spawnImpactSparks(pos: THREE.Vector3, colorHex: number, count: number) {
    const mat = this.getPooledBasicMat(colorHex);
    for (let i = 0; i < count; i++) {
      const m = new this.THREE.Mesh(this.particleGeo, mat);
      m.castShadow = false;
      m.position.copy(pos);
      m.scale.setScalar(0.24);
      this.fxRoot.add(m);
      this.particles.push({
        mesh: m,
        vel: new this.THREE.Vector3(
          (Math.random() - 0.5) * 9,
          Math.random() * 6 + 1,
          (Math.random() - 0.5) * 9
        ),
        life: 0.22,
        maxLife: 0.22,
        startScale: 0.24,
      });
    }
  }

  public detonateBarrel(barrelId: number) {
    const barrel = this.barrels[barrelId];
    if (!barrel || !barrel.alive) return;
    barrel.alive = false;
    barrel.chainTimer = -1;
    barrel.mesh.visible = false;
    this._tmpPos.set(barrel.x, barrel.y + 0.7, barrel.z);
    this.triggerExplosion(
      this._tmpPos,
      11.5,
      165,
      this.netHooks ? this.netHooks.isAuthoritativeHost() : true
    );
  }

  private triggerExplosion(
    pos: THREE.Vector3,
    radius: number,
    maxDmg: number,
    dealsAuthoritativeDamage: boolean
  ) {
    const distToPlayer = pos.distanceTo(this.camera.position);
    this.sound.playExplosion(distToPlayer);

    const shakeAmt = Math.max(0, 1 - distToPlayer / 45);
    this.screenShake = Math.min(1.0, this.screenShake + shakeAmt * 0.85);

    this.explosionLight.position.set(pos.x, pos.y + 1.5, pos.z);
    this.explosionLight.intensity = 22;
    this.explosionLightTimer = 0.28;

    const colors = [0xff5500, 0xffaa00, 0xfef08a, 0x334155];
    const spawnCount = Math.min(14, Math.max(4, 64 - this.particles.length));
    for (let i = 0; i < spawnCount; i++) {
      const m = new this.THREE.Mesh(this.particleGeo, this.getPooledBasicMat(colors[i % colors.length]));
      m.castShadow = false;
      m.position.copy(pos);
      const startScale = i % 4 === 3 ? 1.4 : 1.05;
      m.scale.setScalar(startScale);
      this.fxRoot.add(m);

      const angle = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 14;
      this.particles.push({
        mesh: m,
        vel: new this.THREE.Vector3(
          Math.cos(angle) * spd,
          4 + Math.random() * 13,
          Math.sin(angle) * spd
        ),
        life: 0.5 + Math.random() * 0.35,
        maxLife: 0.85,
        startScale,
      });
    }

    if (this.gameMode === 'zombie') {
      if (dealsAuthoritativeDamage) {
        const zKills =
          this.zombieManager?.damageInRadius(
            pos.x,
            pos.y,
            pos.z,
            radius,
            maxDmg,
            this.sound,
            this.camera.position
          ) ?? 0;
        if (zKills > 0) this.localKills += zKills;
      }
    } else if (this.cityLifeEnabled) {
      if (dealsAuthoritativeDamage) {
        const npcKills = this.npcManager?.damageInRadius(pos.x, pos.y, pos.z, radius, maxDmg) ?? 0;
        if (npcKills > 0) this.localKills += npcKills;
      } else {
        this.npcManager?.triggerPanic(pos.x, pos.z, radius * 3.5);
      }
    }

    if (this.gameMode !== 'zombie' && this.respawnTimer <= 0 && distToPlayer < radius * 0.72) {
      const dmg = Math.round(45 * (1 - distToPlayer / (radius * 0.72)));
      if (dmg > 0) {
        this.health = Math.max(0, this.health - dmg);
        if (this.health <= 0) {
          this.beginLocalElimination('Explosion', 'Blast', false);
        }
      }
    }

    for (const b of this.barrels) {
      if (!b.alive || b.chainTimer >= 0) continue;
      const d = Math.hypot(b.x - pos.x, b.z - pos.z);
      if (d <= radius * 0.85) {
        b.chainTimer = 0.14;
      }
    }
  }

  public getScreenShakeOffset(): { x: number; y: number } {
    if (this.screenShake <= 0.001) return { x: 0, y: 0 };
    const mag = this.screenShake * this.screenShake * 0.14;
    return {
      x: (Math.random() - 0.5) * 2 * mag,
      y: (Math.random() - 0.5) * 2 * mag,
    };
  }

  private toSlotHud(s: WeaponSlotRuntime): WeaponSlotHud {
    const spec = WEAPONS[s.id];
    return {
      id: s.id,
      name: spec.name,
      shortName: spec.shortName,
      magAmmo: s.magAmmo,
      reserveAmmo: s.reserveAmmo,
    };
  }

  public update(
    dt: number,
    canAct: boolean,
    playerSpeed: number,
    isGrounded: boolean,
    isSprinting: boolean,
    standingPos: THREE.Vector3,
    hideViewmodel = false
  ): CombatHudSnapshot {
    const activeSlotObj = this.slots[this.activeSlot];
    const spec = WEAPONS[activeSlotObj.id];

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.drawTimer = Math.max(0, this.drawTimer - dt);
    this.screenShake = Math.max(0, this.screenShake - dt * 1.9);
    if (this.emoteTimer > 0) {
      this.emoteTimer = Math.max(0, this.emoteTimer - dt);
    }

    // Regenerate Gloo Wall charges over time
    if (this.glooCharges < MAX_GLOO_CHARGES) {
      this.glooRegenTimer += dt;
      if (this.glooRegenTimer >= GLOO_REGEN_SEC) {
        this.glooRegenTimer = 0;
        this.glooCharges += 1;
      }
    } else {
      this.glooRegenTimer = 0;
    }

    if (this.respawnTimer > 0) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer <= 0) {
        this.resetStats();
        this.onPlayerRespawn(true);
        this.pickupNotice = 'Respawned at Safe Zone · 100 HP';
        this.pickupNoticeTimer = 2.0;
      }
    }

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) {
        this.hitmarkerState = 'none';
      }
    }

    if (this.pickupNoticeTimer > 0) {
      this.pickupNoticeTimer -= dt;
      if (this.pickupNoticeTimer <= 0) {
        this.pickupNotice = null;
      }
    }

    if (this.explosionLightTimer > 0) {
      this.explosionLightTimer -= dt;
      this.explosionLight.intensity = Math.max(0, (this.explosionLightTimer / 0.28) * 22);
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0 && this.activeModel) {
        this.activeModel.muzzleFlashGroup.visible = false;
      }
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        if (!Number.isFinite(activeSlotObj.reserveAmmo)) {
          activeSlotObj.magAmmo = spec.magSize;
        } else {
          const needed = spec.magSize - activeSlotObj.magAmmo;
          const load = Math.min(needed, activeSlotObj.reserveAmmo);
          activeSlotObj.magAmmo += load;
          activeSlotObj.reserveAmmo -= load;
        }
      }
    }

    const aliveCanAct = canAct && !hideViewmodel && this.respawnTimer <= 0;
    if (aliveCanAct && this.fireCooldown <= 0) {
      if (spec.auto ? this.isMouseDown : this.triggerJustPressed) {
        this.fireShot();
      }
    }
    this.triggerJustPressed = false;

    const wantAds = aliveCanAct && this.isAds && this.reloadTimer <= 0 && this.drawTimer <= 0;
    this.adsAlpha = this.THREE.MathUtils.damp(this.adsAlpha, wantAds ? 1 : 0, 14, dt);

    const wantSprint = isSprinting && !wantAds && this.reloadTimer <= 0 && this.drawTimer <= 0;
    this.sprintAlpha = this.THREE.MathUtils.damp(this.sprintAlpha, wantSprint ? 1 : 0, 10, dt);

    if (isGrounded && playerSpeed > 0.5) {
      this.swayTime += dt * (playerSpeed > 13 ? 11.5 : 7.5);
    } else {
      this.swayTime += dt * 1.4;
    }
    const swayMult = 1 - this.adsAlpha * 0.85;
    const swayAmt = (isGrounded ? Math.min(1, playerSpeed / 12) * 0.015 : 0.003) * swayMult;
    const swayX = Math.cos(this.swayTime) * swayAmt;
    const swayY = Math.abs(Math.sin(this.swayTime)) * swayAmt * 1.2;

    this.recoilOffset = this.THREE.MathUtils.damp(this.recoilOffset, 0, 18, dt);
    this.recoilPitch = this.THREE.MathUtils.damp(this.recoilPitch, 0, 16, dt);

    const drawFrac = spec.drawDuration > 0 ? this.drawTimer / spec.drawDuration : 0;
    const reloadFrac = this.reloadTimer > 0 ? this.reloadTimer / spec.reloadDuration : 0;
    const reloadDip = reloadFrac > 0 ? Math.sin(reloadFrac * Math.PI) : 0;

    const baseX = this.THREE.MathUtils.lerp(spec.hipPos[0], spec.adsPos[0], this.adsAlpha);
    const baseY = this.THREE.MathUtils.lerp(spec.hipPos[1], spec.adsPos[1], this.adsAlpha);
    const baseZ = this.THREE.MathUtils.lerp(spec.hipPos[2], spec.adsPos[2], this.adsAlpha);

    this.riflePivot.position.set(
      baseX + swayX - this.sprintAlpha * 0.09,
      baseY - swayY - reloadDip * 0.14 - drawFrac * 0.22 - this.sprintAlpha * 0.05,
      baseZ + this.recoilOffset * (1 - this.adsAlpha * 0.35)
    );
    this.riflePivot.rotation.set(
      this.recoilPitch * (1 - this.adsAlpha * 0.35) - reloadDip * 0.55 - drawFrac * 0.45 - this.sprintAlpha * 0.22,
      reloadDip * 0.38 + this.sprintAlpha * 0.48,
      -reloadDip * 0.28 + this.sprintAlpha * 0.22
    );

    if (this.activeModel) {
      this.activeModel.magMesh.position.y = this.magOrigY - reloadDip * 0.16;
    }

    const isSniperScoped =
      !hideViewmodel && this.respawnTimer <= 0 && spec.id === 'sniper' && this.adsAlpha > 0.65;
    this.riflePivot.visible = !hideViewmodel && this.respawnTimer <= 0 && !isSniperScoped;

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.fxRoot.remove(t.mesh);
        this.tracers.splice(i, 1);
      }
    }

    // Update flying RPG rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      r.pos.addScaledVector(r.vel, dt);
      r.group.position.copy(r.pos);

      let hit = r.life <= 0 || r.pos.y <= 0.15;
      if (!hit && this.glooWalls?.checkSphereCollision(r.pos.x, r.pos.y, r.pos.z, 0.25)) {
        hit = true;
      }
      if (!hit) {
        for (let c = 0; c < this.colliders.length; c++) {
          const b = this.colliders[c];
          if (
            r.pos.x >= b.minX && r.pos.x <= b.maxX &&
            r.pos.y >= b.minY && r.pos.y <= b.maxY &&
            r.pos.z >= b.minZ && r.pos.z <= b.maxZ
          ) {
            hit = true;
            break;
          }
        }
      }
      if (!hit && this.cityLifeEnabled) {
        for (let c = 0; c < this.trafficColliders.length; c++) {
          const v = this.trafficColliders[c];
          if (
            r.pos.x >= v.minX && r.pos.x <= v.maxX &&
            r.pos.y >= v.minY && r.pos.y <= v.maxY &&
            r.pos.z >= v.minZ && r.pos.z <= v.maxZ
          ) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        for (let bIdx = 0; bIdx < this.barrels.length; bIdx++) {
          const b = this.barrels[bIdx];
          if (!b.alive) continue;
          if (
            Math.hypot(r.pos.x - b.x, r.pos.z - b.z) < b.radius + 0.5 &&
            r.pos.y < b.y + b.height + 0.4
          ) {
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        this.fxRoot.remove(r.group);
        const isAuth =
          r.dealsLocalDamage && (this.netHooks ? this.netHooks.isAuthoritativeHost() : true);
        this.triggerExplosion(r.pos, 15.0, 200, isAuth);
        this.rockets.splice(i, 1);
      }
    }

    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 28 * dt;

      const nextX = g.pos.x + g.vel.x * dt;
      const nextY = g.pos.y + g.vel.y * dt;
      const nextZ = g.pos.z + g.vel.z * dt;

      let collidedHoriz = false;
      if (this.glooWalls?.checkSphereCollision(nextX, nextY, nextZ, 0.22)) {
        g.vel.x = -g.vel.x * 0.35;
        g.vel.z = -g.vel.z * 0.35;
        collidedHoriz = true;
      }

      if (!collidedHoriz) {
        for (let c = 0; c < this.colliders.length; c++) {
          const b = this.colliders[c];
          if (b.maxY < 0.3) continue;
          if (
            nextY > b.minY &&
            nextY < b.maxY &&
            nextX + 0.14 > b.minX &&
            nextX - 0.14 < b.maxX &&
            nextZ + 0.14 > b.minZ &&
            nextZ - 0.14 < b.maxZ
          ) {
            if (g.pos.x <= b.minX || g.pos.x >= b.maxX) {
              g.vel.x = -g.vel.x * 0.48;
            } else {
              g.vel.z = -g.vel.z * 0.48;
            }
            collidedHoriz = true;
            break;
          }
        }
      }

      if (!collidedHoriz) {
        g.pos.x = Math.max(-99, Math.min(99, nextX));
        g.pos.z = Math.max(-99, Math.min(99, nextZ));
      }

      let floorY = 0.12;
      for (let c = 0; c < this.colliders.length; c++) {
        const b = this.colliders[c];
        if (
          g.pos.x > b.minX &&
          g.pos.x < b.maxX &&
          g.pos.z > b.minZ &&
          g.pos.z < b.maxZ &&
          b.maxY <= g.pos.y + 0.3
        ) {
          floorY = Math.max(floorY, b.maxY + 0.12);
        }
      }

      if (nextY <= floorY) {
        g.pos.y = floorY;
        if (Math.abs(g.vel.y) > 1.8) {
          g.vel.y = -g.vel.y * 0.45;
          g.vel.x *= 0.72;
          g.vel.z *= 0.72;
        } else {
          g.vel.y = 0;
          g.vel.x *= 0.85;
          g.vel.z *= 0.85;
        }
      } else {
        g.pos.y = nextY;
      }

      g.group.position.copy(g.pos);
      g.group.rotation.x += g.vel.length() * dt * 0.6;
      g.group.rotation.z += g.vel.length() * dt * 0.4;

      if (g.fuse <= 0) {
        this.fxRoot.remove(g.group);
        const isAuth =
          g.dealsLocalDamage && (this.netHooks ? this.netHooks.isAuthoritativeHost() : true);
        this.triggerExplosion(g.pos, 12.5, 160, isAuth);
        this.grenades.splice(i, 1);
      }
    }

    for (const b of this.barrels) {
      if (b.alive && b.chainTimer >= 0) {
        b.chainTimer -= dt;
        if (b.chainTimer <= 0) {
          this.detonateBarrel(b.id);
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fxRoot.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 14 * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 1.8));
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.15) {
        p.mesh.position.y = 0.15;
        p.vel.y = Math.abs(p.vel.y) * 0.3;
      }
      const frac = Math.max(0, p.life / p.maxLife);
      p.mesh.scale.setScalar(p.startScale * frac);
      p.mesh.rotation.x += dt * 4;
      p.mesh.rotation.y += dt * 3;
    }

    const px = standingPos.x;
    const pz = standingPos.z;
    let isNearStation = false;

    if (this.respawnTimer <= 0) {
      // Check Golden Airdrop pickup
      const activeDrop = this.airdrops?.getActiveDropInfo();
      if (activeDrop && activeDrop.landed) {
        const dropDist = Math.hypot(px - activeDrop.x, pz - activeDrop.z);
        if (dropDist <= 2.65 && standingPos.y < 4.5) {
          this.airdrops?.claimDrop(activeDrop.id);
          this.equipRpgFromAirdrop();
          const playerName = this.netHooks?.getLocalName() ?? 'Player';
          this.netHooks?.onAirdropClaim(activeDrop.id, playerName);
          this.netHooks?.onKillFeed(playerName, 'Golden Airdrop', 'RPG-7', false);
        }
      }

      const needsResupply =
        this.health < 100 ||
        this.grenadesLeft < MAX_GRENADES ||
        this.glooCharges < MAX_GLOO_CHARGES ||
        this.slots.some((s) => {
          const w = WEAPONS[s.id];
          return (
            s.magAmmo < w.magSize ||
            (Number.isFinite(w.reserveMax) && s.reserveAmmo < w.reserveMax)
          );
        });

      for (const st of this.supplyStations) {
        const dist = Math.hypot(px - st.x, pz - st.z);
        if (dist <= st.radius + 1.4 && standingPos.y < st.y + 4.0) {
          isNearStation = true;
          if (needsResupply && st.cooldown <= 0 && dist <= st.radius) {
            this.health = 100;
            this.grenadesLeft = MAX_GRENADES;
            this.glooCharges = MAX_GLOO_CHARGES;
            for (const s of this.slots) {
              const w = WEAPONS[s.id];
              s.magAmmo = w.magSize;
              s.reserveAmmo = w.reserveMax;
            }
            this.reloadTimer = 0;
            st.cooldown = 2.0;
            this.sound.playSupplyChime();
            this.pickupNotice = 'Supply Station: 100 HP · Full Loadout & Shields';
            this.pickupNoticeTimer = 2.6;
          }
        }
      }
    }
    this.nearSupplyStation = isNearStation;

    return {
      health: this.health,
      respawnSeconds: this.respawnTimer > 0 ? Math.ceil(this.respawnTimer) : 0,
      kills: this.localKills,
      activeSlot: this.activeSlot,
      activeWeaponId: spec.id,
      activeWeaponName: spec.name,
      slots: [
        this.toSlotHud(this.slots[0]),
        this.toSlotHud(this.slots[1]),
        this.toSlotHud(this.slots[2]),
      ],
      grenades: this.grenadesLeft,
      glooCharges: this.glooCharges,
      glooMaxCharges: MAX_GLOO_CHARGES,
      isReloading: this.reloadTimer > 0,
      isAds: this.isAds,
      adsAlpha: this.adsAlpha,
      isSniperScoped,
      hitmarker: this.hitmarkerState,
      nearSupplyStation: this.nearSupplyStation,
      pickupNotice: this.pickupNotice,
      emoteActive: this.emoteTimer > 0,
    };
  }

  public dispose() {
    if (this.activeModel) {
      this.riflePivot.remove(this.activeModel.group);
      this.activeModel.dispose();
      this.activeModel = null;
    }
    this.camera.remove(this.riflePivot);
    this.scene.remove(this.fxRoot);
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.cachedMats.clear();
  }
}
