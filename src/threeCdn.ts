export type ThreeModule = typeof import('three');
export type PointerLockControlsCtor = typeof import('three/addons/controls/PointerLockControls.js').PointerLockControls;
export type RoomEnvironmentCtor = typeof import('three/addons/environments/RoomEnvironment.js').RoomEnvironment;

export interface ThreeBundle {
  THREE: ThreeModule;
  PointerLockControls: PointerLockControlsCtor;
  RoomEnvironment: RoomEnvironmentCtor;
}

let cachedPromise: Promise<ThreeBundle> | null = null;

export function loadThreeFromCdn(): Promise<ThreeBundle> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'),
      import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/PointerLockControls.js'),
      import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js'),
    ]).then(([THREE, plcMod, roomMod]) => ({
      THREE,
      PointerLockControls: plcMod.PointerLockControls,
      RoomEnvironment: roomMod.RoomEnvironment,
    }));
  }
  return cachedPromise;
}
