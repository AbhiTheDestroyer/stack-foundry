/**
 * Procedural audio manager. All sound is synthesised with the WebAudio API,
 * so the game ships with zero audio files (no licensing risk, no download cost).
 */
type Sfx = "tap" | "pass" | "shard" | "power" | "hit" | "reward" | "ui";

class AudioManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private step = 0;
  musicEnabled = true;
  sfxEnabled = true;

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.16;
        this.musicGain.connect(this.ctx.destination);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.28;
        this.sfxGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  unlock() {
    this.ensure();
  }

  setMusic(on: boolean) {
    this.musicEnabled = on;
    if (on) this.startMusic();
    else this.stopMusic();
  }

  setSfx(on: boolean) {
    this.sfxEnabled = on;
  }

  private blip(freq: number, dur: number, type: OscillatorType, gain: number, slide = 0) {
    const ctx = this.ensure();
    if (!ctx || !this.sfxGain) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gain, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  play(kind: Sfx) {
    if (!this.sfxEnabled) return;
    switch (kind) {
      case "tap":
        return this.blip(420, 0.07, "square", 0.25, 120);
      case "ui":
        return this.blip(660, 0.06, "triangle", 0.3);
      case "pass":
        return this.blip(520, 0.1, "triangle", 0.22, 180);
      case "shard":
        return this.blip(880, 0.12, "sine", 0.32, 420);
      case "power":
        this.blip(600, 0.14, "sine", 0.3, 300);
        return this.blip(900, 0.2, "triangle", 0.22, 400);
      case "hit":
        return this.blip(180, 0.35, "sawtooth", 0.36, -120);
      case "reward":
        this.blip(660, 0.12, "triangle", 0.28);
        window.setTimeout(() => this.blip(880, 0.16, "triangle", 0.28), 110);
        return;
    }
  }

  startMusic() {
    if (!this.musicEnabled || this.musicTimer !== null) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const scale = [196, 233, 262, 294, 349, 392, 466, 523];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain) return;
      const note = scale[(this.step * 3) % scale.length];
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = this.step % 4 === 0 ? "triangle" : "sine";
      osc.frequency.value = this.step % 8 === 0 ? note / 2 : note;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.5, now + 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      osc.connect(env);
      env.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.55);
      this.step += 1;
    }, 300);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  suspend() {
    this.stopMusic();
    if (this.ctx && this.ctx.state === "running") void this.ctx.suspend();
  }

  resume() {
    this.ensure();
    if (this.musicEnabled) this.startMusic();
  }
}

export const audio = new AudioManager();
