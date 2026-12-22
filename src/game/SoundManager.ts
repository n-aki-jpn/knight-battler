export type SfxName =
  | 'slash'
  | 'crescent'
  | 'buster'
  | 'beam'
  | 'dualGun'
  | 'homing'
  | 'chargeFull'
  | 'jump'
  | 'dash'
  | 'warp'
  | 'hit'
  | 'syncHit'
  | 'linkBurst'
  | 'revive'
  | 'bossAlarm'
  | 'uiMove'
  | 'uiConfirm'
  | 'voiceBlip'
  | 'weaknessHit';

/**
 * Procedural Web Audio API sound effect synthesizer.
 * Zero external audio assets required; unlocks cleanly on first user gesture.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterGain: GainNode | null = null;
  private unlockListeners: Array<() => void> = [];

  public onUnlock(cb: () => void): void {
    if (this.ctx && this.ctx.state === 'running') {
      cb();
      return;
    }
    this.unlockListeners.push(cb);
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getNoiseBuffer(): AudioBuffer | null {
    return this.noiseBuffer;
  }

  private notifyUnlock(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.unlockListeners.length === 0) return;
    const listeners = this.unlockListeners.splice(0, this.unlockListeners.length);
    for (const cb of listeners) {
      try {
        cb();
      } catch {
        // Ignore listener errors
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 0.68, this.ctx.currentTime);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.68;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => this.notifyUnlock());
      } else if (this.ctx.state === 'running') {
        this.notifyUnlock();
      }
    } catch {
      // Ignore in restricted environments
    }
  }

  public play(name: SfxName): void {
    if (this.muted) return;
    if (!this.ctx || !this.masterGain) {
      this.unlock();
    }
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    switch (name) {
      case 'slash':
        this.playNoiseSweep(ctx, out, now, 0.14, 2400, 420, 0.45, 'bandpass');
        this.playTone(ctx, out, now, 'sawtooth', 520, 140, 0.11, 0.25);
        break;
      case 'crescent':
        this.playNoiseSweep(ctx, out, now, 0.26, 3200, 380, 0.5, 'bandpass');
        this.playTone(ctx, out, now, 'triangle', 740, 210, 0.24, 0.4);
        this.playTone(ctx, out, now + 0.03, 'sawtooth', 980, 320, 0.22, 0.22);
        break;
      case 'buster':
        this.playTone(ctx, out, now, 'square', 680, 190, 0.09, 0.22);
        this.playTone(ctx, out, now, 'triangle', 1100, 320, 0.08, 0.18);
        break;
      case 'beam':
        this.playTone(ctx, out, now, 'sawtooth', 260, 110, 0.42, 0.42);
        this.playTone(ctx, out, now, 'square', 520, 220, 0.36, 0.28);
        this.playNoiseSweep(ctx, out, now, 0.4, 1800, 300, 0.35, 'lowpass');
        break;
      case 'dualGun':
        this.playTone(ctx, out, now, 'square', 1150, 320, 0.055, 0.16);
        this.playNoiseSweep(ctx, out, now, 0.045, 3600, 1200, 0.18, 'highpass');
        break;
      case 'homing':
        for (let i = 0; i < 4; i++) {
          const t = now + i * 0.045;
          this.playTone(ctx, out, t, 'sine', 900 + i * 160, 1650 + i * 120, 0.11, 0.18);
          this.playTone(ctx, out, t, 'sawtooth', 420 + i * 80, 880, 0.09, 0.1);
        }
        break;
      case 'chargeFull':
        this.playTone(ctx, out, now, 'sine', 587, 880, 0.1, 0.22);
        this.playTone(ctx, out, now + 0.07, 'sine', 880, 1320, 0.16, 0.28);
        break;
      case 'jump':
        this.playTone(ctx, out, now, 'sine', 210, 520, 0.12, 0.24);
        break;
      case 'dash':
        this.playNoiseSweep(ctx, out, now, 0.14, 1600, 340, 0.32, 'bandpass');
        this.playTone(ctx, out, now, 'triangle', 360, 140, 0.1, 0.2);
        break;
      case 'warp':
        this.playTone(ctx, out, now, 'sine', 340, 1280, 0.16, 0.3);
        this.playTone(ctx, out, now + 0.05, 'triangle', 980, 440, 0.2, 0.26);
        this.playNoiseSweep(ctx, out, now, 0.22, 4200, 600, 0.25, 'bandpass');
        break;
      case 'hit':
        this.playNoiseSweep(ctx, out, now, 0.07, 1400, 260, 0.28, 'lowpass');
        this.playTone(ctx, out, now, 'triangle', 240, 75, 0.08, 0.28);
        break;
      case 'syncHit':
        this.playTone(ctx, out, now, 'sine', 660, 990, 0.1, 0.26);
        this.playTone(ctx, out, now + 0.05, 'triangle', 990, 1480, 0.14, 0.26);
        break;
      case 'linkBurst':
        this.playTone(ctx, out, now, 'sawtooth', 180, 880, 0.35, 0.35);
        this.playTone(ctx, out, now + 0.08, 'square', 360, 1240, 0.45, 0.28);
        this.playNoiseSweep(ctx, out, now + 0.05, 0.55, 2800, 240, 0.4, 'bandpass');
        break;
      case 'revive':
        this.playTone(ctx, out, now, 'sine', 523, 659, 0.12, 0.24);
        this.playTone(ctx, out, now + 0.1, 'sine', 659, 784, 0.12, 0.24);
        this.playTone(ctx, out, now + 0.2, 'sine', 784, 1046, 0.22, 0.28);
        break;
      case 'bossAlarm':
        for (let i = 0; i < 2; i++) {
          const t = now + i * 0.28;
          this.playTone(ctx, out, t, 'sawtooth', 440, 310, 0.22, 0.28);
        }
        break;
      case 'uiMove':
        this.playTone(ctx, out, now, 'sine', 620, 740, 0.045, 0.16);
        break;
      case 'uiConfirm':
        this.playTone(ctx, out, now, 'triangle', 520, 780, 0.08, 0.22);
        this.playTone(ctx, out, now + 0.06, 'sine', 780, 1170, 0.12, 0.24);
        break;
      case 'voiceBlip':
        this.playTone(ctx, out, now, 'sine', 740 + (Math.random() - 0.5) * 180, 920 + (Math.random() - 0.5) * 120, 0.032, 0.08);
        break;
      case 'weaknessHit':
        this.playTone(ctx, out, now, 'sine', 980, 1480, 0.09, 0.28);
        this.playTone(ctx, out, now + 0.035, 'triangle', 1320, 1980, 0.14, 0.26);
        this.playTone(ctx, out, now + 0.07, 'sine', 1760, 2340, 0.18, 0.22);
        break;
    }
  }

  private playTone(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playNoiseSweep(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    duration: number,
    filterStart: number,
    filterEnd: number,
    volume: number,
    filterType: BiquadFilterType,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(60, filterStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterEnd), startTime + duration);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }
}
