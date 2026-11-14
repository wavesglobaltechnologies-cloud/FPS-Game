import type * as THREE from 'three';

export type GameMode = 'sandbox' | 'zombie';
export type ZombieWeather = 'clear' | 'rain' | 'storm';

export type CityTheme = 'Downtown Day' | 'Cyberpunk Night' | 'Desert Outpost';

export const CITY_THEMES: readonly CityTheme[] = [
  'Downtown Day',
  'Cyberpunk Night',
  'Desert Outpost',
] as const;

export type PrimaryWeaponId = 'assault' | 'sniper' | 'shotgun' | 'smg';
export type WeaponId = PrimaryWeaponId | 'pistol' | 'rpg';

export interface LoadoutConfig {
  primary1: PrimaryWeaponId;
  primary2: PrimaryWeaponId;
}

export interface CharacterAppearance {
  suitColor: string;
  visorColor: string;
}

export const SUIT_COLOR_SWATCHES = [
  { label: 'Blaze', hex: '#f97316' },
  { label: 'Cobalt', hex: '#3b82f6' },
  { label: 'Crimson', hex: '#ef4444' },
  { label: 'Viper', hex: '#10b981' },
  { label: 'Phantom', hex: '#a855f7' },
  { label: 'Ghost', hex: '#e2e8f0' },
] as const;

export const VISOR_COLOR_SWATCHES = [
  { label: 'Cyan', hex: '#22d3ee' },
  { label: 'Solar', hex: '#facc15' },
  { label: 'Plasma', hex: '#f43f5e' },
  { label: 'Toxic', hex: '#84cc16' },
  { label: 'Frost', hex: '#f8fafc' },
] as const;

export interface KillFeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  timestamp: number;
}

export interface RoomMemberInfo {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  isLocal: boolean;
  hp: number;
}

export interface MultiplayerStatusSnapshot {
  mode: 'solo' | 'host' | 'client';
  roomId: string;
  connecting: boolean;
  error: string | null;
  micEnabled: boolean;
  voiceError: string | null;
  members: RoomMemberInfo[];
}

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'building' | 'crate' | 'sidewalk' | 'boundary' | 'rampSupport' | 'prop';
}

export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
}

export interface JumpPadData {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  topY: number;
  launchVelocity: number;
  beaconRing: THREE.Mesh;
  beaconCone: THREE.Mesh;
  padPlate: THREE.Mesh;
  light?: THREE.PointLight;
  pulseTimer: number;
}

export interface SupplyStationData {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  crossMesh: THREE.Group;
  cooldown: number;
}

export interface ExplosiveBarrelData {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  mesh: THREE.Group;
  hitMesh: THREE.Mesh;
  alive: boolean;
  chainTimer: number;
}

export interface CityStats {
  buildingCount: number;
  crateCount: number;
  rampCount: number;
  jumpPadCount: number;
}

export interface CityBuildResult {
  root: THREE.Group;
  colliders: AABB[];
  ramps: RampCollider[];
  jumpPads: JumpPadData[];
  supplyStations: SupplyStationData[];
  barrels: ExplosiveBarrelData[];
  marketCenter: { x: number; z: number };
  stats: CityStats;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}
