import type * as THREE from 'three';
import { createSeededRandom } from './prng';
import { THEME_PALETTES, type ThemePalette } from './themes';
import type {
  AABB,
  CityBuildResult,
  CityTheme,
  ExplosiveBarrelData,
  JumpPadData,
  RampCollider,
  SupplyStationData,
} from './types';

const ROAD_COORDS = [-92, -46, 0, 46, 92] as const;
const BLOCK_CENTERS = [-69, -23, 23, 69] as const;
const ROAD_WIDTH = 12;
const BLOCK_SIZE = 34;
const SIDEWALK_HEIGHT = 0.2;

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  colorHex?: number;
}

interface ReservedRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function rectsOverlap(a: ReservedRect, b: ReservedRect, margin = 0): boolean {
  return !(
    a.maxX + margin <= b.minX ||
    a.minX - margin >= b.maxX ||
    a.maxZ + margin <= b.minZ ||
    a.minZ - margin >= b.maxZ
  );
}

export function buildCity(
  THREE_MOD: typeof import('three'),
  seed: number,
  themeName: CityTheme,
  isSoftwareGl: boolean
): CityBuildResult {
  const layoutRng = createSeededRandom(seed);
  const crateRng = createSeededRandom((seed ^ 0x517cc1b7) >>> 0);
  const styleRng = createSeededRandom((seed ^ 0x9e3779b9) >>> 0);
  const palette: ThemePalette = THEME_PALETTES[themeName];
  const root = new THREE_MOD.Group();
  root.name = 'CityRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const colliders: AABB[] = [];
  const ramps: RampCollider[] = [];
  const jumpPads: JumpPadData[] = [];
  const supplyStations: SupplyStationData[] = [];
  const barrels: ExplosiveBarrelData[] = [];
  const reservedZones: ReservedRect[] = [];

  // Keep central spawn intersection (0, 0) open
  reservedZones.push({ minX: -9, maxX: 9, minZ: -9, maxZ: 9 });

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Pure Three.js basic geometries
  const unitBoxGeo = trackGeo(new THREE_MOD.BoxGeometry(1, 1, 1));
  const unitPlaneGeo = trackGeo(new THREE_MOD.PlaneGeometry(1, 1));
  const unitCylGeo = trackGeo(new THREE_MOD.CylinderGeometry(0.5, 0.5, 1, 10));
  const unitConeGeo = trackGeo(new THREE_MOD.ConeGeometry(0.5, 1, 8));
  const unitIcoGeo = trackGeo(new THREE_MOD.IcosahedronGeometry(0.5, 0));

  // 1. Distant Horizon Skirt
  const skirtGeo = trackGeo(new THREE_MOD.PlaneGeometry(900, 900));
  const skirtMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.horizonSkirtColor,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const skirtMesh = new THREE_MOD.Mesh(skirtGeo, skirtMat);
  skirtMesh.rotation.x = -Math.PI / 2;
  skirtMesh.position.y = -0.06;
  root.add(skirtMesh);

  // 2. Main 200x200 Ground Plane
  const groundGeo = trackGeo(new THREE_MOD.PlaneGeometry(200, 200));
  const groundMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.groundColor,
      roughness: palette.groundRoughness,
      metalness: 0.04,
    })
  );
  const groundMesh = new THREE_MOD.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = true;
  root.add(groundMesh);

  // 3. Road Grid (non-overlapping PlaneGeometry segments)
  const roadMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.roadColor,
      roughness: palette.roadRoughness,
      metalness: palette.roadMetalness,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const nsRoadGeo = trackGeo(new THREE_MOD.PlaneGeometry(ROAD_WIDTH, 200));
  for (const rx of ROAD_COORDS) {
    const road = new THREE_MOD.Mesh(nsRoadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(rx, 0.02, 0);
    road.receiveShadow = true;
    root.add(road);
  }

  const ewSegGeo = trackGeo(new THREE_MOD.PlaneGeometry(BLOCK_SIZE, ROAD_WIDTH));
  for (const bx of BLOCK_CENTERS) {
    for (const rz of ROAD_COORDS) {
      const seg = new THREE_MOD.Mesh(ewSegGeo, roadMat);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(bx, 0.02, rz);
      seg.receiveShadow = true;
      root.add(seg);
    }
  }

  // Road Markings
  const markingInstances: InstanceTransform[] = [];
  for (const rx of ROAD_COORDS) {
    for (const bz of BLOCK_CENTERS) {
      for (let offset = -13.5; offset <= 13.5; offset += 4.5) {
        markingInstances.push({ x: rx, y: 0.035, z: bz + offset, sx: 0.28, sy: 2.1, sz: 1 });
      }
    }
  }
  for (const rz of ROAD_COORDS) {
    for (const bx of BLOCK_CENTERS) {
      for (let offset = -13.5; offset <= 13.5; offset += 4.5) {
        markingInstances.push({ x: bx + offset, y: 0.035, z: rz, sx: 2.1, sy: 0.28, sz: 1 });
      }
      for (let c = -4; c <= 4; c += 2) {
        markingInstances.push({ x: bx - 16.0, y: 0.035, z: rz + c, sx: 1.5, sy: 0.55, sz: 1 });
        markingInstances.push({ x: bx + 16.0, y: 0.035, z: rz + c, sx: 1.5, sy: 0.55, sz: 1 });
      }
    }
  }

  const markingMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.roadMarkingColor,
      emissive: palette.roadMarkingEmissive,
      emissiveIntensity: palette.roadMarkingEmissiveIntensity,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const markingInstanced = new THREE_MOD.InstancedMesh(
    unitPlaneGeo,
    markingMat,
    markingInstances.length
  );
  const dummy = new THREE_MOD.Object3D();
  markingInstances.forEach((m, i) => {
    dummy.position.set(m.x, m.y, m.z);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(m.sx, m.sy, 1);
    dummy.updateMatrix();
    markingInstanced.setMatrixAt(i, dummy.matrix);
  });
  markingInstanced.instanceMatrix.needsUpdate = true;
  markingInstanced.computeBoundingSphere();
  root.add(markingInstanced);

  // 4. Perimeter Boundary Curbs around 200x200
  const boundaryMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.curbColor,
      roughness: 0.85,
      metalness: 0.1,
    })
  );
  const borderWalls: Array<[number, number, number, number]> = [
    [0, -100.4, 201.6, 0.8],
    [0, 100.4, 201.6, 0.8],
    [-100.4, 0, 0.8, 200],
    [100.4, 0, 0.8, 200],
  ];
  for (const [bx, bz, bw, bd] of borderWalls) {
    const wall = new THREE_MOD.Mesh(unitBoxGeo, boundaryMat);
    wall.scale.set(bw, 1.4, bd);
    wall.position.set(bx, 0.7, bz);
    wall.castShadow = false;
    wall.receiveShadow = true;
    root.add(wall);
    colliders.push({
      minX: bx - bw / 2,
      maxX: bx + bw / 2,
      minY: 0,
      maxY: 1.4,
      minZ: bz - bd / 2,
      maxZ: bz + bd / 2,
      kind: 'boundary',
    });
  }

  // 5. 16 Sidewalk City Blocks
  const sidewalkMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.sidewalkColor,
      roughness: palette.sidewalkRoughness,
      metalness: 0.05,
    })
  );
  const sidewalkInstanced = new THREE_MOD.InstancedMesh(unitBoxGeo, sidewalkMat, 16);
  sidewalkInstanced.receiveShadow = true;
  let swIndex = 0;
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      dummy.position.set(bx, SIDEWALK_HEIGHT / 2, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(BLOCK_SIZE, SIDEWALK_HEIGHT, BLOCK_SIZE);
      dummy.updateMatrix();
      sidewalkInstanced.setMatrixAt(swIndex++, dummy.matrix);

      colliders.push({
        minX: bx - BLOCK_SIZE / 2,
        maxX: bx + BLOCK_SIZE / 2,
        minY: 0,
        maxY: SIDEWALK_HEIGHT,
        minZ: bz - BLOCK_SIZE / 2,
        maxZ: bz + BLOCK_SIZE / 2,
        kind: 'sidewalk',
      });
    }
  }
  sidewalkInstanced.instanceMatrix.needsUpdate = true;
  sidewalkInstanced.computeBoundingSphere();
  root.add(sidewalkInstanced);

  // 6. Place 4 Glowing Green Jump Pads
  const padCandidates: Array<{ x: number; z: number }> = [
    { x: -10.5, z: -10.5 },
    { x: 10.5, z: -10.5 },
    { x: -35.5 + layoutRng.range(-2, 2), z: 35.5 + layoutRng.range(-2, 2) },
    { x: 35.5 + layoutRng.range(-2, 2), z: 35.5 + layoutRng.range(-2, 2) },
  ];

  const padBaseMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 })
  );
  const padGlowMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: 0x22ff66,
      emissive: 0x10ff55,
      emissiveIntensity: 2.2,
      roughness: 0.25,
      metalness: 0.2,
    })
  );
  const padRingMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22ff66,
      emissiveIntensity: 1.8,
      roughness: 0.2,
      side: THREE_MOD.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  const padBaseGeo = trackGeo(new THREE_MOD.CylinderGeometry(2.1, 2.4, 0.26, 8));
  const padPlateGeo = trackGeo(new THREE_MOD.CylinderGeometry(1.55, 1.65, 0.14, 8));
  const padRingGeo = trackGeo(new THREE_MOD.CylinderGeometry(1.45, 1.45, 0.18, 8, 1, true));
  const padConeGeo = trackGeo(new THREE_MOD.ConeGeometry(0.55, 0.9, 6));

  padCandidates.forEach((pos, idx) => {
    const padGroup = new THREE_MOD.Group();
    const baseY = SIDEWALK_HEIGHT;
    padGroup.position.set(pos.x, baseY, pos.z);

    const baseMesh = new THREE_MOD.Mesh(padBaseGeo, padBaseMat);
    baseMesh.position.y = 0.13;
    baseMesh.castShadow = false;
    baseMesh.receiveShadow = true;
    padGroup.add(baseMesh);

    const plateMesh = new THREE_MOD.Mesh(padPlateGeo, padGlowMat);
    plateMesh.position.y = 0.28;
    padGroup.add(plateMesh);

    for (let c = 0; c < 4; c++) {
      const angle = (c * Math.PI) / 2 + Math.PI / 4;
      const bumper = new THREE_MOD.Mesh(unitBoxGeo, padBaseMat);
      bumper.scale.set(0.45, 0.36, 0.45);
      bumper.position.set(Math.cos(angle) * 1.9, 0.18, Math.sin(angle) * 1.9);
      bumper.rotation.y = angle;
      padGroup.add(bumper);
    }

    const beaconRing = new THREE_MOD.Mesh(padRingGeo, padRingMat);
    beaconRing.position.y = 0.7;
    padGroup.add(beaconRing);

    const beaconCone = new THREE_MOD.Mesh(padConeGeo, padGlowMat);
    beaconCone.position.y = 1.35;
    padGroup.add(beaconCone);

    root.add(padGroup);

    reservedZones.push({
      minX: pos.x - 3.6,
      maxX: pos.x + 3.6,
      minZ: pos.z - 3.6,
      maxZ: pos.z + 3.6,
    });

    jumpPads.push({
      id: idx,
      x: pos.x,
      y: baseY,
      z: pos.z,
      radius: 1.95,
      topY: baseY + 0.35,
      launchVelocity: 35.5,
      beaconRing,
      beaconCone,
      padPlate: plateMesh,
      pulseTimer: 0,
    });
  });

  // 7. Place 4 Glowing Supply Stations (Green Cross Medkit Booths & Yellow Ammo Crates)
  const supplyLocations: Array<{ x: number; z: number }> = [
    { x: 18.0, z: -14.5 }, // Inside Market Plaza
    { x: -55.5, z: -55.5 }, // NW district corner
    { x: -55.5, z: 55.5 }, // SW district corner
    { x: 55.5, z: 55.5 }, // SE district corner
  ];

  const medBoothMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.15 })
  );
  const medCrossMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 1.9,
      roughness: 0.25,
    })
  );
  const ammoCrateMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.55,
      roughness: 0.4,
      metalness: 0.3,
    })
  );
  const ammoBandMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.5 })
  );

  supplyLocations.forEach((loc, idx) => {
    const group = new THREE_MOD.Group();
    const baseY = SIDEWALK_HEIGHT;
    group.position.set(loc.x, baseY, loc.z);

    // Base platform
    const plinth = new THREE_MOD.Mesh(unitBoxGeo, padBaseMat);
    plinth.scale.set(3.2, 0.14, 2.2);
    plinth.position.y = 0.07;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Medkit booth pedestal
    const booth = new THREE_MOD.Mesh(unitBoxGeo, medBoothMat);
    booth.scale.set(1.15, 1.35, 1.15);
    booth.position.set(-0.65, 0.8, 0);
    booth.castShadow = false;
    group.add(booth);

    // Rotating glowing Green Cross above booth
    const crossGroup = new THREE_MOD.Group();
    crossGroup.position.set(-0.65, 2.05, 0);
    const barV = new THREE_MOD.Mesh(unitBoxGeo, medCrossMat);
    barV.scale.set(0.28, 0.9, 0.24);
    const barH = new THREE_MOD.Mesh(unitBoxGeo, medCrossMat);
    barH.scale.set(0.9, 0.28, 0.24);
    crossGroup.add(barV, barH);
    group.add(crossGroup);

    // Yellow Ammo Crate beside medkit booth
    const ammoBox = new THREE_MOD.Mesh(unitBoxGeo, ammoCrateMat);
    ammoBox.scale.set(1.1, 0.78, 0.85);
    ammoBox.position.set(0.75, 0.52, 0.1);
    ammoBox.castShadow = false;
    group.add(ammoBox);

    const strap = new THREE_MOD.Mesh(unitBoxGeo, ammoBandMat);
    strap.scale.set(1.14, 0.14, 0.89);
    strap.position.set(0.75, 0.65, 0.1);
    group.add(strap);

    const smallAmmo = new THREE_MOD.Mesh(unitBoxGeo, ammoCrateMat);
    smallAmmo.scale.set(0.65, 0.45, 0.55);
    smallAmmo.position.set(0.75, 1.12, 0.1);
    smallAmmo.rotation.y = 0.25;
    smallAmmo.castShadow = false;
    group.add(smallAmmo);

    root.add(group);

    colliders.push({
      minX: loc.x - 1.25,
      maxX: loc.x - 0.05,
      minY: baseY,
      maxY: baseY + 1.45,
      minZ: loc.z - 0.6,
      maxZ: loc.z + 0.6,
      kind: 'prop',
    });
    colliders.push({
      minX: loc.x + 0.2,
      maxX: loc.x + 1.3,
      minY: baseY,
      maxY: baseY + 0.95,
      minZ: loc.z - 0.35,
      maxZ: loc.z + 0.55,
      kind: 'prop',
    });

    reservedZones.push({
      minX: loc.x - 2.8,
      maxX: loc.x + 2.8,
      minZ: loc.z - 2.4,
      maxZ: loc.z + 2.4,
    });

    supplyStations.push({
      id: idx,
      x: loc.x,
      y: baseY,
      z: loc.z,
      radius: 2.75,
      crossMesh: crossGroup,
      cooldown: 0,
    });
  });

  // 8. Market Plaza (Block 9: center at (23, -23))
  const marketCenter = { x: 23, z: -23 };
  const marketZoneRect: ReservedRect = { minX: 6, maxX: 40, minZ: -40, maxZ: -6 };

  // Decorative plaza paving slab
  const plazaTileMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: themeName === 'Cyberpunk Night' ? 0x1e293b : themeName === 'Desert Outpost' ? 0xcab08a : 0xe2e8f0,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const plazaSlab = new THREE_MOD.Mesh(unitBoxGeo, plazaTileMat);
  plazaSlab.scale.set(28, 0.06, 28);
  plazaSlab.position.set(marketCenter.x, SIDEWALK_HEIGHT + 0.03, marketCenter.z);
  plazaSlab.receiveShadow = true;
  root.add(plazaSlab);

  // Central Market Fountain / Monument
  const fountainMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: palette.roofTrimColor, roughness: 0.6, metalness: 0.25 })
  );
  const waterMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: themeName === 'Cyberpunk Night' ? 0x00f5ff : 0x38bdf8,
      emissive: themeName === 'Cyberpunk Night' ? 0x00d8ff : 0x0284c7,
      emissiveIntensity: themeName === 'Cyberpunk Night' ? 1.1 : 0.25,
      roughness: 0.15,
      metalness: 0.4,
    })
  );
  const fountainBase = new THREE_MOD.Mesh(unitCylGeo, fountainMat);
  fountainBase.scale.set(5.2, 0.65, 5.2);
  fountainBase.position.set(marketCenter.x, SIDEWALK_HEIGHT + 0.35, marketCenter.z);
  fountainBase.castShadow = false;
  fountainBase.receiveShadow = true;
  root.add(fountainBase);

  const fountainWater = new THREE_MOD.Mesh(unitCylGeo, waterMat);
  fountainWater.scale.set(4.5, 0.12, 4.5);
  fountainWater.position.set(marketCenter.x, SIDEWALK_HEIGHT + 0.68, marketCenter.z);
  root.add(fountainWater);

  const fountainPillar = new THREE_MOD.Mesh(unitCylGeo, fountainMat);
  fountainPillar.scale.set(1.1, 2.2, 1.1);
  fountainPillar.position.set(marketCenter.x, SIDEWALK_HEIGHT + 1.4, marketCenter.z);
  fountainPillar.castShadow = false;
  root.add(fountainPillar);

  const fountainCap = new THREE_MOD.Mesh(unitConeGeo, waterMat);
  fountainCap.scale.set(1.6, 1.0, 1.6);
  fountainCap.position.set(marketCenter.x, SIDEWALK_HEIGHT + 2.9, marketCenter.z);
  root.add(fountainCap);

  colliders.push({
    minX: marketCenter.x - 2.6,
    maxX: marketCenter.x + 2.6,
    minY: SIDEWALK_HEIGHT,
    maxY: SIDEWALK_HEIGHT + 0.8,
    minZ: marketCenter.z - 2.6,
    maxZ: marketCenter.z + 2.6,
    kind: 'prop',
  });

  // Market Stalls with Colorful Canopies + Benches
  const canopyPalette =
    themeName === 'Cyberpunk Night'
      ? [0x00f5ff, 0xff2a85, 0x8b5cf6, 0x22d3ee]
      : themeName === 'Desert Outpost'
      ? [0xd97706, 0xb91c1c, 0x0f766e, 0xca8a04]
      : [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0xec4899];

  const woodMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.82 })
  );
  const stallPositions: Array<{ x: number; z: number; rotY: number }> = [
    { x: 15.5, z: -27.5, rotY: 0 },
    { x: 23.0, z: -32.5, rotY: 0 },
    { x: 31.5, z: -27.5, rotY: Math.PI / 2 },
    { x: 31.5, z: -18.5, rotY: Math.PI / 2 },
    { x: 24.5, z: -13.5, rotY: 0 },
    { x: 14.5, z: -21.5, rotY: Math.PI / 2 },
  ];

  stallPositions.forEach((sp, idx) => {
    const canopyColor = canopyPalette[idx % canopyPalette.length];
    const stallGroup = new THREE_MOD.Group();
    stallGroup.position.set(sp.x, SIDEWALK_HEIGHT, sp.z);
    stallGroup.rotation.y = sp.rotY;

    // Counter table
    const counter = new THREE_MOD.Mesh(unitBoxGeo, woodMat);
    counter.scale.set(3.2, 0.95, 1.35);
    counter.position.y = 0.475;
    counter.castShadow = false;
    counter.receiveShadow = true;
    stallGroup.add(counter);

    // 4 Canopy support posts
    for (const px of [-1.45, 1.45]) {
      for (const pz of [-0.55, 0.55]) {
        const post = new THREE_MOD.Mesh(unitCylGeo, woodMat);
        post.scale.set(0.12, 2.5, 0.12);
        post.position.set(px, 1.25, pz);
        stallGroup.add(post);
      }
    }

    // Slanted colorful canopy awning
    const canopyMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: canopyColor,
        emissive: themeName === 'Cyberpunk Night' ? canopyColor : 0x000000,
        emissiveIntensity: themeName === 'Cyberpunk Night' ? 0.35 : 0,
        roughness: 0.65,
      })
    );
    const canopy = new THREE_MOD.Mesh(unitBoxGeo, canopyMat);
    canopy.scale.set(3.6, 0.16, 2.2);
    canopy.position.set(0, 2.55, 0);
    canopy.rotation.x = 0.14;
    canopy.castShadow = false;
    stallGroup.add(canopy);

    // White accent stripe across canopy
    const stripe = new THREE_MOD.Mesh(unitBoxGeo, medBoothMat);
    stripe.scale.set(3.62, 0.18, 0.45);
    stripe.position.set(0, 2.57, 0);
    stripe.rotation.x = 0.14;
    stallGroup.add(stripe);

    root.add(stallGroup);

    const halfW = sp.rotY === 0 ? 1.7 : 0.8;
    const halfD = sp.rotY === 0 ? 0.8 : 1.7;
    colliders.push({
      minX: sp.x - halfW,
      maxX: sp.x + halfW,
      minY: SIDEWALK_HEIGHT,
      maxY: SIDEWALK_HEIGHT + 1.1,
      minZ: sp.z - halfD,
      maxZ: sp.z + halfD,
      kind: 'prop',
    });
    reservedZones.push({
      minX: sp.x - halfW - 0.8,
      maxX: sp.x + halfW + 0.8,
      minZ: sp.z - halfD - 0.8,
      maxZ: sp.z + halfD + 0.8,
    });
  });

  // Market Plaza Benches
  const benchPositions: Array<[number, number, number]> = [
    [19.2, -23.0, Math.PI / 2],
    [26.8, -23.0, Math.PI / 2],
    [23.0, -19.2, 0],
    [23.0, -26.8, 0],
  ];
  for (const [bx, bz, rot] of benchPositions) {
    const bench = new THREE_MOD.Group();
    bench.position.set(bx, SIDEWALK_HEIGHT, bz);
    bench.rotation.y = rot;

    const seat = new THREE_MOD.Mesh(unitBoxGeo, woodMat);
    seat.scale.set(2.2, 0.14, 0.65);
    seat.position.y = 0.46;
    seat.castShadow = false;
    bench.add(seat);

    const back = new THREE_MOD.Mesh(unitBoxGeo, woodMat);
    back.scale.set(2.2, 0.5, 0.12);
    back.position.set(0, 0.72, -0.26);
    bench.add(back);

    for (const lx of [-0.9, 0.9]) {
      const leg = new THREE_MOD.Mesh(unitBoxGeo, padBaseMat);
      leg.scale.set(0.14, 0.45, 0.55);
      leg.position.set(lx, 0.225, 0);
      bench.add(leg);
    }
    root.add(bench);

    const hw = rot === 0 ? 1.15 : 0.4;
    const hd = rot === 0 ? 0.4 : 1.15;
    colliders.push({
      minX: bx - hw,
      maxX: bx + hw,
      minY: SIDEWALK_HEIGHT,
      maxY: SIDEWALK_HEIGHT + 0.85,
      minZ: bz - hd,
      maxZ: bz + hd,
      kind: 'prop',
    });
  }

  // Reserve Market Plaza so no skyscrapers spawn inside it
  reservedZones.push(marketZoneRect);

  // 9. Collect Procedural Instance Lists for Buildings, Windows, Neon Edges, Crates, Ramps
  const windowInstances: InstanceTransform[] = [];
  const neonCyanInstances: InstanceTransform[] = [];
  const neonPinkInstances: InstanceTransform[] = [];
  const ribInstances: InstanceTransform[] = [];
  const rooftopPositions: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; y: number }> = [];

  const roofTrimMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.roofTrimColor,
      roughness: 0.78,
      metalness: 0.25,
    })
  );
  const darkDetailMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: themeName === 'Desert Outpost' ? 0x5c4a38 : 0x1e293b,
      roughness: 0.7,
      metalness: 0.35,
    })
  );
  const rampMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.rampColor,
      roughness: 0.72,
      metalness: 0.25,
    })
  );
  const rampRailMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: palette.rampRailColor,
      emissive: themeName === 'Cyberpunk Night' ? palette.rampRailColor : 0x000000,
      emissiveIntensity: themeName === 'Cyberpunk Night' ? 1.1 : 0,
      roughness: 0.45,
      metalness: 0.4,
    })
  );

  const buildingMatPool = new Map<number, THREE.MeshStandardMaterial>();
  const getBuildingMat = (colorHex: number) => {
    let mat = buildingMatPool.get(colorHex);
    if (!mat) {
      mat = trackMat(
        new THREE_MOD.MeshStandardMaterial({
          color: colorHex,
          roughness: palette.buildingRoughness,
          metalness: palette.buildingMetalness,
        })
      );
      buildingMatPool.set(colorHex, mat);
    }
    return mat;
  };

  const trimBoxInstances: InstanceTransform[] = [];
  const trimCylInstances: InstanceTransform[] = [];
  const darkBoxInstances: InstanceTransform[] = [];
  const darkCylInstances: InstanceTransform[] = [];
  const railConeInstances: InstanceTransform[] = [];

  let buildingCount = 0;
  let rampCount = 0;

  const createBuilding = (
    cx: number,
    cz: number,
    width: number,
    depth: number,
    height: number,
    hasRampCandidate: boolean
  ) => {
    const baseY = SIDEWALK_HEIGHT;
    const colorHex = styleRng.pick(palette.buildingColors);
    const bMat = getBuildingMat(colorHex);

    const plinthH = Math.min(0.85, height * 0.14);
    trimBoxInstances.push({
      x: cx,
      y: baseY + plinthH / 2,
      z: cz,
      sx: width + 0.3,
      sy: plinthH,
      sz: depth + 0.3,
    });

    const mainH = height;
    const mainMesh = new THREE_MOD.Mesh(unitBoxGeo, bMat);
    mainMesh.scale.set(width, mainH, depth);
    mainMesh.position.set(cx, baseY + mainH / 2, cz);
    mainMesh.castShadow = !isSoftwareGl;
    mainMesh.receiveShadow = true;
    root.add(mainMesh);

    const parapetH = 0.28;
    trimBoxInstances.push({
      x: cx,
      y: baseY + mainH - parapetH / 2 + 0.04,
      z: cz,
      sx: width + 0.25,
      sy: parapetH,
      sz: depth + 0.25,
    });

    const topY = baseY + mainH;

    colliders.push({
      minX: cx - width / 2,
      maxX: cx + width / 2,
      minY: baseY,
      maxY: topY,
      minZ: cz - depth / 2,
      maxZ: cz + depth / 2,
      kind: 'building',
    });

    reservedZones.push({
      minX: cx - width / 2 - 0.6,
      maxX: cx + width / 2 + 0.6,
      minZ: cz - depth / 2 - 0.6,
      maxZ: cz + depth / 2 + 0.6,
    });

    rooftopPositions.push({
      minX: cx - width / 2,
      maxX: cx + width / 2,
      minZ: cz - depth / 2,
      maxZ: cz + depth / 2,
      y: topY,
    });

    if (!hasRampCandidate && height >= 10 && layoutRng.chance(0.55)) {
      const tierW = width * layoutRng.range(0.52, 0.68);
      const tierD = depth * layoutRng.range(0.52, 0.68);
      const tierH = layoutRng.range(2.5, 5.2);
      const tier = new THREE_MOD.Mesh(unitBoxGeo, bMat);
      tier.scale.set(tierW, tierH, tierD);
      tier.position.set(cx, topY + tierH / 2, cz);
      tier.castShadow = !isSoftwareGl;
      tier.receiveShadow = true;
      root.add(tier);

      colliders.push({
        minX: cx - tierW / 2,
        maxX: cx + tierW / 2,
        minY: topY,
        maxY: topY + tierH,
        minZ: cz - tierD / 2,
        maxZ: cz + tierD / 2,
        kind: 'building',
      });

      if (styleRng.chance(0.65)) {
        const mastH = styleRng.range(2.0, 3.8);
        darkCylInstances.push({
          x: cx,
          y: topY + tierH + mastH / 2,
          z: cz,
          sx: 0.22,
          sy: mastH,
          sz: 0.22,
        });
        railConeInstances.push({
          x: cx,
          y: topY + tierH + mastH + 0.45,
          z: cz,
          sx: 0.45,
          sy: 0.9,
          sz: 0.45,
        });
      }
    } else if (!hasRampCandidate && styleRng.chance(0.65)) {
      if (themeName === 'Desert Outpost' && styleRng.chance(0.6)) {
        const tankR = Math.min(width, depth) * 0.22;
        const tankH = styleRng.range(1.6, 2.6);
        darkCylInstances.push({
          x: cx + width * 0.22,
          y: topY + tankH / 2,
          z: cz - depth * 0.2,
          sx: tankR * 2,
          sy: tankH,
          sz: tankR * 2,
        });
        railConeInstances.push({
          x: cx - width * 0.22,
          y: topY + 0.35,
          z: cz + depth * 0.22,
          sx: 1.2,
          sy: 0.7,
          sz: 1.2,
        });
      } else {
        darkBoxInstances.push({
          x: cx + width * 0.2,
          y: topY + 0.47,
          z: cz - depth * 0.18,
          sx: 1.8,
          sy: 0.95,
          sz: 1.4,
        });
        trimCylInstances.push({
          x: cx - width * 0.22,
          y: topY + 0.35,
          z: cz + depth * 0.2,
          sx: 0.55,
          sy: 0.7,
          sz: 0.55,
        });
      }
    }

    if (themeName === 'Cyberpunk Night') {
      const edgeTarget = styleRng.chance(0.5) ? neonCyanInstances : neonPinkInstances;
      const altTarget = edgeTarget === neonCyanInstances ? neonPinkInstances : neonCyanInstances;
      const t = 0.14;
      const hw = width / 2 + 0.04;
      const hd = depth / 2 + 0.04;

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          edgeTarget.push({
            x: cx + sx * hw,
            y: baseY + mainH / 2,
            z: cz + sz * hd,
            sx: t,
            sy: mainH,
            sz: t,
          });
        }
      }
      edgeTarget.push({ x: cx, y: topY + 0.04, z: cz - hd, sx: width + 0.2, sy: t, sz: t });
      edgeTarget.push({ x: cx, y: topY + 0.04, z: cz + hd, sx: width + 0.2, sy: t, sz: t });
      edgeTarget.push({ x: cx - hw, y: topY + 0.04, z: cz, sx: t, sy: t, sz: depth + 0.2 });
      edgeTarget.push({ x: cx + hw, y: topY + 0.04, z: cz, sx: t, sy: t, sz: depth + 0.2 });

      const floors = Math.max(1, Math.floor((mainH - 1.6) / 2.4));
      for (let f = 0; f < floors; f++) {
        const wy = baseY + 1.8 + f * 2.4;
        const stripW = width * 0.74;
        const stripD = depth * 0.74;
        altTarget.push({ x: cx, y: wy, z: cz + depth / 2 + 0.06, sx: stripW, sy: 0.26, sz: 0.08 });
        altTarget.push({ x: cx, y: wy, z: cz - depth / 2 - 0.06, sx: stripW, sy: 0.26, sz: 0.08 });
        altTarget.push({ x: cx + width / 2 + 0.06, y: wy, z: cz, sx: 0.08, sy: 0.26, sz: stripD });
        altTarget.push({ x: cx - width / 2 - 0.06, y: wy, z: cz, sx: 0.08, sy: 0.26, sz: stripD });
      }
    } else if (themeName === 'Downtown Day') {
      const floors = Math.max(1, Math.floor((mainH - 1.5) / 2.2));
      const colsX = Math.max(2, Math.floor((width - 1.4) / 2.0));
      const colsZ = Math.max(2, Math.floor((depth - 1.4) / 2.0));
      for (let f = 0; f < floors; f++) {
        const wy = baseY + 1.6 + f * 2.2;
        for (let ix = 0; ix < colsX; ix++) {
          const wx = cx - ((colsX - 1) * 1.9) / 2 + ix * 1.9;
          windowInstances.push({ x: wx, y: wy, z: cz + depth / 2 + 0.05, sx: 0.95, sy: 1.15, sz: 0.1 });
          windowInstances.push({ x: wx, y: wy, z: cz - depth / 2 - 0.05, sx: 0.95, sy: 1.15, sz: 0.1 });
        }
        for (let iz = 0; iz < colsZ; iz++) {
          const wz = cz - ((colsZ - 1) * 1.9) / 2 + iz * 1.9;
          windowInstances.push({ x: cx + width / 2 + 0.05, y: wy, z: wz, sx: 0.1, sy: 1.15, sz: 0.95 });
          windowInstances.push({ x: cx - width / 2 - 0.05, y: wy, z: wz, sx: 0.1, sy: 1.15, sz: 0.95 });
        }
      }
    } else {
      const floors = Math.max(1, Math.floor((mainH - 1.5) / 2.8));
      for (let f = 0; f < floors; f++) {
        const wy = baseY + 1.8 + f * 2.8;
        windowInstances.push({ x: cx, y: wy, z: cz + depth / 2 + 0.05, sx: width * 0.58, sy: 0.45, sz: 0.1 });
        windowInstances.push({ x: cx, y: wy, z: cz - depth / 2 - 0.05, sx: width * 0.58, sy: 0.45, sz: 0.1 });
        windowInstances.push({ x: cx + width / 2 + 0.05, y: wy, z: cz, sx: 0.1, sy: 0.45, sz: depth * 0.58 });
        windowInstances.push({ x: cx - width / 2 - 0.05, y: wy, z: cz, sx: 0.1, sy: 0.45, sz: depth * 0.58 });
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          ribInstances.push({
            x: cx + sx * (width / 2),
            y: baseY + mainH * 0.35,
            z: cz + sz * (depth / 2),
            sx: 0.55,
            sy: mainH * 0.7,
            sz: 0.55,
            colorHex: palette.roofTrimColor,
          });
        }
      }
    }

    buildingCount++;
    return { cx, cz, width, depth, topY };
  };

  const createRampToBuilding = (
    b: { cx: number; cz: number; width: number; depth: number; topY: number },
    side: 'north' | 'south' | 'east' | 'west'
  ) => {
    const baseY = SIDEWALK_HEIGHT;
    const topY = b.topY;
    const rise = topY - baseY;
    const run = Math.max(9.0, rise * 1.9);
    const rampW = 3.8;
    const deckThickness = 0.32;
    const hyp = Math.hypot(run, rise);
    const theta = Math.atan2(rise, run);

    let minX = 0;
    let maxX = 0;
    let minZ = 0;
    let maxZ = 0;
    let axis: 'x' | 'z' = 'z';
    let dir: 1 | -1 = 1;
    let midX = b.cx;
    let midZ = b.cz;
    let rotX = 0;
    let rotZ = 0;

    if (side === 'south') {
      minX = b.cx - rampW / 2;
      maxX = b.cx + rampW / 2;
      minZ = b.cz + b.depth / 2;
      maxZ = minZ + run;
      axis = 'z';
      dir = -1;
      midZ = (minZ + maxZ) / 2;
      rotX = theta;
    } else if (side === 'north') {
      minX = b.cx - rampW / 2;
      maxX = b.cx + rampW / 2;
      maxZ = b.cz - b.depth / 2;
      minZ = maxZ - run;
      axis = 'z';
      dir = 1;
      midZ = (minZ + maxZ) / 2;
      rotX = -theta;
    } else if (side === 'east') {
      minZ = b.cz - rampW / 2;
      maxZ = b.cz + rampW / 2;
      minX = b.cx + b.width / 2;
      maxX = minX + run;
      axis = 'x';
      dir = -1;
      midX = (minX + maxX) / 2;
      rotZ = -theta;
    } else {
      minZ = b.cz - rampW / 2;
      maxZ = b.cz + rampW / 2;
      maxX = b.cx - b.width / 2;
      minX = maxX - run;
      axis = 'x';
      dir = 1;
      midX = (minX + maxX) / 2;
      rotZ = theta;
    }

    const normalShiftX = (deckThickness / 2) * Math.sin(rotZ);
    const normalShiftZ = -(deckThickness / 2) * Math.sin(rotX);

    const rampRect: ReservedRect = {
      minX: minX - 1.5,
      maxX: maxX + 1.5,
      minZ: minZ - 1.5,
      maxZ: maxZ + 1.5,
    };

    for (const r of reservedZones) {
      if (rectsOverlap(rampRect, r, 0)) {
        return false;
      }
    }

    const normalShiftY = -(deckThickness / 2) * Math.cos(theta);
    const deck = new THREE_MOD.Mesh(unitBoxGeo, rampMat);
    if (axis === 'z') {
      deck.scale.set(rampW, deckThickness, hyp);
    } else {
      deck.scale.set(hyp, deckThickness, rampW);
    }
    deck.position.set(
      midX + normalShiftX,
      (baseY + topY) / 2 + normalShiftY,
      midZ + normalShiftZ
    );
    deck.rotation.set(rotX, 0, rotZ);
    deck.castShadow = !isSoftwareGl;
    deck.receiveShadow = true;
    root.add(deck);

    for (const sideSign of [-1, 1]) {
      const curb = new THREE_MOD.Mesh(unitBoxGeo, rampRailMat);
      if (axis === 'z') {
        curb.scale.set(0.16, 0.28, hyp);
        curb.position.set(midX + sideSign * (rampW / 2 - 0.08), (baseY + topY) / 2 + 0.14, midZ);
      } else {
        curb.scale.set(hyp, 0.28, 0.16);
        curb.position.set(midX, (baseY + topY) / 2 + 0.14, midZ + sideSign * (rampW / 2 - 0.08));
      }
      curb.rotation.set(rotX, 0, rotZ);
      curb.castShadow = false;
      root.add(curb);
    }

    for (const frac of [0.55, 0.85]) {
      const h = rise * frac;
      const px = axis === 'x' ? (dir === 1 ? minX + run * frac : maxX - run * frac) : midX;
      const pz = axis === 'z' ? (dir === 1 ? minZ + run * frac : maxZ - run * frac) : midZ;
      for (const sideSign of [-1, 1]) {
        const pillar = new THREE_MOD.Mesh(unitCylGeo, darkDetailMat);
        pillar.scale.set(0.32, h, 0.32);
        pillar.position.set(
          axis === 'z' ? px + sideSign * (rampW / 2 - 0.35) : px,
          baseY + h / 2,
          axis === 'x' ? pz + sideSign * (rampW / 2 - 0.35) : pz
        );
        pillar.castShadow = false;
        root.add(pillar);
      }
    }

    ramps.push({ minX, maxX, minZ, maxZ, baseY, topY, axis, dir });
    reservedZones.push(rampRect);
    rampCount++;
    return true;
  };

  // Generate Buildings Across the 15 Built City Blocks (Block 9 at (23, -23) is Market Plaza)
  const blockList: Array<{ idx: number; bx: number; bz: number }> = [];
  let bIdx = 0;
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      blockList.push({ idx: bIdx++, bx, bz });
    }
  }
  const MARKET_BLOCK_INDEX = 9; // (23, -23)
  const rampBlockSet = new Set<number>([5, 10]); // (-23, -23) and (23, 23)
  while (rampBlockSet.size < 6) {
    const pickIdx = layoutRng.int(0, 15);
    if (pickIdx !== MARKET_BLOCK_INDEX) {
      rampBlockSet.add(pickIdx);
    }
  }

  for (const block of blockList) {
    const { bx, bz, idx } = block;
    if (idx === MARKET_BLOCK_INDEX) {
      continue;
    }

    const isRampBlock = rampBlockSet.has(idx);
    if (isRampBlock) {
      const lowW = layoutRng.range(9.0, 11.5);
      const lowD = layoutRng.range(9.0, 11.5);
      const lowH = layoutRng.range(4.6, 6.4);

      const signX = bx < 0 ? 1 : -1;
      const signZ = bz < 0 ? 1 : -1;
      const lowCx = bx - signX * 7.5;
      const lowCz = bz - signZ * 7.5;

      const lowB = createBuilding(lowCx, lowCz, lowW, lowD, lowH, true);
      const preferredSide: 'north' | 'south' | 'east' | 'west' =
        layoutRng.chance(0.5)
          ? signZ > 0
            ? 'south'
            : 'north'
          : signX > 0
          ? 'east'
          : 'west';

      const placed = createRampToBuilding(lowB, preferredSide);
      if (!placed) {
        const fallbackSide =
          preferredSide === 'south' || preferredSide === 'north'
            ? signX > 0
              ? 'east'
              : 'west'
            : signZ > 0
            ? 'south'
            : 'north';
        createRampToBuilding(lowB, fallbackSide);
      }

      const tallW = layoutRng.range(9.5, 12.5);
      const tallD = layoutRng.range(9.5, 12.5);
      const tallH = layoutRng.range(10.0, 18.0);
      const tallCx = bx + signX * 7.2;
      const tallCz = bz + signZ * 7.2;

      const tallRect: ReservedRect = {
        minX: tallCx - tallW / 2 - 1,
        maxX: tallCx + tallW / 2 + 1,
        minZ: tallCz - tallD / 2 - 1,
        maxZ: tallCz + tallD / 2 + 1,
      };
      if (!reservedZones.some((r) => rectsOverlap(tallRect, r, 0))) {
        createBuilding(tallCx, tallCz, tallW, tallD, tallH, false);
      }
    } else {
      const layoutRoll = layoutRng.next();
      if (layoutRoll < 0.3) {
        const w = layoutRng.range(17, 23);
        const d = layoutRng.range(17, 23);
        const h = layoutRng.range(11, 19);
        const ox = layoutRng.range(-2.5, 2.5);
        const oz = layoutRng.range(-2.5, 2.5);
        const rect: ReservedRect = {
          minX: bx + ox - w / 2 - 1,
          maxX: bx + ox + w / 2 + 1,
          minZ: bz + oz - d / 2 - 1,
          maxZ: bz + oz + d / 2 + 1,
        };
        if (!reservedZones.some((r) => rectsOverlap(rect, r, 0))) {
          createBuilding(bx + ox, bz + oz, w, d, h, false);
        }
      } else {
        const subOffsets = [
          [-7.5, -7.5],
          [7.5, -7.5],
          [-7.5, 7.5],
          [7.5, 7.5],
        ];
        const count = layoutRng.int(2, 3);
        for (let s = 0; s < 4 && count > 0; s++) {
          if (s >= count && layoutRng.chance(0.5)) continue;
          const [sx, sz] = subOffsets[s];
          const w = layoutRng.range(8.5, 12.0);
          const d = layoutRng.range(8.5, 12.0);
          const h = layoutRng.range(5.5, 18.0);
          const cx = bx + sx + layoutRng.range(-0.8, 0.8);
          const cz = bz + sz + layoutRng.range(-0.8, 0.8);
          const rect: ReservedRect = {
            minX: cx - w / 2 - 1.2,
            maxX: cx + w / 2 + 1.2,
            minZ: cz - d / 2 - 1.2,
            maxZ: cz + d / 2 + 1.2,
          };
          if (!reservedZones.some((r) => rectsOverlap(rect, r, 0))) {
            createBuilding(cx, cz, w, d, h, false);
          }
        }
      }
    }
  }

  // 10. Low-Poly Trees along Sidewalks & Market Plaza
  const trunkInstances: InstanceTransform[] = [];
  const coneFoliageInstances: InstanceTransform[] = [];
  const icoFoliageInstances: InstanceTransform[] = [];

  const tryPlaceTree = (tx: number, tz: number) => {
    const rect: ReservedRect = { minX: tx - 1.2, maxX: tx + 1.2, minZ: tz - 1.2, maxZ: tz + 1.2 };
    // Allow inside Market Plaza except right on stalls/fountain/jump pads
    const blocked = reservedZones.some((r) => {
      if (r === marketZoneRect) return false;
      return rectsOverlap(rect, r, 0);
    });
    if (blocked) return;
    // Also keep clear of central fountain
    if (Math.hypot(tx - marketCenter.x, tz - marketCenter.z) < 4.5) return;

    const scale = styleRng.range(0.85, 1.25);
    const trunkH = 1.6 * scale;
    trunkInstances.push({
      x: tx,
      y: SIDEWALK_HEIGHT + trunkH / 2,
      z: tz,
      sx: 0.42 * scale,
      sy: trunkH,
      sz: 0.42 * scale,
    });

    if (styleRng.chance(0.5)) {
      // Conifer layered pine (ConeGeometry)
      coneFoliageInstances.push({
        x: tx,
        y: SIDEWALK_HEIGHT + trunkH + 1.15 * scale,
        z: tz,
        sx: 2.1 * scale,
        sy: 2.5 * scale,
        sz: 2.1 * scale,
      });
    } else {
      // Broad low-poly foliage (IcosahedronGeometry)
      icoFoliageInstances.push({
        x: tx,
        y: SIDEWALK_HEIGHT + trunkH + 0.9 * scale,
        z: tz,
        sx: 2.25 * scale,
        sy: 2.1 * scale,
        sz: 2.25 * scale,
        ry: styleRng.range(0, Math.PI),
      });
    }

    colliders.push({
      minX: tx - 0.35,
      maxX: tx + 0.35,
      minY: SIDEWALK_HEIGHT,
      maxY: SIDEWALK_HEIGHT + trunkH + 1.0,
      minZ: tz - 0.35,
      maxZ: tz + 0.35,
      kind: 'prop',
    });
    reservedZones.push({ minX: tx - 0.9, maxX: tx + 0.9, minZ: tz - 0.9, maxZ: tz + 0.9 });
  };

  // Market Plaza corner trees
  for (const [tx, tz] of [
    [9.5, -36.5],
    [36.5, -36.5],
    [36.5, -9.5],
    [13.5, -36.5],
    [36.5, -23.0],
    [23.0, -9.5],
  ]) {
    tryPlaceTree(tx, tz);
  }

  // Sidewalk trees around city blocks
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      if (bx === marketCenter.x && bz === marketCenter.z) continue;
      for (const [ox, oz] of [
        [-15.4, 0],
        [15.4, 0],
        [0, -15.4],
        [0, 15.4],
      ]) {
        if (layoutRng.chance(0.55)) {
          tryPlaceTree(bx + ox, bz + oz);
        }
      }
    }
  }

  // 11. Scattered Cover Boxes on Curbside / Rooftops (keeping traffic lanes clear!)
  const crateInstances: InstanceTransform[] = [];
  const drumInstances: InstanceTransform[] = [];
  let crateCount = 0;

  const tryPlaceCrate = (
    x: number,
    baseY: number,
    z: number,
    w: number,
    h: number,
    d: number,
    checkReserved: boolean
  ) => {
    const rect: ReservedRect = {
      minX: x - w / 2 - 0.45,
      maxX: x + w / 2 + 0.45,
      minZ: z - d / 2 - 0.45,
      maxZ: z + d / 2 + 0.45,
    };
    if (checkReserved && reservedZones.some((r) => rectsOverlap(rect, r, 0))) {
      return false;
    }
    const colorHex = styleRng.pick(palette.crateColors);
    crateInstances.push({ x, y: baseY + h / 2, z, sx: w, sy: h, sz: d, colorHex });

    if (themeName === 'Cyberpunk Night') {
      const stripTarget = styleRng.chance(0.5) ? neonCyanInstances : neonPinkInstances;
      stripTarget.push({
        x,
        y: baseY + h + 0.03,
        z,
        sx: w * 0.88,
        sy: 0.06,
        sz: d * 0.88,
      });
    } else if (themeName === 'Desert Outpost' && Math.max(w, d) > 2.8) {
      const ribCount = Math.floor(Math.max(w, d) / 0.65);
      for (let r = 0; r < ribCount; r++) {
        if (w >= d) {
          const rx = x - w / 2 + 0.35 + r * 0.65;
          ribInstances.push({ x: rx, y: baseY + h / 2, z, sx: 0.12, sy: h * 0.9, sz: d + 0.08, colorHex });
        } else {
          const rz = z - d / 2 + 0.35 + r * 0.65;
          ribInstances.push({ x, y: baseY + h / 2, z: rz, sx: w + 0.08, sy: h * 0.9, sz: 0.12, colorHex });
        }
      }
    } else {
      ribInstances.push({
        x,
        y: baseY + h - 0.08,
        z,
        sx: w + 0.08,
        sy: 0.14,
        sz: d + 0.08,
        colorHex: palette.roofTrimColor,
      });
    }

    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: baseY,
      maxY: baseY + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      kind: 'crate',
    });

    if (checkReserved) {
      reservedZones.push(rect);
    }
    crateCount++;
    return true;
  };

  // Place street cover boxes along road curbs (laneOffset +-5.1 keeps inner +-3.8 road lanes clear for cars!)
  let attempts = 0;
  while (crateCount < 48 && attempts < 320) {
    attempts++;
    const onNSRoad = crateRng.chance(0.5);
    const roadLine = crateRng.pick(ROAD_COORDS);
    const laneOffset = crateRng.pick([-5.1, 5.1]);
    const along = crateRng.pick(BLOCK_CENTERS) + crateRng.range(-12, 12);

    const x = onNSRoad ? roadLine + laneOffset : along;
    const z = onNSRoad ? along : roadLine + laneOffset;

    const isContainer = crateRng.chance(0.35);
    const w = isContainer ? (onNSRoad ? 1.45 : 3.6) : crateRng.range(1.15, 1.55);
    const d = isContainer ? (onNSRoad ? 3.6 : 1.45) : crateRng.range(1.15, 1.55);
    const h = isContainer ? 2.0 : crateRng.range(1.0, 1.6);

    if (tryPlaceCrate(x, 0, z, w, h, d, true)) {
      if (themeName === 'Desert Outpost' && styleRng.chance(0.35)) {
        const dx = x + (onNSRoad ? 0 : w / 2 + 0.55);
        const dz = z + (onNSRoad ? d / 2 + 0.55 : 0);
        const dRect: ReservedRect = { minX: dx - 0.5, maxX: dx + 0.5, minZ: dz - 0.5, maxZ: dz + 0.5 };
        if (!reservedZones.some((r) => rectsOverlap(dRect, r, 0))) {
          drumInstances.push({ x: dx, y: 0.55, z: dz, sx: 0.72, sy: 1.1, sz: 0.72 });
          colliders.push({
            minX: dx - 0.36,
            maxX: dx + 0.36,
            minY: 0,
            maxY: 1.1,
            minZ: dz - 0.36,
            maxZ: dz + 0.36,
            kind: 'crate',
          });
          reservedZones.push(dRect);
          crateCount++;
        }
      }
    }
  }

  for (const roof of rooftopPositions) {
    if (crateRng.chance(0.65)) {
      const rw = roof.maxX - roof.minX;
      const rd = roof.maxZ - roof.minZ;
      if (rw > 6 && rd > 6) {
        const cw = crateRng.range(1.3, 2.2);
        const cd = crateRng.range(1.3, 2.2);
        const ch = crateRng.range(1.0, 1.5);
        const cx = (roof.minX + roof.maxX) / 2 + crateRng.range(-rw * 0.2, rw * 0.2);
        const cz = (roof.minZ + roof.maxZ) / 2 + crateRng.range(-rd * 0.2, rd * 0.2);
        tryPlaceCrate(cx, roof.y, cz, cw, ch, cd, false);
      }
    }
  }

  // 12. Place 10 Red Explosive Barrels across the city (with chain-reaction clusters)
  const barrelSpots: Array<{ x: number; y: number; z: number }> = [
    // Chain-reaction cluster #1 visible near central avenue / Market Plaza edge
    { x: 7.4, y: SIDEWALK_HEIGHT, z: -16.5 },
    { x: 7.4, y: SIDEWALK_HEIGHT, z: -19.8 },
    // Chain-reaction cluster #2 on West Plaza
    { x: -7.4, y: SIDEWALK_HEIGHT, z: 16.5 },
    { x: -7.4, y: SIDEWALK_HEIGHT, z: 19.8 },
    // Chain-reaction cluster #3 near South-East crossroads
    { x: 38.5, y: SIDEWALK_HEIGHT, z: 7.5 },
    { x: 41.5, y: SIDEWALK_HEIGHT, z: 7.5 },
    // Individual tactical barrels across districts
    { x: -38.5, y: SIDEWALK_HEIGHT, z: -7.5 },
    { x: 53.5, y: SIDEWALK_HEIGHT, z: -38.5 },
    { x: -53.5, y: SIDEWALK_HEIGHT, z: 38.5 },
    { x: 7.5, y: SIDEWALK_HEIGHT, z: 53.5 },
  ];

  const barrelRedMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.35 })
  );
  const barrelStripeMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    })
  );
  const barrelRimMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 })
  );

  barrelSpots.forEach((spot, idx) => {
    const bGroup = new THREE_MOD.Group();
    bGroup.position.set(spot.x, spot.y, spot.z);

    const body = new THREE_MOD.Mesh(unitCylGeo, barrelRedMat);
    body.scale.set(0.86, 1.32, 0.86);
    body.position.y = 0.66;
    body.castShadow = false;
    body.receiveShadow = true;
    bGroup.add(body);

    const stripe = new THREE_MOD.Mesh(unitCylGeo, barrelStripeMat);
    stripe.scale.set(0.89, 0.24, 0.89);
    stripe.position.y = 0.68;
    bGroup.add(stripe);

    for (const ry of [0.1, 1.24]) {
      const rim = new THREE_MOD.Mesh(unitCylGeo, barrelRimMat);
      rim.scale.set(0.91, 0.1, 0.91);
      rim.position.y = ry;
      bGroup.add(rim);
    }

    body.userData.barrelId = idx;
    root.add(bGroup);

    barrels.push({
      id: idx,
      x: spot.x,
      y: spot.y,
      z: spot.z,
      radius: 0.46,
      height: 1.32,
      mesh: bGroup,
      hitMesh: body,
      alive: true,
      chainTimer: -1,
    });
  });

  // 13. Flush InstancedMeshes
  const buildColoredInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    list: InstanceTransform[],
    castShadow: boolean
  ) => {
    if (list.length === 0) return;
    const mesh = new THREE_MOD.InstancedMesh(geo, mat, list.length);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    const color = new THREE_MOD.Color();
    let hasColor = false;
    list.forEach((item, idx) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(item.rx ?? 0, item.ry ?? 0, 0);
      dummy.scale.set(item.sx, item.sy, item.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      if (item.colorHex !== undefined) {
        hasColor = true;
        color.setHex(item.colorHex);
        mesh.setColorAt(idx, color);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (hasColor && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
    root.add(mesh);
  };

  buildColoredInstanced(unitBoxGeo, roofTrimMat, trimBoxInstances, false);
  buildColoredInstanced(unitCylGeo, roofTrimMat, trimCylInstances, false);
  buildColoredInstanced(unitBoxGeo, darkDetailMat, darkBoxInstances, false);
  buildColoredInstanced(unitCylGeo, darkDetailMat, darkCylInstances, false);
  buildColoredInstanced(unitConeGeo, rampRailMat, railConeInstances, false);

  if (windowInstances.length > 0) {
    const winMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: palette.windowColor,
        emissive: palette.windowEmissive,
        emissiveIntensity: palette.windowEmissiveIntensity,
        roughness: palette.windowRoughness,
        metalness: palette.windowMetalness,
      })
    );
    buildColoredInstanced(unitBoxGeo, winMat, windowInstances, false);
  }

  if (neonCyanInstances.length > 0) {
    const cyanMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0x00f5ff,
        emissive: 0x00f5ff,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      })
    );
    buildColoredInstanced(unitBoxGeo, cyanMat, neonCyanInstances, false);
  }

  if (neonPinkInstances.length > 0) {
    const pinkMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xff2a85,
        emissive: 0xff2a85,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      })
    );
    buildColoredInstanced(unitBoxGeo, pinkMat, neonPinkInstances, false);
  }

  if (crateInstances.length > 0) {
    const crateMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.65,
        metalness: themeName === 'Downtown Day' ? 0.15 : 0.35,
      })
    );
    buildColoredInstanced(unitBoxGeo, crateMat, crateInstances, false);
  }

  if (ribInstances.length > 0) {
    const ribMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.25 })
    );
    buildColoredInstanced(unitBoxGeo, ribMat, ribInstances, false);
  }

  if (drumInstances.length > 0) {
    const drumMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0xb94a29, roughness: 0.55, metalness: 0.45 })
    );
    buildColoredInstanced(unitCylGeo, drumMat, drumInstances, false);
  }

  // Trees (brown cylinder trunks + green cone/icosahedron foliage, castShadow=false for 60 FPS)
  if (trunkInstances.length > 0) {
    const trunkMat = trackMat(
      new THREE_MOD.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 })
    );
    buildColoredInstanced(unitCylGeo, trunkMat, trunkInstances, false);
  }
  const foliageColor =
    themeName === 'Cyberpunk Night'
      ? 0x0d7a5f
      : themeName === 'Desert Outpost'
      ? 0x6b8e4e
      : 0x2f855a;
  const foliageMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: foliageColor,
      roughness: 0.85,
      flatShading: true,
    })
  );
  buildColoredInstanced(unitConeGeo, foliageMat, coneFoliageInstances, false);
  buildColoredInstanced(unitIcoGeo, foliageMat, icoFoliageInstances, false);

  // Streetlamps (including extra lamps in Market Plaza)
  const lampPoleInstances: InstanceTransform[] = [];
  const lampGlowInstances: InstanceTransform[] = [];
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      for (const [cx, cz] of [
        [bx - 16.2, bz - 16.2],
        [bx + 16.2, bz + 16.2],
      ]) {
        const rect: ReservedRect = { minX: cx - 0.5, maxX: cx + 0.5, minZ: cz - 0.5, maxZ: cz + 0.5 };
        const blocked = reservedZones.some((r) => r !== marketZoneRect && rectsOverlap(rect, r, 0));
        if (blocked) continue;
        lampPoleInstances.push({ x: cx, y: SIDEWALK_HEIGHT + 2.2, z: cz, sx: 0.18, sy: 4.4, sz: 0.18 });
        lampGlowInstances.push({ x: cx, y: SIDEWALK_HEIGHT + 4.5, z: cz, sx: 0.55, sy: 0.2, sz: 0.55 });
      }
    }
  }
  for (const [lx, lz] of [
    [13, -13],
    [33, -13],
    [13, -33],
    [33, -33],
  ]) {
    lampPoleInstances.push({ x: lx, y: SIDEWALK_HEIGHT + 2.2, z: lz, sx: 0.18, sy: 4.4, sz: 0.18 });
    lampGlowInstances.push({ x: lx, y: SIDEWALK_HEIGHT + 4.5, z: lz, sx: 0.65, sy: 0.24, sz: 0.65 });
  }
  buildColoredInstanced(unitCylGeo, darkDetailMat, lampPoleInstances, false);
  const lampHeadMat = trackMat(
    new THREE_MOD.MeshStandardMaterial({
      color: themeName === 'Cyberpunk Night' ? 0x00f5ff : 0xfef3c7,
      emissive: themeName === 'Cyberpunk Night' ? 0x00f5ff : 0xfde68a,
      emissiveIntensity: themeName === 'Downtown Day' ? 0.35 : 1.7,
      roughness: 0.2,
    })
  );
  buildColoredInstanced(unitBoxGeo, lampHeadMat, lampGlowInstances, false);

  const update = (elapsed: number, dt: number) => {
    for (const pad of jumpPads) {
      const bob = Math.sin(elapsed * 3.2 + pad.id * 1.4) * 0.18;
      pad.beaconCone.position.y = 1.35 + bob;
      pad.beaconCone.rotation.y = elapsed * 1.6 + pad.id;
      pad.beaconRing.position.y = 0.68 + Math.sin(elapsed * 2.4 + pad.id) * 0.12;
      pad.beaconRing.rotation.y = -elapsed * 1.1;

      if (pad.pulseTimer > 0) {
        pad.pulseTimer = Math.max(0, pad.pulseTimer - dt * 2.8);
        const scale = 1 + pad.pulseTimer * 0.35;
        pad.beaconRing.scale.set(scale, 1 + pad.pulseTimer * 0.5, scale);
        if (pad.light) pad.light.intensity = 4.0 + pad.pulseTimer * 8.0;
      } else {
        pad.beaconRing.scale.set(1, 1, 1);
        if (pad.light) pad.light.intensity = 4.0 + Math.sin(elapsed * 3.2 + pad.id) * 0.7;
      }
    }

    for (const st of supplyStations) {
      st.crossMesh.rotation.y = elapsed * 1.8 + st.id;
      st.crossMesh.position.y = 2.05 + Math.sin(elapsed * 2.5 + st.id) * 0.14;
      if (st.cooldown > 0) {
        st.cooldown = Math.max(0, st.cooldown - dt);
      }
    }
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    colliders,
    ramps,
    jumpPads,
    supplyStations,
    barrels,
    marketCenter,
    stats: {
      buildingCount,
      crateCount,
      rampCount,
      jumpPadCount: jumpPads.length,
    },
    update,
    dispose,
  };
}
