import type * as THREE from 'three';
import type { PrimaryWeaponId, WeaponId } from './types';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  slotType: 'primary' | 'secondary';
  auto: boolean;
  fireInterval: number;
  damage: number;
  pellets: number;
  hipSpread: number;
  adsSpread: number;
  magSize: number;
  reserveMax: number; // Infinity for Tactical Pistol
  reloadDuration: number;
  drawDuration: number;
  recoilKick: number;
  recoilPitch: number;
  adsFov: number;
  adsPos: readonly [number, number, number];
  hipPos: readonly [number, number, number];
  tracerColor: number;
}

export const PRIMARY_WEAPON_IDS: readonly PrimaryWeaponId[] = [
  'assault',
  'sniper',
  'shotgun',
  'smg',
] as const;

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  assault: {
    id: 'assault',
    name: 'Assault Rifle',
    shortName: 'AR-55',
    slotType: 'primary',
    auto: true,
    fireInterval: 0.105,
    damage: 34,
    pellets: 1,
    hipSpread: 0.016,
    adsSpread: 0.0025,
    magSize: 30,
    reserveMax: 120,
    reloadDuration: 1.35,
    drawDuration: 0.28,
    recoilKick: 0.065,
    recoilPitch: 0.055,
    adsFov: 60,
    hipPos: [0.27, -0.24, -0.46],
    adsPos: [0.0, -0.066, -0.34],
    tracerColor: 0xfef08a,
  },
  sniper: {
    id: 'sniper',
    name: 'Sniper Rifle',
    shortName: 'SR-90',
    slotType: 'primary',
    auto: false,
    fireInterval: 0.92,
    damage: 110,
    pellets: 1,
    hipSpread: 0.035,
    adsSpread: 0.0002,
    magSize: 5,
    reserveMax: 25,
    reloadDuration: 1.85,
    drawDuration: 0.36,
    recoilKick: 0.14,
    recoilPitch: 0.12,
    adsFov: 26,
    hipPos: [0.28, -0.25, -0.5],
    adsPos: [0.0, -0.088, -0.32],
    tracerColor: 0x7dd3fc,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Shotgun',
    shortName: 'SG-12',
    slotType: 'primary',
    auto: false,
    fireInterval: 0.72,
    damage: 18,
    pellets: 8,
    hipSpread: 0.062,
    adsSpread: 0.038,
    magSize: 8,
    reserveMax: 32,
    reloadDuration: 1.55,
    drawDuration: 0.32,
    recoilKick: 0.13,
    recoilPitch: 0.11,
    adsFov: 64,
    hipPos: [0.27, -0.25, -0.46],
    adsPos: [0.0, -0.058, -0.34],
    tracerColor: 0xfdba74,
  },
  smg: {
    id: 'smg',
    name: 'SMG',
    shortName: 'VX-9',
    slotType: 'primary',
    auto: true,
    fireInterval: 0.066,
    damage: 21,
    pellets: 1,
    hipSpread: 0.024,
    adsSpread: 0.006,
    magSize: 36,
    reserveMax: 180,
    reloadDuration: 1.05,
    drawDuration: 0.22,
    recoilKick: 0.04,
    recoilPitch: 0.036,
    adsFov: 62,
    hipPos: [0.26, -0.23, -0.43],
    adsPos: [0.0, -0.064, -0.32],
    tracerColor: 0xa7f3d0,
  },
  pistol: {
    id: 'pistol',
    name: 'Tactical Pistol',
    shortName: 'P-45',
    slotType: 'secondary',
    auto: false,
    fireInterval: 0.18,
    damage: 32,
    pellets: 1,
    hipSpread: 0.015,
    adsSpread: 0.0025,
    magSize: 15,
    reserveMax: Infinity,
    reloadDuration: 0.9,
    drawDuration: 0.16,
    recoilKick: 0.055,
    recoilPitch: 0.065,
    adsFov: 65,
    hipPos: [0.24, -0.23, -0.42],
    adsPos: [0.0, -0.052, -0.34],
    tracerColor: 0xfde047,
  },
  rpg: {
    id: 'rpg',
    name: 'Rocket Launcher (RPG)',
    shortName: 'RPG-7',
    slotType: 'primary',
    auto: false,
    fireInterval: 1.25,
    damage: 185,
    pellets: 1,
    hipSpread: 0.004,
    adsSpread: 0.0005,
    magSize: 1,
    reserveMax: 4,
    reloadDuration: 1.9,
    drawDuration: 0.4,
    recoilKick: 0.16,
    recoilPitch: 0.14,
    adsFov: 56,
    hipPos: [0.28, -0.21, -0.42],
    adsPos: [0.06, -0.08, -0.34],
    tracerColor: 0xff6b00,
  },
};

