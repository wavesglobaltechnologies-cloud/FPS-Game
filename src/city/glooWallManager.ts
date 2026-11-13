import type * as THREE from 'three';

export interface GlooWallInstance {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  halfWidth: number;
  height: number;
  halfThick: number;
  cosY: number;
  sinY: number;
  life: number;
  maxLife: number;
  group: THREE.Group;
}

export class GlooWallManager {
  private THREE: typeof import('three');
  private root: THREE.Group;
  private shields: GlooWallInstance[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private paneGeo: THREE.BoxGeometry;
  private wingGeo: THREE.BoxGeometry;
  private baseGeo: THREE.BoxGeometry;
  private ribGeo: THREE.BoxGeometry;
  private paneMat: THREE.MeshStandardMaterial;
  private frameMat: THREE.MeshStandardMaterial;
  private rimMat: THREE.MeshBasicMaterial;

  constructor(THREE_MOD: typeof import('three')) {
    this.THREE = THREE_MOD;
    this.root = new THREE_MOD.Group();
    this.root.name = 'GlooWallsRoot';

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    this.paneGeo = trackGeo(new THREE_MOD.BoxGeometry(2.6, 2.35, 0.16));
    this.wingGeo = trackGeo(new THREE_MOD.BoxGeometry(0.95, 2.25, 0.16));
    this.baseGeo = trackGeo(new THREE_MOD.BoxGeometry(3.8, 0.24, 0.32));
    this.ribGeo = trackGeo(new THREE_MOD.BoxGeometry(0.14, 2.42, 0.24));

    this.paneMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.46,
        roughness: 0.15,
        metalness: 0.2,
        depthWrite: false,
      })
    );
    this.frameMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.45,
        metalness: 0.75,
      })
    );
    this.rimMat = trackMat(
      new THREE_MOD.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.85,
      })
    );
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public spawnShield(id: string, x: number, y: number, z: number, yaw: number) {
    if (this.shields.some((s) => s.id === id)) return;

    const group = new this.THREE.Group();

    const base = new this.THREE.Mesh(this.baseGeo, this.frameMat);
    base.position.set(0, 0.12, 0);
    base.castShadow = false;
    group.add(base);

    const centerPane = new this.THREE.Mesh(this.paneGeo, this.paneMat);
    centerPane.position.set(0, 1.24, 0);
    centerPane.castShadow = false;
    group.add(centerPane);

    // Angled tactical side wings for curved Free Fire shield silhouette
    const leftWing = new this.THREE.Mesh(this.wingGeo, this.paneMat);
    leftWing.position.set(-1.62, 1.2, 0.22);
    leftWing.rotation.y = 0.44;
    leftWing.castShadow = false;
    group.add(leftWing);

    const rightWing = new this.THREE.Mesh(this.wingGeo, this.paneMat);
    rightWing.position.set(1.62, 1.2, 0.22);
    rightWing.rotation.y = -0.44;
    rightWing.castShadow = false;
    group.add(rightWing);

    // Side pillars & glowing top rail
    for (const px of [-1.28, 1.28]) {
      const rib = new this.THREE.Mesh(this.ribGeo, this.frameMat);
      rib.position.set(px, 1.22, 0);
      group.add(rib);
    }

    const topBar = new this.THREE.Mesh(this.baseGeo, this.rimMat);
    topBar.scale.set(0.72, 0.25, 0.35);
    topBar.position.set(0, 2.42, 0);
    group.add(topBar);

    group.position.set(x, y, z);
    group.rotation.y = yaw;
    group.scale.set(1, 0.05, 1);
    this.root.add(group);

    this.shields.push({
      id,
      x,
      y,
      z,
      yaw,
      halfWidth: 2.0,
      height: 2.45,
      halfThick: 0.26,
      cosY: Math.cos(yaw),
      sinY: Math.sin(yaw),
      life: 15.0,
      maxLife: 15.0,
      group,
    });
  }

  public clearAll() {
    for (const s of this.shields) {
      this.root.remove(s.group);
    }
    this.shields.length = 0;
  }

  public update(dt: number) {
    for (let i = this.shields.length - 1; i >= 0; i--) {
      const s = this.shields[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.root.remove(s.group);
        this.shields.splice(i, 1);
        continue;
      }

      const age = s.maxLife - s.life;
      if (age < 0.16) {
        const t = Math.min(1, age / 0.16);
        s.group.scale.set(1, 0.08 + t * 0.92, 1);
      } else if (s.life < 0.85) {
        const t = Math.max(0.02, s.life / 0.85);
        s.group.scale.set(t, t, 1);
      } else {
        s.group.scale.set(1, 1, 1);
      }
    }
  }

  /**
   * Analytical ray-OBB intersection against all active Gloo Walls.
   */
  public raycast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number {
    let closest = maxDist;
    for (let i = 0; i < this.shields.length; i++) {
      const s = this.shields[i];
      const rx = ox - s.x;
      const ry = oy - s.y;
      const rz = oz - s.z;

      // Rotate ray into shield's local space (rotation -yaw around Y)
      const lx = rx * s.cosY - rz * s.sinY;
      const lz = rx * s.sinY + rz * s.cosY;
      const ldx = dx * s.cosY - dz * s.sinY;
      const ldz = dx * s.sinY + dz * s.cosY;

      const invDx = Math.abs(ldx) > 1e-8 ? 1 / ldx : 1e8;
      const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
      const invDz = Math.abs(ldz) > 1e-8 ? 1 / ldz : 1e8;

      const tx1 = (-s.halfWidth - lx) * invDx;
      const tx2 = (s.halfWidth - lx) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (0 - ry) * invDy;
      const ty2 = (s.height - ry) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (-s.halfThick - lz) * invDz;
      const tz2 = (s.halfThick - lz) * invDz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0.25, tmin) && tmin <= closest) {
        const hitT = tmin >= 0.25 ? tmin : tmax;
        if (hitT < closest) closest = hitT;
      }
    }
    return closest;
  }

  public checkSphereCollision(x: number, y: number, z: number, radius: number): boolean {
    for (let i = 0; i < this.shields.length; i++) {
      const s = this.shields[i];
      if (y + radius < s.y || y - radius > s.y + s.height) continue;
      const rx = x - s.x;
      const rz = z - s.z;
      const lx = rx * s.cosY - rz * s.sinY;
      const lz = rx * s.sinY + rz * s.cosY;
      if (
        Math.abs(lx) <= s.halfWidth + radius &&
        Math.abs(lz) <= s.halfThick + radius
      ) {
        return true;
      }
    }
    return false;
  }

  public resolvePlayerPosition(
    px: number,
    feetY: number,
    pz: number,
    radius: number,
    playerHeight: number
  ): { x: number; z: number } {
    let x = px;
    let z = pz;
    for (let i = 0; i < this.shields.length; i++) {
      const s = this.shields[i];
      if (feetY >= s.y + s.height - 0.35 || feetY + playerHeight <= s.y) continue;
      const rx = x - s.x;
      const rz = z - s.z;
      const lx = rx * s.cosY - rz * s.sinY;
      const lz = rx * s.sinY + rz * s.cosY;

      const penX = s.halfWidth + radius - Math.abs(lx);
      const penZ = s.halfThick + radius - Math.abs(lz);
      if (penX > 0 && penZ > 0) {
        let nlx = lx;
        let nlz = lz;
        if (penZ <= penX) {
          nlz += lz >= 0 ? penZ + 0.002 : -(penZ + 0.002);
        } else {
          nlx += lx >= 0 ? penX + 0.002 : -(penX + 0.002);
        }
        // Rotate local back to world (+yaw around Y)
        x = s.x + (nlx * s.cosY + nlz * s.sinY);
        z = s.z + (-nlx * s.sinY + nlz * s.cosY);
      }
    }
    return { x, z };
  }

  public dispose() {
    this.clearAll();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
