import { AudioSettings } from '../../core/config/settings';

/**
 * Procedural WebAudio synthesizer for crisp stone footsteps, UI clicks,
 * and subtle Valheim-like hearth/wind ambience (zero external audio files needed).
 */
export class ProceduralSoundscape {
  private ctx: AudioContext | null = null;
  private ambientGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private settings: AudioSettings;
  private initialized = false;

  constructor(initialSettings: AudioSettings) {
    this.settings = { ...initialSettings };
  }

  public unlockAndStart(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      // Subtle dark cathedral wind / distant hearth rumble
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i]!;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 185;

      this.ambientGain = this.ctx.createGain();
      noise.connect(filter);
      filter.connect(this.ambientGain);
      this.ambientGain.connect(this.masterGain);
      noise.start();

      this.initialized = true;
      this.applySettings(this.settings);
    } catch {
      // Ignore environments without audio output devices
    }
  }

  public applySettings(next: AudioSettings): void {
    this.settings = { ...next };
    if (!this.ctx || !this.masterGain || !this.ambientGain) return;
    const master = next.muted ? 0 : next.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, this.ctx.currentTime, 0.04);
    this.ambientGain.gain.setTargetAtTime(next.ambientVolume * 0.45, this.ctx.currentTime, 0.08);
  }

  public playStoneFootstep(stepIndex: number): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const dur = 0.075;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.exp(-i / (data.length * 0.24));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = stepIndex % 2 === 0 ? 310 : 355;
    bandpass.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(this.settings.sfxVolume * 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playUiClick(heavy = false): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 165 : 240, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 72 : 115, now + 0.08);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(this.settings.sfxVolume * 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}