export interface BuiltWeaponModel {
  group: THREE.Group;
  magMesh: THREE.Mesh;
  muzzleAnchor: THREE.Object3D;
  muzzleFlashGroup: THREE.Group;
  dispose: () => void;
}

export function createWeaponModel(
  THREE_MOD: typeof import('three'),
  weaponId: WeaponId,
  includeMuzzleFlash = true
): BuiltWeaponModel {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const boxGeo = trackGeo(new THREE_MOD.BoxGeometry(1, 1, 1));
  const cylGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.5, 0.5, 1, 8));
  const coneGeo = trackGeo(new THREE_MOD.ConeGeometry(0.5, 1, 6));

  const gunMetal = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.72 })
  );
  const polymer = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75, metalness: 0.15 })
  );
  const steel = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.65 })
  );
  const sniperTan = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x8d7b5c, roughness: 0.65, metalness: 0.25 })
  );
  const shotgunWood = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.75, metalness: 0.1 })
  );
  const oliveTubeMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x4d5d32, roughness: 0.6, metalness: 0.35 })
  );
  const goldAccentMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.7,
    })
  );
  const sightDotMat = trackMat(
    new THREE_MOD.MeshBasicMaterial({ color: 0x22ff66 })
  );
  const redDotMat = trackMat(
    new THREE_MOD.MeshBasicMaterial({ color: 0xf43f5e })
  );
  const flashMat = trackMat(
    new THREE_MOD.MeshBasicMaterial({ color: 0xffd166 })
  );

  const group = new THREE_MOD.Group();
  let magMesh: THREE.Mesh;
  let muzzleZ = -0.58;
  let muzzleY = 0.014;

  if (weaponId === 'rpg') {
    const tube = new THREE_MOD.Mesh(cylGeo, oliveTubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.scale.set(0.088, 0.88, 0.088);
    tube.position.set(0, 0.02, 0.04);
    group.add(tube);

    const rearBell = new THREE_MOD.Mesh(coneGeo, gunMetal);
    rearBell.rotation.x = Math.PI / 2;
    rearBell.scale.set(0.115, 0.16, 0.115);
    rearBell.position.set(0, 0.02, 0.48);
    group.add(rearBell);

    const woodShield = new THREE_MOD.Mesh(cylGeo, shotgunWood);
    woodShield.rotation.x = Math.PI / 2;
    woodShield.scale.set(0.098, 0.28, 0.098);
    woodShield.position.set(0, 0.02, 0.02);
    group.add(woodShield);

    const grip = new THREE_MOD.Mesh(boxGeo, polymer);
    grip.scale.set(0.046, 0.12, 0.058);
    grip.position.set(0, -0.08, -0.14);
    grip.rotation.x = 0.2;
    group.add(grip);

    const frontGrip = new THREE_MOD.Mesh(boxGeo, polymer);
    frontGrip.scale.set(0.044, 0.11, 0.05);
    frontGrip.position.set(0, -0.075, -0.32);
    group.add(frontGrip);

    // Rocket warhead seated at front (acts as reloadable mag mesh!)
    magMesh = new THREE_MOD.Mesh(coneGeo, goldAccentMat);
    magMesh.rotation.x = -Math.PI / 2;
    magMesh.scale.set(0.11, 0.28, 0.11);
    magMesh.position.set(0, 0.02, -0.52);
    group.add(magMesh);

    const sightPost = new THREE_MOD.Mesh(boxGeo, sightDotMat);
    sightPost.scale.set(0.012, 0.048, 0.018);
    sightPost.position.set(-0.045, 0.085, -0.36);
    group.add(sightPost);

    muzzleZ = -0.66;
    muzzleY = 0.02;
  } else if (weaponId === 'sniper') {
    // Precision chassis
    const body = new THREE_MOD.Mesh(boxGeo, sniperTan);
    body.scale.set(0.068, 0.082, 0.46);
    group.add(body);

    const barrel = new THREE_MOD.Mesh(cylGeo, gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.scale.set(0.022, 0.54, 0.022);
    barrel.position.set(0, 0.018, -0.48);
    group.add(barrel);

    const brake = new THREE_MOD.Mesh(boxGeo, steel);
    brake.scale.set(0.044, 0.042, 0.08);
    brake.position.set(0, 0.018, -0.76);
    group.add(brake);

    const stock = new THREE_MOD.Mesh(boxGeo, polymer);
    stock.scale.set(0.056, 0.11, 0.28);
    stock.position.set(0, -0.02, 0.32);
    group.add(stock);

    const grip = new THREE_MOD.Mesh(boxGeo, polymer);
    grip.scale.set(0.045, 0.11, 0.055);
    grip.position.set(0, -0.08, 0.12);
    grip.rotation.x = 0.28;
    group.add(grip);

    magMesh = new THREE_MOD.Mesh(boxGeo, steel);
    magMesh.scale.set(0.045, 0.11, 0.085);
    magMesh.position.set(0, -0.08, -0.05);
    group.add(magMesh);

    // Tall magnified scope
    const scopeTube = new THREE_MOD.Mesh(cylGeo, gunMetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.scale.set(0.042, 0.28, 0.042);
    scopeTube.position.set(0, 0.088, -0.03);
    group.add(scopeTube);

    const scopeLens = new THREE_MOD.Mesh(cylGeo, sightDotMat);
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.scale.set(0.032, 0.01, 0.032);
    scopeLens.position.set(0, 0.088, -0.17);
    group.add(scopeLens);

    muzzleZ = -0.82;
    muzzleY = 0.018;
  } else if (weaponId === 'shotgun') {
    const receiver = new THREE_MOD.Mesh(boxGeo, gunMetal);
    receiver.scale.set(0.072, 0.088, 0.34);
    group.add(receiver);

    const barrel = new THREE_MOD.Mesh(cylGeo, steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.scale.set(0.032, 0.44, 0.032);
    barrel.position.set(0, 0.022, -0.36);
    group.add(barrel);

    const tube = new THREE_MOD.Mesh(cylGeo, gunMetal);
    tube.rotation.x = Math.PI / 2;
    tube.scale.set(0.028, 0.36, 0.028);
    tube.position.set(0, -0.015, -0.32);
    group.add(tube);

    const pump = new THREE_MOD.Mesh(boxGeo, shotgunWood);
    pump.scale.set(0.064, 0.06, 0.18);
    pump.position.set(0, -0.02, -0.28);
    group.add(pump);

    const stock = new THREE_MOD.Mesh(boxGeo, shotgunWood);
    stock.scale.set(0.056, 0.11, 0.25);
    stock.position.set(0, -0.03, 0.27);
    stock.rotation.x = 0.08;
    group.add(stock);

    magMesh = new THREE_MOD.Mesh(boxGeo, redDotMat);
    magMesh.scale.set(0.02, 0.055, 0.11);
    magMesh.position.set(0.042, 0.0, -0.02);
    group.add(magMesh);

    const bead = new THREE_MOD.Mesh(boxGeo, sightDotMat);
    bead.scale.set(0.012, 0.016, 0.016);
    bead.position.set(0, 0.058, -0.54);
    group.add(bead);

    muzzleZ = -0.6;
    muzzleY = 0.022;
  } else if (weaponId === 'smg') {
    const receiver = new THREE_MOD.Mesh(boxGeo, polymer);
    receiver.scale.set(0.06, 0.08, 0.26);
    group.add(receiver);

    const suppressor = new THREE_MOD.Mesh(cylGeo, gunMetal);
    suppressor.rotation.x = Math.PI / 2;
    suppressor.scale.set(0.036, 0.2, 0.036);
    suppressor.position.set(0, 0.01, -0.22);
    group.add(suppressor);

    const grip = new THREE_MOD.Mesh(boxGeo, polymer);
    grip.scale.set(0.042, 0.1, 0.05);
    grip.position.set(0, -0.075, 0.08);
    grip.rotation.x = 0.25;
    group.add(grip);

    const foregrip = new THREE_MOD.Mesh(boxGeo, steel);
    foregrip.scale.set(0.036, 0.085, 0.04);
    foregrip.position.set(0, -0.065, -0.12);
    group.add(foregrip);

    magMesh = new THREE_MOD.Mesh(boxGeo, steel);
    magMesh.scale.set(0.034, 0.19, 0.048);
    magMesh.position.set(0, -0.12, -0.03);
    magMesh.rotation.x = 0.14;
    group.add(magMesh);

    const optic = new THREE_MOD.Mesh(boxGeo, gunMetal);
    optic.scale.set(0.038, 0.036, 0.068);
    optic.position.set(0, 0.058, -0.01);
    group.add(optic);

    const dot = new THREE_MOD.Mesh(boxGeo, redDotMat);
    dot.scale.set(0.009, 0.009, 0.009);
    dot.position.set(0, 0.064, 0.015);
    group.add(dot);

    muzzleZ = -0.34;
    muzzleY = 0.01;
  } else if (weaponId === 'pistol') {
    const slide = new THREE_MOD.Mesh(boxGeo, gunMetal);
    slide.scale.set(0.042, 0.048, 0.22);
    slide.position.set(0, 0.016, -0.04);
    group.add(slide);

    const frame = new THREE_MOD.Mesh(boxGeo, polymer);
    frame.scale.set(0.038, 0.032, 0.19);
    frame.position.set(0, -0.018, -0.025);
    group.add(frame);

    const grip = new THREE_MOD.Mesh(boxGeo, polymer);
    grip.scale.set(0.036, 0.11, 0.052);
    grip.position.set(0, -0.075, 0.045);
    grip.rotation.x = 0.24;
    group.add(grip);

    magMesh = new THREE_MOD.Mesh(boxGeo, steel);
    magMesh.scale.set(0.03, 0.095, 0.044);
    magMesh.position.set(0, -0.085, 0.045);
    magMesh.rotation.x = 0.24;
    group.add(magMesh);

    const frontSight = new THREE_MOD.Mesh(boxGeo, sightDotMat);
    frontSight.scale.set(0.009, 0.012, 0.012);
    frontSight.position.set(0, 0.052, -0.14);
    group.add(frontSight);

    muzzleZ = -0.18;
    muzzleY = 0.016;
  } else {
    // Assault Rifle (default)
    const receiver = new THREE_MOD.Mesh(boxGeo, gunMetal);
    receiver.scale.set(0.065, 0.085, 0.36);
    group.add(receiver);

    const handguard = new THREE_MOD.Mesh(boxGeo, polymer);
    handguard.scale.set(0.058, 0.072, 0.24);
    handguard.position.set(0, 0.005, -0.28);
    group.add(handguard);

    const barrel = new THREE_MOD.Mesh(cylGeo, steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.scale.set(0.024, 0.26, 0.024);
    barrel.position.set(0, 0.012, -0.46);
    group.add(barrel);

    const stock = new THREE_MOD.Mesh(boxGeo, polymer);
    stock.scale.set(0.052, 0.105, 0.22);
    stock.position.set(0, -0.02, 0.26);
    group.add(stock);

    const grip = new THREE_MOD.Mesh(boxGeo, polymer);
    grip.scale.set(0.045, 0.11, 0.055);
    grip.position.set(0, -0.08, 0.09);
    grip.rotation.x = 0.28;
    group.add(grip);

    magMesh = new THREE_MOD.Mesh(boxGeo, steel);
    magMesh.scale.set(0.042, 0.16, 0.068);
    magMesh.position.set(0, -0.11, -0.06);
    magMesh.rotation.x = -0.18;
    group.add(magMesh);

    const optic = new THREE_MOD.Mesh(boxGeo, gunMetal);
    optic.scale.set(0.044, 0.042, 0.09);
    optic.position.set(0, 0.062, 0.01);
    group.add(optic);

    const sightDot = new THREE_MOD.Mesh(boxGeo, sightDotMat);
    sightDot.scale.set(0.01, 0.01, 0.01);
    sightDot.position.set(0, 0.066, 0.04);
    group.add(sightDot);

    muzzleZ = -0.6;
    muzzleY = 0.012;
  }

  const muzzleAnchor = new THREE_MOD.Object3D();
  muzzleAnchor.position.set(0, muzzleY, muzzleZ);
  group.add(muzzleAnchor);

  const muzzleFlashGroup = new THREE_MOD.Group();
  muzzleFlashGroup.position.copy(muzzleAnchor.position);
  muzzleFlashGroup.visible = false;

  if (includeMuzzleFlash) {
    const flashCone = new THREE_MOD.Mesh(coneGeo, flashMat);
    flashCone.rotation.x = -Math.PI / 2;
    flashCone.scale.set(0.1, 0.22, 0.1);
    flashCone.position.z = -0.1;
    muzzleFlashGroup.add(flashCone);

    const fc1 = new THREE_MOD.Mesh(boxGeo, flashMat);
    fc1.scale.set(0.18, 0.04, 0.04);
    const fc2 = new THREE_MOD.Mesh(boxGeo, flashMat);
    fc2.scale.set(0.04, 0.18, 0.04);
    muzzleFlashGroup.add(fc1, fc2);
  }
  group.add(muzzleFlashGroup);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { group, magMesh, muzzleAnchor, muzzleFlashGroup, dispose };
}
