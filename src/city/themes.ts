import type { CityTheme } from './types';

export interface ThemePalette {
  name: CityTheme;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  horizonSkirtColor: number;
  groundColor: number;
  groundRoughness: number;
  roadColor: number;
  roadRoughness: number;
  roadMetalness: number;
  roadMarkingColor: number;
  roadMarkingEmissive: number;
  roadMarkingEmissiveIntensity: number;
  sidewalkColor: number;
  sidewalkRoughness: number;
  curbColor: number;
  buildingColors: readonly number[];
  buildingRoughness: number;
  buildingMetalness: number;
  windowColor: number;
  windowEmissive: number;
  windowEmissiveIntensity: number;
  windowRoughness: number;
  windowMetalness: number;
  neonEdgeColors: readonly number[];
  roofTrimColor: number;
  crateColors: readonly number[];
  rampColor: number;
  rampRailColor: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPosition: readonly [number, number, number];
  fillColor: number;
  fillIntensity: number;
  rimColor: number;
  rimIntensity: number;
  toneMappingExposure: number;
}

export const THEME_PALETTES: Record<CityTheme, ThemePalette> = {
  'Downtown Day': {
    name: 'Downtown Day',
    skyColor: 0x8ecae6,
    fogColor: 0xaad8ee,
    fogDensity: 0.0042,
    horizonSkirtColor: 0xc2dce8,
    groundColor: 0x76838f,
    groundRoughness: 0.92,
    roadColor: 0x3b424d,
    roadRoughness: 0.85,
    roadMetalness: 0.05,
    roadMarkingColor: 0xf1f5f9,
    roadMarkingEmissive: 0x000000,
    roadMarkingEmissiveIntensity: 0,
    sidewalkColor: 0xcbd5e1,
    sidewalkRoughness: 0.88,
    curbColor: 0x94a3b8,
    buildingColors: [
      0xd97757, // terracotta coral
      0x457b9d, // steel cobalt
      0xe9c46a, // warm ochre
      0x529985, // urban sage
      0x8d99ae, // cool limestone
      0xe08e6d, // sandstone brick
      0x6b7aa1, // slate blue
    ],
    buildingRoughness: 0.72,
    buildingMetalness: 0.08,
    windowColor: 0x9bd4f5,
    windowEmissive: 0x1e4e79,
    windowEmissiveIntensity: 0.18,
    windowRoughness: 0.15,
    windowMetalness: 0.75,
    neonEdgeColors: [],
    roofTrimColor: 0x64748b,
    crateColors: [0xb45309, 0x475569, 0x0f766e, 0x9a3412],
    rampColor: 0x64748b,
    rampRailColor: 0xf59e0b,
    hemiSkyColor: 0xdbeafe,
    hemiGroundColor: 0x5c5346,
    hemiIntensity: 0.95,
    sunColor: 0xfff3d6,
    sunIntensity: 2.1,
    sunPosition: [75, 115, 55],
    fillColor: 0x93c5fd,
    fillIntensity: 0.55,
    rimColor: 0xffffff,
    rimIntensity: 0.4,
    toneMappingExposure: 1.05,
  },
  'Cyberpunk Night': {
    name: 'Cyberpunk Night',
    skyColor: 0x050712,
    fogColor: 0x070a18,
    fogDensity: 0.0085,
    horizonSkirtColor: 0x050712,
    groundColor: 0x0a0d17,
    groundRoughness: 0.55,
    roadColor: 0x0e1320,
    roadRoughness: 0.34,
    roadMetalness: 0.32,
    roadMarkingColor: 0x00f5ff,
    roadMarkingEmissive: 0x00d9ff,
    roadMarkingEmissiveIntensity: 1.6,
    sidewalkColor: 0x161d2e,
    sidewalkRoughness: 0.5,
    curbColor: 0x263149,
    buildingColors: [0x090b12, 0x0d101b, 0x111524, 0x0a0e17],
    buildingRoughness: 0.48,
    buildingMetalness: 0.45,
    windowColor: 0x0b1628,
    windowEmissive: 0x00d8ff,
    windowEmissiveIntensity: 0.9,
    windowRoughness: 0.18,
    windowMetalness: 0.85,
    neonEdgeColors: [0x00f5ff, 0xff2a85],
    roofTrimColor: 0x1e293b,
    crateColors: [0x111827, 0x181c2e, 0x141b2d],
    rampColor: 0x182034,
    rampRailColor: 0x00f5ff,
    hemiSkyColor: 0x1e2b58,
    hemiGroundColor: 0x1a0b24,
    hemiIntensity: 0.75,
    sunColor: 0x60a5fa,
    sunIntensity: 0.85,
    sunPosition: [-60, 95, -50],
    fillColor: 0xff2a85,
    fillIntensity: 0.5,
    rimColor: 0x00f5ff,
    rimIntensity: 0.75,
    toneMappingExposure: 1.15,
  },
  'Desert Outpost': {
    name: 'Desert Outpost',
    skyColor: 0xe29568,
    fogColor: 0xdc8c5e,
    fogDensity: 0.0052,
    horizonSkirtColor: 0xc99360,
    groundColor: 0xd4a56e,
    groundRoughness: 0.95,
    roadColor: 0x99734d,
    roadRoughness: 0.92,
    roadMetalness: 0.02,
    roadMarkingColor: 0xe6c89c,
    roadMarkingEmissive: 0x000000,
    roadMarkingEmissiveIntensity: 0,
    sidewalkColor: 0xb8966e,
    sidewalkRoughness: 0.9,
    curbColor: 0x8a6d4b,
    buildingColors: [
      0xc7a278, // tan bunker concrete
      0xb89066, // desert sandstone
      0x9e7e5d, // weathered adobe
      0x8c7054, // reinforced earth
    ],
    buildingRoughness: 0.88,
    buildingMetalness: 0.05,
    windowColor: 0x2c241d,
    windowEmissive: 0xff9f43,
    windowEmissiveIntensity: 0.28,
    windowRoughness: 0.35,
    windowMetalness: 0.4,
    neonEdgeColors: [],
    roofTrimColor: 0x735c45,
    crateColors: [
      0xb54b2c, // rust shipping container
      0x586b42, // olive drab container
      0xc78d2b, // ochre steel container
      0x4e6778, // faded industrial blue
    ],
    rampColor: 0x856a4d,
    rampRailColor: 0xd97706,
    hemiSkyColor: 0xfcd5a4,
    hemiGroundColor: 0x785535,
    hemiIntensity: 0.95,
    sunColor: 0xffb366,
    sunIntensity: 2.35,
    sunPosition: [95, 55, -75],
    fillColor: 0x7c6a99,
    fillIntensity: 0.45,
    rimColor: 0xffd199,
    rimIntensity: 0.55,
    toneMappingExposure: 1.05,
  },
};
