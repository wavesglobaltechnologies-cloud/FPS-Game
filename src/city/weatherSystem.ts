import type * as THREE from 'three';
import type { ProceduralSoundEngine } from './soundEngine';
import type { ZombieWeather } from './types';

interface DropSeed {
  rx: number;
  ry: number;
  rz: number;
  speed: number;
}

const BOX_W = 34;
const BOX_H = 22;
const BOX_D = 34;

export class WeatherSystem {
  private root: THREE.Group;
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private rainDrops: DropSeed[] = [];
  private rainMat: THREE.LineBasicMaterial;

  private windLines: THREE.LineSegments;
  private windPositions: Float32Array;
  private windDrops: DropSeed[] = [];
  private windMat: THREE.LineBasicMaterial;

  private enabled = false;
  private weather: ZombieWeather = 'clear';
  private phaseTimer = 14;
  private phaseIndex = 0;
  private windStrength = 0;
  private targetWind = 0;
  private gustClock = 0;
  private lightningTimer = 11;
  private lightningFlash = 0;

  private readonly rainCount: number;
  private readonly windCount: number;

  constructor(THREE_MOD: typeof import('three'), isSoftwareGl: boolean) {
    this.rainCount = isSoftwareGl ? 240 : 460;
    this.windCount = isSoftwareGl ? 70 : 140;

    this.root = new THREE_MOD.Group();
    this.root.name = 'WeatherRoot';
    this.root.visible = false;

    // Rain streak LineSegments (2 vertices per drop)
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops.push({
        rx: (Math.random() - 0.5) * BOX_W,
        ry: Math.random() * BOX_H,
        rz: (Math.random() - 0.5) * BOX_D,
        speed: 19 + Math.random() * 8,
      });
    }
    const rainGeo = new THREE_MOD.BufferGeometry();
    rainGeo.setAttribute('position', new THREE_MOD.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE_MOD.LineBasicMaterial({
      color: 0x9bd0ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainLines = new THREE_MOD.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.root.add(this.rainLines);

    // Heavy wind mist/debris streaks
    this.windPositions = new Float32Array(this.windCount * 6);
    for (let i = 0; i < this.windCount; i++) {
      this.windDrops.push({
        rx: (Math.random() - 0.5) * BOX_W,
        ry: 0.4 + Math.random() * 14,
        rz: (Math.random() - 0.5) * BOX_D,
        speed: 22 + Math.random() * 14,
      });
    }
    const windGeo = new THREE_MOD.BufferGeometry();
    windGeo.setAttribute('position', new THREE_MOD.BufferAttribute(this.windPositions, 3));
    this.windMat = new THREE_MOD.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.windLines = new THREE_MOD.LineSegments(windGeo, this.windMat);
    this.windLines.frustumCulled = false;
    this.windLines.visible = false;
    this.root.add(this.windLines);
  }

  public getGroup(): THREE.Group {
    return this.root;
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.root.visible = enabled;
    if (!enabled) {
      this.weather = 'clear';
      this.windStrength = 0;
      this.lightningFlash = 0;
      this.rainLines.visible = false;
      this.windLines.visible = false;
    } else {
      // Start with moody rain soon after deploying into Zombie Night
      this.phaseIndex = 0;
      this.weather = 'rain';
      this.phaseTimer = 18;
      this.targetWind = 0.28;
    }
  }

  public getWeather(): ZombieWeather {
    return this.weather;
  }

  public getWindStrength(): number {
    return this.windStrength;
  }

  public getLightningFlash(): number {
    return this.lightningFlash;
  }

  public applyRemoteWeather(weather: ZombieWeather, windStrength: number) {
    if (!this.enabled) return;
    this.weather = weather;
    this.targetWind = windStrength;
  }

  public update(
    dt: number,
    centerPos: THREE.Vector3,
    isAuthoritativeHost: boolean,
    sound: ProceduralSoundEngine
  ) {
    if (!this.enabled) return;

    this.gustClock += dt;
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
    }

    if (isAuthoritativeHost) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        const cycle: ZombieWeather[] = ['clear', 'rain', 'storm', 'rain', 'storm', 'clear'];
        this.phaseIndex = (this.phaseIndex + 1) % cycle.length;
        this.weather = cycle[this.phaseIndex];
        if (this.weather === 'clear') {
          this.phaseTimer = 16 + Math.random() * 8;
          this.targetWind = 0.08;
        } else if (this.weather === 'rain') {
          this.phaseTimer = 18 + Math.random() * 8;
          this.targetWind = 0.28;
        } else {
          // Heavy wind storm!
          this.phaseTimer = 16 + Math.random() * 8;
          this.targetWind = 1.0;
        }
      }
    } else {
      if (this.weather === 'clear') this.targetWind = 0.08;
      else if (this.weather === 'rain') this.targetWind = 0.28;
      else if (this.targetWind < 0.6) this.targetWind = 1.0;
    }

