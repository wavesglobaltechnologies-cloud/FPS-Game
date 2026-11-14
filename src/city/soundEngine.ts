import type { WeaponId, ZombieWeather } from './types';

/**
 * Procedural Web Audio API sound synthesizer (zero external audio files).
 */
export class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private weatherNoiseSource: AudioBufferSourceNode | null = null;
  private weatherRainFilter: BiquadFilterNode | null = null;
  private weatherRainGain: GainNode | null = null;
  private weatherWindFilter: BiquadFilterNode | null = null;
  private weatherWindGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.7;
      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      const length = Math.floor(this.ctx.sampleRate * 1.5);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public playGunshot(weaponId: WeaponId = 'assault', distance = 0) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;
    const now = ac.currentTime;
    const atten = Math.max(0.12, 1 - distance / 110);

    if (weaponId === 'rpg') {
      this.playRocketLaunch(distance);
      return;
    }

    if (weaponId === 'sniper') {
      // Heavy high-caliber crack + deep reverb tail
      const sub = ac.createOscillator();
      const subG = ac.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.22);
      subG.gain.setValueAtTime(0.55 * atten, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      sub.connect(subG).connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.26);

      const noise = ac.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.34);
      filter.Q.value = 0.7;
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.62 * atten, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      noise.connect(filter).connect(ng).connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.38);
      return;
    }

    if (weaponId === 'shotgun') {
      // Wide low-mid boom + heavy scatter blast
      const sub = ac.createOscillator();
      const subG = ac.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(140, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.18);
      subG.gain.setValueAtTime(0.65 * atten, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      sub.connect(subG).connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.21);

      const noise = ac.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2600, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.22);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.58 * atten, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      noise.connect(filter).connect(ng).connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.25);
      return;
    }

    if (weaponId === 'smg') {
      // Tight rapid suppressed pop
      const osc = ac.createOscillator();
      const og = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.055);
      og.gain.setValueAtTime(0.32 * atten, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(og).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.065);

      const noise = ac.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2100, now);
      filter.frequency.exponentialRampToValueAtTime(900, now + 0.06);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.28 * atten, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.connect(filter).connect(ng).connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.07);
      return;
    }

    if (weaponId === 'pistol') {
      // Crisp high-snap semi-auto crack
      const osc = ac.createOscillator();
      const og = ac.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.07);
      og.gain.setValueAtTime(0.26 * atten, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(og).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.08);

      const noise = ac.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1100;
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.32 * atten, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      noise.connect(filter).connect(ng).connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.09);
      return;
    }

    // Assault Rifle (default)
    const osc = ac.createOscillator();
    const oscGain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.085);
    oscGain.gain.setValueAtTime(0.45 * atten, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(oscGain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);

    const noise = ac.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(600, now + 0.09);
    filter.Q.value = 0.9;

    const noiseGain = ac.createGain();
    noiseGain.gain.setValueAtTime(0.42 * atten, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    noise.connect(filter).connect(noiseGain).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.11);
  }

  public playHeadshot() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    // Sharp metallic "dink" + bright harmonic chime
    const freqs = [1760, 2637];
    freqs.forEach((f, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.03);
      g.gain.setValueAtTime(0.24, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.03 + 0.18);
      osc.connect(g).connect(this.masterGain!);
      osc.start(now + idx * 0.03);
      osc.stop(now + idx * 0.03 + 0.19);
    });
  }

  public playHitmarker() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    this.scheduleClick(ac, ac.currentTime, 980, 0.025, 0.12);
  }

  public playSwitchWeapon() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    this.scheduleClick(ac, ac.currentTime, 620, 0.03, 0.1);
  }

  public playReload() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;

    this.scheduleClick(ac, now, 1150, 0.035, 0.16);
    this.scheduleClick(ac, now + 0.45, 720, 0.045, 0.2);
    this.scheduleClick(ac, now + 0.82, 1480, 0.04, 0.22);
    this.scheduleClick(ac, now + 0.93, 1750, 0.04, 0.18);
  }

  private scheduleClick(
    ac: AudioContext,
    time: number,
    freq: number,
    dur: number,
    vol: number
  ) {
    if (!this.masterGain) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + dur);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(gain).connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  public playGrenadePinThrow() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;
    const now = ac.currentTime;

    const pinOsc = ac.createOscillator();
    const pinGain = ac.createGain();
    pinOsc.type = 'sine';
    pinOsc.frequency.setValueAtTime(2450, now);
    pinOsc.frequency.exponentialRampToValueAtTime(1900, now + 0.07);
    pinGain.gain.setValueAtTime(0.15, now);
    pinGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    pinOsc.connect(pinGain).connect(this.masterGain);
    pinOsc.start(now);
    pinOsc.stop(now + 0.09);

    const noise = ac.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(350, now + 0.05);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.2);
    filter.Q.value = 1.4;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.001, now + 0.05);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    noise.connect(filter).connect(gain).connect(this.masterGain);
    noise.start(now + 0.05);
    noise.stop(now + 0.27);
  }

  public playExplosion(distance = 0) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;
    const now = ac.currentTime;
    const atten = Math.max(0.22, 1 - distance / 95);

    const sub = ac.createOscillator();
    const subGain = ac.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.68);
    subGain.gain.setValueAtTime(0.75 * atten, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(subGain).connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.75);

    const noise = ac.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.85);

    const nGain = ac.createGain();
    nGain.gain.setValueAtTime(0.65 * atten, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

    noise.connect(filter).connect(nGain).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.95);
  }

  public playCarHorn() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;

    for (const freq of [392, 493.88]) {
      const osc = ac.createOscillator();
      const filter = ac.createBiquadFilter();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.value = 1400;

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
      gain.gain.setValueAtTime(0.11, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.32);
    }
  }

  public playSupplyChime() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain).connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playJump() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.11);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playJumpPad() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.28);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  public playGlooDeploy() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playShieldImpact() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playRocketLaunch(distance = 0) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;
    const now = ac.currentTime;
    const atten = Math.max(0.18, 1 - distance / 115);

    const osc = ac.createOscillator();
    const og = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.32);
    og.gain.setValueAtTime(0.5 * atten, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);

    const noise = ac.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.45);
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.55 * atten, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    noise.connect(filter).connect(ng).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.5);
  }

  public playAirdropChime() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.06;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain).connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  public playEmoteChime() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.08;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc.connect(gain).connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.22);
    });
  }

  public updateEngineAudio(active: boolean, speedRatio: number) {
    if (!active) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return;
    }
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    if (!this.engineOsc || !this.engineGain || !this.engineFilter) {
      this.engineOsc = ac.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 52;
      this.engineFilter = ac.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 220;
      this.engineGain = ac.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.masterGain);
      this.engineOsc.start();
    }
    const clamped = Math.max(0, Math.min(1.2, speedRatio));
    const now = ac.currentTime;
    this.engineOsc.frequency.setTargetAtTime(52 + clamped * 68, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(200 + clamped * 380, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.06 + clamped * 0.05, now, 0.08);
  }

  public playFlashlightToggle(on: boolean) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    this.scheduleClick(ac, now, on ? 1420 : 960, 0.032, 0.16);
    this.scheduleClick(ac, now + 0.028, on ? 1950 : 680, 0.024, 0.1);
  }

  public playZombieAttack(distance = 0) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;
    const now = ac.currentTime;
    const atten = Math.max(0.15, 1 - distance / 55);

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.24);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28 * atten, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.29);

    const noise = ac.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(480, now + 0.22);
    filter.Q.value = 1.6;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.24 * atten, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(filter).connect(ng).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.25);
  }

  public playZombieDeath(distance = 0) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const atten = Math.max(0.12, 1 - distance / 60);

    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.42);
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    g.gain.setValueAtTime(0.22 * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playZombieGroan(distance = 0) {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;
    const atten = Math.max(0.06, 1 - distance / 46);

    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    const base = 78 + Math.random() * 28;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 0.78, now + 0.55);
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 2.4;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.13 * atten, now + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  public playThunder() {
    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;
    const now = ac.currentTime;

    const noise = ac.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 1.35);

    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

    noise.connect(filter).connect(g).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 1.42);
  }

  public updateWeatherAudio(active: boolean, weather: ZombieWeather, windStrength: number) {
    if (!active || weather === 'clear') {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        this.weatherRainGain?.gain.setTargetAtTime(0, now, 0.25);
        this.weatherWindGain?.gain.setTargetAtTime(0, now, 0.25);
      }
      return;
    }

    const ac = this.ensureContext();
    if (!ac || !this.masterGain || !this.noiseBuffer) return;

    if (!this.weatherNoiseSource) {
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const rainFilter = ac.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1850;
      rainFilter.Q.value = 0.55;
      const rainGain = ac.createGain();
      rainGain.gain.value = 0;

      const windFilter = ac.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 1.9;
      const windGain = ac.createGain();
      windGain.gain.value = 0;

      src.connect(rainFilter).connect(rainGain).connect(this.masterGain);
      src.connect(windFilter).connect(windGain).connect(this.masterGain);
      src.start();

      this.weatherNoiseSource = src;
      this.weatherRainFilter = rainFilter;
      this.weatherRainGain = rainGain;
      this.weatherWindFilter = windFilter;
      this.weatherWindGain = windGain;
    }

    const now = ac.currentTime;
    const targetRain = weather === 'storm' ? 0.14 : 0.095;
    const targetWind = weather === 'storm' ? 0.09 + Math.min(0.11, windStrength * 0.08) : 0.015;
    this.weatherRainGain?.gain.setTargetAtTime(targetRain, now, 0.35);
    this.weatherWindFilter?.frequency.setTargetAtTime(260 + windStrength * 240, now, 0.25);
    this.weatherWindGain?.gain.setTargetAtTime(targetWind, now, 0.35);
  }

  public dispose() {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
      } catch {
        // ignore
      }
      this.engineOsc = null;
      this.engineGain = null;
      this.engineFilter = null;
    }
    if (this.weatherNoiseSource) {
      try {
        this.weatherNoiseSource.stop();
      } catch {
        // ignore
      }
      this.weatherNoiseSource = null;
      this.weatherRainFilter = null;
      this.weatherRainGain = null;
      this.weatherWindFilter = null;
      this.weatherWindGain = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.noiseBuffer = null;
      this.masterGain = null;
    }
  }
}
