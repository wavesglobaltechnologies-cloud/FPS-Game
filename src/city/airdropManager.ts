import type * as THREE from 'three';

export interface ActiveAirdrop {
  id: number;
  x: number;
  y: number;
  z: number;
  landed: boolean;
  group: THREE.Group;
  beamMesh: THREE.Mesh;
  chuteGroup: THREE.Group;
}

const STREET_DROP_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0, -23],
  [0, 23],
  [-46, -23],
  [-46, 23],
  [46, -23],
  [46, 23],
  [-23, 0],
  [23, 0],
  [-46, -69],
  [46, 69],
  [-69, 46],
  [69, -46],
];

const DROP_INTERVAL_SEC = 60.0;

export class AirdropManager {
  private THREE: typeof import('three');
  private root: THREE.Group;
  private activeDrop: ActiveAirdrop | null = null;
  private nextDropId = 1;
  private dropTimer = 14.0; // First airdrop arrives quickly, then every 60s
  private pulseTime = 0;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private crateGeo: THREE.BoxGeometry;
  private strapGeo: THREE.BoxGeometry;
  private beaconGeo: THREE.CylinderGeometry;
  private beamGeo: THREE.CylinderGeometry;
  private chuteGeo: THREE.ConeGeometry;

  private goldMat: THREE.MeshStandardMaterial;
  private strapMat: THREE.MeshStandardMaterial;
  private beaconMat: THREE.MeshBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private chuteMat: THREE.MeshStandardMaterial;

  constructor(THREE_MOD: typeof import('three')) {
    this.THREE = THREE_MOD;
    this.root = new THREE_MOD.Group();
    this.root.name = 'AirdropRoot';

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    this.crateGeo = trackGeo(new THREE_MOD.BoxGeometry(1.5, 1.3, 1.5));
    this.strapGeo = trackGeo(new THREE_MOD.BoxGeometry(1.58, 0.16, 1.58));
    this.beaconGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.28, 0.34, 0.24, 8));
    this.beamGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.32, 0.55, 78, 10, 1, true));
    this.chuteGeo = trackGeo(new THREE_MOD.ConeGeometry(2.1, 1.25, 8));

    this.goldMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.8,
      })
    );
    this.strapMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.65,
        metalness: 0.45,
      })
    );
    this.beaconMat = trackMat(
      new THREE_MOD.MeshBasicMaterial({ color: 0xfef08a })
    );
    this.beamMat = trackMat(
      new THREE_MOD.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.24,
        side: THREE_MOD.DoubleSide,
        depthWrite: false,
      })
    );
    this.chuteMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xfef3c7,
        roughness: 0.85,
        side: THREE_MOD.DoubleSide,
      })
    );
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public reset() {
    if (this.activeDrop) {
      this.root.remove(this.activeDrop.group);
      this.activeDrop = null;
    }
    this.dropTimer = 14.0;
  }

  public spawnDrop(id: number, x: number, z: number, startY = 62) {
    if (this.activeDrop) {
      this.root.remove(this.activeDrop.group);
      this.activeDrop = null;
    }

    const group = new this.THREE.Group();

    const body = new this.THREE.Mesh(this.crateGeo, this.goldMat);
    body.position.y = 0.65;
    body.castShadow = false;
    group.add(body);

    const strapBot = new this.THREE.Mesh(this.strapGeo, this.strapMat);
    strapBot.position.y = 0.22;
    const strapTop = new this.THREE.Mesh(this.strapGeo, this.strapMat);
    strapTop.position.y = 1.08;
    group.add(strapBot, strapTop);

    const beacon = new this.THREE.Mesh(this.beaconGeo, this.beaconMat);
    beacon.position.y = 1.42;
    group.add(beacon);

    const beamMesh = new this.THREE.Mesh(this.beamGeo, this.beamMat);
    beamMesh.position.y = 39;
    beamMesh.castShadow = false;
    group.add(beamMesh);

    const chuteGroup = new this.THREE.Group();
    const canopy = new this.THREE.Mesh(this.chuteGeo, this.chuteMat);
    canopy.position.y = 3.8;
    chuteGroup.add(canopy);
    group.add(chuteGroup);

    group.position.set(x, startY, z);
    this.root.add(group);

    this.activeDrop = {
      id,
      x,
      y: startY,
      z,
      landed: startY <= 0.1,
      group,
      beamMesh,
      chuteGroup,
    };
    chuteGroup.visible = !this.activeDrop.landed;
  }

  public claimDrop(id: number) {
    if (this.activeDrop && this.activeDrop.id === id) {
      this.root.remove(this.activeDrop.group);
      this.activeDrop = null;
    }
  }

  public getActiveDropInfo(): { id: number; x: number; y: number; z: number; landed: boolean } | null {
    if (!this.activeDrop) return null;
    return {
      id: this.activeDrop.id,
      x: this.activeDrop.x,
      y: this.activeDrop.y,
      z: this.activeDrop.z,
      landed: this.activeDrop.landed,
    };
  }

  public getSecondsUntilNextDrop(): number {
    return Math.max(0, Math.ceil(this.dropTimer));
  }

  public update(
    dt: number,
    isAuthoritativeHost: boolean,
    onHostSpawnDrop: (id: number, x: number, z: number) => void
  ) {
    this.pulseTime += dt;

    if (isAuthoritativeHost) {
      this.dropTimer -= dt;
      if (this.dropTimer <= 0) {
        this.dropTimer = DROP_INTERVAL_SEC;
        const pick = STREET_DROP_SPOTS[Math.floor(Math.random() * STREET_DROP_SPOTS.length)];
        const dropId = this.nextDropId++;
        this.spawnDrop(dropId, pick[0], pick[1], 62);
        onHostSpawnDrop(dropId, pick[0], pick[1]);
      }
    }

    if (this.activeDrop) {
      const d = this.activeDrop;
      if (!d.landed) {
        d.y = Math.max(0.05, d.y - dt * 11.5);
        d.group.position.set(
          d.x + Math.sin(this.pulseTime * 1.8) * 0.35,
          d.y,
          d.z + Math.cos(this.pulseTime * 1.4) * 0.35
        );
        d.group.rotation.y += dt * 0.65;
        if (d.y <= 0.06) {
          d.y = 0.05;
          d.landed = true;
          d.chuteGroup.visible = false;
          d.group.position.set(d.x, 0.05, d.z);
          d.group.rotation.y = 0;
        }
      } else {
        const pulse = 1 + Math.sin(this.pulseTime * 3.8) * 0.12;
        d.beamMesh.scale.set(pulse, 1, pulse);
      }
    }
  }

  public dispose() {
    if (this.activeDrop) {
      this.root.remove(this.activeDrop.group);
      this.activeDrop = null;
    }
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
