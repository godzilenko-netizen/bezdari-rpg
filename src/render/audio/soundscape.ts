import { AudioSettings } from '../../core/config/settings';
import { ItemAudioMaterial, ItemRarity } from '../../core/items/itemDefinitions';

/**
 * Procedural WebAudio synthesizer for immersive material-based equipment sounds,
 * barefoot vs booted footsteps, chest creaks, dodge rolls, sword swings, and dummy hits.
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
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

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
      // Ignore headless/no-audio device errors
    }
  }

  public applySettings(next: AudioSettings): void {
    this.settings = { ...next };
    if (!this.ctx || !this.masterGain || !this.ambientGain) return;
    const master = next.muted ? 0 : next.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, this.ctx.currentTime, 0.04);
    this.ambientGain.gain.setTargetAtTime(next.ambientVolume * 0.45, this.ctx.currentTime, 0.08);
  }

  private ready(): boolean {
    return Boolean(
      this.ctx &&
        this.masterGain &&
        !this.settings.muted &&
        this.ctx.state !== 'suspended'
    );
  }

  public playFootstep(stepIndex: number, isBarefoot: boolean): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = isBarefoot ? 0.055 : 0.085;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.exp(-i / (data.length * (isBarefoot ? 0.18 : 0.26)));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    if (isBarefoot) {
      // Soft fleshy slap on stone
      filter.type = 'bandpass';
      filter.frequency.value = stepIndex % 2 === 0 ? 520 : 590;
      filter.Q.value = 0.9;
    } else {
      // Heavy heeled leather boot thud
      filter.type = 'lowpass';
      filter.frequency.value = stepIndex % 2 === 0 ? 255 : 295;
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(this.settings.sfxVolume * (isBarefoot ? 0.16 : 0.3), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playEquipMaterial(material: ItemAudioMaterial, equipping = true): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const v = this.settings.sfxVolume;

    if (material === 'iron' || material === 'lantern_chain') {
      // Crisp metallic clink + harmonic ring
      const freqs = material === 'lantern_chain' ? [880, 1320, 1760] : [420, 690];
      freqs.forEach((f, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(equipping ? f : f * 0.85, now + idx * 0.028);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(v * 0.22, now + idx * 0.028);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.028 + 0.18);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now + idx * 0.028);
        osc.stop(now + idx * 0.028 + 0.19);
      });
      return;
    }

    if (material === 'wood') {
      // Dry ash-wood grip clack
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(equipping ? 260 : 210, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(v * 0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    // Leather / Cloth tactile rustle & strap snap
    const dur = material === 'cloth' ? 0.19 : 0.14;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.sin((i / data.length) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = material === 'cloth' ? 920 : 380;
    filter.Q.value = 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(v * 0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playChestOpen(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const v = this.settings.sfxVolume;

    // Iron latch clank + oak hinge creak
    const creak = this.ctx.createOscillator();
    creak.type = 'sawtooth';
    creak.frequency.setValueAtTime(135, now);
    creak.frequency.linearRampToValueAtTime(195, now + 0.16);
    creak.frequency.exponentialRampToValueAtTime(92, now + 0.34);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 480;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(v * 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    creak.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    creak.start(now);
    creak.stop(now + 0.36);
  }

  public playSwingWhoosh(isUnarmed: boolean): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = isUnarmed ? 0.1 : 0.16;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isUnarmed ? 460 : 620, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + dur);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playDummyImpact(isCrit: boolean, isUnarmed: boolean): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = isUnarmed ? 150 : isCrit ? 265 : 210;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.12);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * (isCrit ? 0.44 : 0.32), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playDodgeRoll(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = 0.24;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.45));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 540;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public playUiClick(heavy = false): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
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

  public playSkillBurst(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const v = this.settings.sfxVolume;

    // Resonant Monk Qi / Elemental harmonic chord burst
    [220, 330, 528].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 0.28);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(v * 0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.31);
    });
  }

  /**
   * Path of Exile-style radiant ascending golden harmonic chord on Level-Up!
   */
  public playLevelUpChime(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const v = this.settings.sfxVolume;

    const chord = [293.66, 369.99, 440.0, 587.33, 880.0]; // D4, F#4, A4, D5, A5
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const start = now + idx * 0.055;
      const dur = 1.15 - idx * 0.08;
      const osc = this.ctx.createOscillator();
      osc.type = idx < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.008, start + dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(v * (idx === 0 ? 0.26 : 0.18), start + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    });
  }

  /**
   * Distinct loot drop chimes: subtle clink (normal), crisp chime (magic), resonant bell (rare/gem).
   */
  public playLootDrop(rarity: ItemRarity | 'gem'): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const v = this.settings.sfxVolume;

    if (rarity === 'normal') {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(v * 0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    const notes =
      rarity === 'magic'
        ? [523.25, 659.25]
        : rarity === 'gem'
          ? [587.33, 880.0, 1174.66]
          : [440.0, 659.25, 880.0];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + idx * 0.045;
      const dur = rarity === 'magic' ? 0.28 : 0.55;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(v * (rarity === 'magic' ? 0.18 : 0.24), t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  }

  public playWeaponSwap(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const v = this.settings.sfxVolume;
    [540, 820].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + i * 0.04;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 1.25, t0 + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(v * 0.2, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    });
  }
}
