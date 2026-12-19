/**
 * Optional procedural Web Audio API sound effects:
 * subtle transformer hum (50/60 Hz) and fault pop/crackle.
 * Zero external audio files.
 */
export class LabSound {
  private ctx: AudioContext | null = null;
  private humOsc: OscillatorNode | null = null;
  private humSub: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private enabled = false;

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      if (this.humGain && this.ctx) {
        this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.humGain = this.ctx.createGain();
      this.humGain.gain.value = 0;
      this.humGain.connect(this.ctx.destination);

      this.humOsc = this.ctx.createOscillator();
      this.humOsc.type = 'sawtooth';
      this.humOsc.frequency.value = 100;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 210;

      this.humSub = this.ctx.createOscillator();
      this.humSub.type = 'sine';
      this.humSub.frequency.value = 50;

      this.humOsc.connect(filter);
      filter.connect(this.humGain);
      this.humSub.connect(this.humGain);

      this.humOsc.start();
      this.humSub.start();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public updateHum(freqHz: number, active: boolean, stress: number): void {
    if (!this.enabled || !this.ctx || !this.humGain || !this.humOsc || !this.humSub) return;
    const t = this.ctx.currentTime;
    this.humSub.frequency.setTargetAtTime(freqHz, t, 0.1);
    this.humOsc.frequency.setTargetAtTime(freqHz * 2, t, 0.1);
    const vol = active ? Math.min(0.08, 0.012 + stress * 0.055) : 0;
    this.humGain.gain.setTargetAtTime(vol, t, 0.12);
  }

  public playPop(heavy = false): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * (heavy ? 0.25 : 0.12));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.18));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.25 : 0.12));

    noise.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public dispose(): void {
    try {
      this.humOsc?.stop();
      this.humSub?.stop();
      this.ctx?.close();
    } catch {
      // ignore close errors
    }
    this.ctx = null;
  }
}
