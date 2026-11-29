import { StarSystemData } from './types';

/**
 * Procedural Web Audio API Cosmic Synthesizer
 * Zero external audio assets needed: creates living space ambience, thruster engines,
 * quantum scanner sweeps, discovery chords, and hyperspace warp booms on the fly.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private shimmerInterval: number | null = null;
  private muted = false;
  private initialized = false;
  private currentScale: StarSystemData['ambientScale'] = 'serene';

  init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.42;
    this.masterGain.connect(this.ctx.destination);

    // Deep cosmic pad drone
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.18;
    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 340;
    this.droneGain.connect(droneFilter);
    droneFilter.connect(this.masterGain);

    const baseFreqs = [55, 82.41, 110, 164.81];
    for (let i = 0; i < baseFreqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = baseFreqs[i];
      osc.detune.value = (i - 1.5) * 6;
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.35 : 0.16;
      osc.connect(g);
      g.connect(this.droneGain);
      osc.start();
      this.droneOscs.push(osc);
    }

    // Reactive ion engine hum
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 46;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 110;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.025;
    this.engineOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();

    // Periodic ethereal space chimes
    this.shimmerInterval = window.setInterval(() => {
      if (!this.muted && this.ctx && this.ctx.state === 'running') {
        this.playAmbientNote();
      }
    }, 3800);

    this.initialized = true;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.12);
    }
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setSystemMood(scale: StarSystemData['ambientScale']): void {
    this.currentScale = scale;
    if (!this.ctx || this.droneOscs.length < 4) return;
    const now = this.ctx.currentTime;
    const roots: Record<StarSystemData['ambientScale'], number[]> = {
      serene: [55, 82.41, 110, 164.81],
      radiant: [65.41, 98.0, 130.81, 196.0],
      mystic: [58.27, 87.31, 116.54, 174.61],
      ominous: [41.2, 61.74, 82.41, 116.54]
    };
    const target = roots[scale];
    this.droneOscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(target[i], now, 1.5);
    });
  }

  updateEngine(speedRatio: number, boosting: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineFilter || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    const targetFreq = 42 + clamped * 68 + (boosting ? 35 : 0);
    const targetCutoff = 95 + clamped * 420 + (boosting ? 380 : 0);
    const targetGain = 0.02 + clamped * 0.08 + (boosting ? 0.05 : 0);
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(targetCutoff, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.1);
  }

  private playAmbientNote(): void {
    if (!this.ctx || !this.masterGain) return;
    const scales: Record<StarSystemData['ambientScale'], number[]> = {
      serene: [220, 246.94, 293.66, 329.63, 440, 493.88, 659.25],
      radiant: [261.63, 293.66, 329.63, 392.0, 440, 523.25, 659.25],
      mystic: [233.08, 261.63, 311.13, 349.23, 466.16, 523.25],
      ominous: [146.83, 155.56, 207.65, 220, 293.66, 311.13]
    };
    const notes = scales[this.currentScale];
    const freq = notes[Math.floor(Math.random() * notes.length)];
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.045, now + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4.4);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 4.5);
  }

  playScanPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.55);
    osc.frequency.exponentialRampToValueAtTime(420, now + 1.1);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.2);
  }

  playTargetLock(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.setValueAtTime(880, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playDiscoveryFanfare(isAnomaly = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = isAnomaly ? [293.66, 440, 554.37, 659.25, 880] : [261.63, 329.63, 392.0, 523.25];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 2.3);
    });
  }

  playWarpJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Rising harmonic charge + relativistic boom
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 1.5);
    osc.frequency.exponentialRampToValueAtTime(38, now + 2.9);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 1.55);
    filter.frequency.exponentialRampToValueAtTime(160, now + 3.0);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 1.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.1);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 3.2);
  }

  dispose(): void {
    if (this.shimmerInterval !== null) clearInterval(this.shimmerInterval);
    this.ctx?.close();
  }
}