    const gustMod =
      this.weather === 'storm'
        ? 0.85 + Math.sin(this.gustClock * 1.9) * 0.25 + Math.cos(this.gustClock * 4.3) * 0.14
        : 1.0;
    const goalWind = this.targetWind * gustMod;
    this.windStrength += (goalWind - this.windStrength) * (1 - Math.exp(-2.2 * dt));

    // Occasional lightning + thunder during rain/heavy wind storms
    if (this.weather === 'storm' || this.weather === 'rain') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer =
          this.weather === 'storm' ? 6 + Math.random() * 9 : 14 + Math.random() * 14;
        this.lightningFlash = this.weather === 'storm' ? 1.0 : 0.55;
        sound.playThunder();
      }
    }

    sound.updateWeatherAudio(true, this.weather, this.windStrength);

    const rainActive = this.weather === 'rain' || this.weather === 'storm';
    this.rainLines.visible = rainActive;
    if (rainActive) {
      this.rainMat.opacity = this.weather === 'storm' ? 0.58 : 0.42;
      const windVx = this.windStrength * 11.5;
      const windVz = this.windStrength * 5.2;
      const streakLen = this.weather === 'storm' ? 0.042 : 0.032;

      for (let i = 0; i < this.rainCount; i++) {
        const d = this.rainDrops[i];
        d.rx += windVx * dt;
        d.ry -= d.speed * dt;
        d.rz += windVz * dt;

        if (d.ry < 0) d.ry += BOX_H;
        if (d.rx > BOX_W * 0.5) d.rx -= BOX_W;
        if (d.rx < -BOX_W * 0.5) d.rx += BOX_W;
        if (d.rz > BOX_D * 0.5) d.rz -= BOX_D;
        if (d.rz < -BOX_D * 0.5) d.rz += BOX_D;

        const wx = centerPos.x + d.rx;
        const wy = d.ry;
        const wz = centerPos.z + d.rz;

        const base = i * 6;
        this.rainPositions[base] = wx;
        this.rainPositions[base + 1] = wy;
        this.rainPositions[base + 2] = wz;
        this.rainPositions[base + 3] = wx - windVx * streakLen;
        this.rainPositions[base + 4] = wy + d.speed * streakLen;
        this.rainPositions[base + 5] = wz - windVz * streakLen;
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    const windActive = this.weather === 'storm' || this.windStrength > 0.45;
    this.windLines.visible = windActive;
    if (windActive) {
      this.windMat.opacity = Math.min(0.45, this.windStrength * 0.36);
      const wxVel = this.windStrength * 26;
      const wzVel = this.windStrength * 11;

      for (let i = 0; i < this.windCount; i++) {
        const d = this.windDrops[i];
        d.rx += (wxVel + d.speed * 0.25) * dt;
        d.rz += wzVel * dt;
        d.ry += Math.sin(this.gustClock * 3 + i) * 0.7 * dt;

        if (d.rx > BOX_W * 0.5) d.rx -= BOX_W;
        if (d.rz > BOX_D * 0.5) d.rz -= BOX_D;

        const wx = centerPos.x + d.rx;
        const wy = Math.max(0.3, d.ry);
        const wz = centerPos.z + d.rz;

        const base = i * 6;
        this.windPositions[base] = wx;
        this.windPositions[base + 1] = wy;
        this.windPositions[base + 2] = wz;
        this.windPositions[base + 3] = wx - 1.55 * this.windStrength;
        this.windPositions[base + 4] = wy - 0.12;
        this.windPositions[base + 5] = wz - 0.65 * this.windStrength;
      }
      (this.windLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose() {
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.windLines.geometry.dispose();
    this.windMat.dispose();
  }
}
