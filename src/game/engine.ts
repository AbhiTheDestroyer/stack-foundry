import { audio } from "./audio";
import { skinById } from "./achievements";
import type { GamePhase, GameSnapshot, RunResult } from "./types";

interface Block {
  x: number;
  w: number;
}
interface Trim {
  x: number;
  y: number;
  w: number;
  vy: number;
  vr: number;
  rot: number;
  life: number;
  color: string;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}
interface Floater {
  x: number;
  y: number;
  life: number;
  text: string;
  color: string;
}

export interface EngineOptions {
  skinId: string;
  lowQuality: boolean;
  vibration: boolean;
  onSnapshot: (s: GameSnapshot) => void;
  onGameOver: (r: RunResult) => void;
}

/**
 * Stack Foundry core engine.
 * Timing stacker: a layer slides across the top of the tower; tap to drop it.
 * Overhang is trimmed off and tumbles away. Perfect drops grow the combo.
 * Owns only simulation + rendering; UI, saves and network live in React layers.
 */
export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: EngineOptions;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private fpsSamples = 0;
  private fpsTime = 0;
  private fps = 60;

  private w = 0;
  private h = 0;
  private bh = 22;
  private groundY = 0;
  private startW = 100;

  private phase: GamePhase = "ready";
  private blocks: Block[] = [];
  private base: Block = { x: 0, w: 0 };
  private mover: Block = { x: 0, w: 0 };
  private moverDir: 1 | -1 = 1;
  private moverSpeed = 100;
  private scroll = 0;
  private scrollTarget = 0;

  private trims: Trim[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];

  private score = 0;
  private best = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfects = 0;
  private shake = 0;
  private flash = 0;
  private startedAt = 0;
  private huePulse = 0;
  private snapshotTimer = 0;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D context unavailable on this device");
    this.ctx = ctx;
    this.opts = opts;
    this.resize();
  }

  setBest(best: number) {
    this.best = best;
  }
  setOptions(partial: Partial<EngineOptions>) {
    this.opts = { ...this.opts, ...partial };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dprCap = this.opts?.lowQuality ? 1 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.bh = Math.max(18, Math.round(Math.min(this.w, this.h) * 0.055));
    this.groundY = this.h * 0.82;
    this.startW = this.w * 0.52;
  }

  private get wave(): number {
    return Math.min(99, Math.floor(this.blocks.length / 10) + 1);
  }

  private emit() {
    this.opts.onSnapshot({
      phase: this.phase,
      score: this.score,
      best: Math.max(this.best, this.score),
      wave: this.wave,
      shards: this.perfects,
      combo: this.combo,
      shield: false,
      fps: Math.round(this.fps),
    });
  }

  private speedFor(count: number): number {
    return Math.min(this.w * 1.7, this.w * 0.55 + count * this.w * 0.028 + this.wave * this.w * 0.02);
  }

  private reset() {
    this.blocks = [];
    this.base = { x: this.w / 2 - this.startW / 2, w: this.startW };
    this.moverDir = Math.random() < 0.5 ? 1 : -1;
    this.mover = { x: this.moverDir === 1 ? -this.startW : this.w, w: this.startW };
    this.moverSpeed = this.speedFor(0);
    this.trims = [];
    this.particles = [];
    this.floaters = [];
    this.scroll = 0;
    this.scrollTarget = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.shake = 0;
    this.flash = 0;
    this.huePulse = 0;
    this.startedAt = performance.now();
  }

  start() {
    this.reset();
    this.phase = "running";
    this.emit();
    this.loop(performance.now());
  }

  pause() {
    if (this.phase !== "running") return;
    this.phase = "paused";
    cancelAnimationFrame(this.raf);
    this.emit();
  }

  resume() {
    if (this.phase !== "paused") return;
    this.phase = "running";
    this.last = performance.now();
    this.emit();
    this.loop(performance.now());
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.phase = "over";
  }

  private buzz(ms: number) {
    if (!this.opts.vibration) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* unsupported */
    }
  }

  private floater(text: string, color: string, x: number, y: number) {
    this.floaters.push({ x, y, life: 0.9, text, color });
  }

  private spawnBurst(x: number, y: number, count: number, color: string) {
    if (this.opts.lowQuality) count = Math.ceil(count / 2);
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 30 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 60,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color,
        size: 1.5 + Math.random() * 2.5,
      });
    }
    if (this.particles.length > 200) this.particles.splice(0, this.particles.length - 200);
  }

  private gameOver() {
    if (this.phase === "over") return;
    // The last layer tumbles off instead of vanishing.
    this.trims.push({
      x: this.mover.x,
      y: this.groundY - (this.blocks.length + 1) * this.bh + this.scroll,
      w: this.mover.w,
      vy: -120,
      vr: (Math.random() - 0.5) * 6,
      rot: 0,
      life: 1.1,
      color: skinById(this.opts.skinId).color,
    });
    this.phase = "over";
    cancelAnimationFrame(this.raf);
    this.shake = 14;
    audio.play("hit");
    this.buzz(60);
    this.draw();
    this.emit();
    this.opts.onGameOver({
      score: this.score,
      wave: this.wave,
      shards: this.perfects,
      ringsCleared: this.blocks.length,
      durationMs: performance.now() - this.startedAt,
      maxCombo: this.maxCombo,
    });
  }

  /** Single input action: drop the moving layer. */
  tap() {
    if (this.phase !== "running") return;
    const prev = this.blocks.length > 0 ? this.blocks[this.blocks.length - 1] : this.base;
    const topY = this.groundY - (this.blocks.length + 1) * this.bh + this.scroll;
    const left = Math.max(prev.x, this.mover.x);
    const right = Math.min(prev.x + prev.w, this.mover.x + this.mover.w);
    let ow = right - left;
    const dx = Math.abs(this.mover.x - prev.x);

    if (ow < 4) {
      this.spawnBurst(this.mover.x + this.mover.w / 2, topY, 24, "#ff5a5a");
      this.gameOver();
      return;
    }

    if (dx <= 4 && ow >= prev.w - 4) {
      // Perfect landing: keep full width, grow the combo.
      ow = prev.w;
      this.perfects += 1;
      this.combo += 1;
      this.score += 40;
      this.flash = 0.22;
      this.huePulse = 8;
      this.floater(dx <= 1.5 ? "PERFECT +40" : "PERFECT", "#ffd166", prev.x + ow / 2, topY);
      this.spawnBurst(prev.x + ow / 2, topY, 16, "#ffd166");
      audio.play("shard");
      this.buzz(12);
      if (this.combo > 0 && this.combo % 5 === 0) {
        audio.play("reward");
        this.floater(`COMBO x${this.combo}`, "#7ef9ff", prev.x + ow / 2, topY - 22);
      }
    } else {
      this.combo = 0;
      // Spawn the trimmed offcut so it falls with weight.
      if (this.mover.x < left) {
        this.trims.push({ x: this.mover.x, y: topY, w: left - this.mover.x, vy: 140, vr: -3 - Math.random() * 2, rot: 0, life: 1.4, color: "#8891c9" });
      }
      if (this.mover.x + this.mover.w > right) {
        this.trims.push({ x: right, y: topY, w: this.mover.x + this.mover.w - right, vy: 140, vr: 3 + Math.random() * 2, rot: 0, life: 1.4, color: "#8891c9" });
      }
      this.shake = Math.min(7, 2 + (prev.w - ow) / 14);
      this.floater(`-${prev.w - ow}`, "#ff8fa3", this.mover.x + this.mover.w, topY);
      audio.play("pass");
      this.buzz(8);
    }

    this.blocks.push({ x: left, w: ow });
    const gain = 10 + this.combo * 2;
    this.score += gain;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    this.moverDir = this.moverDir === 1 ? -1 : 1;
    this.mover = { x: this.moverDir === 1 ? -ow : this.w, w: ow };
    this.moverSpeed = this.speedFor(this.blocks.length);
    this.scrollTarget = Math.min(0, this.h * 0.3 - (this.groundY - this.blocks.length * this.bh));
  }

  private update(dt: number) {
    this.mover.x += this.moverDir * this.moverSpeed * dt;
    if (this.mover.x > this.w + 40) {
      this.mover.x = this.w + 40;
      this.moverDir = -1;
    }
    if (this.mover.x + this.mover.w < -40) {
      this.mover.x = -40 - this.mover.w;
      this.moverDir = 1;
    }

    this.scroll += (this.scrollTarget - this.scroll) * Math.min(1, 9 * dt);
    if (this.huePulse > 0) this.huePulse = Math.max(0, this.huePulse - dt * 14);

    for (const t of this.trims) {
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy += 900 * dt;
      t.rot += t.vr * dt;
      t.x += t.vr * 18 * dt;
    }
    this.trims = this.trims.filter((t) => t.life > 0 && t.y < this.h + 80);

    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= 36 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 40);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private blockColor(i: number): string {
    const pulse = i === this.blocks.length - 1 ? this.huePulse : 0;
    return `hsl(${(205 + i * 9) % 360} 72% ${52 + pulse}%)`;
  }

  private draw() {
    const ctx = this.ctx;
    const skin = skinById(this.opts.skinId);
    ctx.save();
    if (this.shake > 0) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    const bg = ctx.createLinearGradient(0, 0, 0, this.h);
    bg.addColorStop(0, "#0b1030");
    bg.addColorStop(1, "#070b1c");
    ctx.fillStyle = bg;
    ctx.fillRect(-30, -30, this.w + 60, this.h + 60);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,209,102,${this.flash * 0.35})`;
      ctx.fillRect(-30, -30, this.w + 60, this.h + 60);
    }

    // Parallax city grid for depth (pure code, no assets).
    if (!this.opts.lowQuality) {
      ctx.strokeStyle = "rgba(110,140,220,0.07)";
      ctx.lineWidth = 1;
      const gap = 44;
      const off = (this.scroll * 0.3) % gap;
      for (let y = this.h - gap + off; y > -gap; y -= gap) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.w, y);
        ctx.stroke();
      }
    }

    const n = this.blocks.length;

    // Foundation.
    this.roundRect(this.base.x - 8, this.groundY + this.scroll, this.base.w + 16, 14, 4);
    ctx.fillStyle = "#1c2455";
    ctx.fill();
    ctx.fillStyle = "#2c3875";
    ctx.fillRect(this.base.x - 8, this.groundY + this.scroll, this.base.w + 16, 4);

    // Tower.
    const r = Math.min(7, this.bh * 0.28);
    for (let i = 0; i < n; i += 1) {
      const b = this.blocks[i];
      const y = this.groundY - (i + 1) * this.bh + this.scroll;
      if (y > this.h || y < -this.bh) continue;
      this.roundRect(b.x, y, b.w, this.bh - 2, r);
      ctx.fillStyle = this.blockColor(i);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(b.x + 1, y, b.w - 2, 3);
    }

    // Moving layer.
    if (this.phase === "running") {
      const my = this.groundY - (n + 1) * this.bh + this.scroll;
      // Drop guide line against the block below.
      const prev = n > 0 ? this.blocks[n - 1] : this.base;
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(prev.x, my);
      ctx.lineTo(prev.x, my + this.bh);
      ctx.moveTo(prev.x + prev.w, my);
      ctx.lineTo(prev.x + prev.w, my + this.bh);
      ctx.stroke();
      ctx.setLineDash([]);

      this.roundRect(this.mover.x, my, this.mover.w, this.bh - 2, r);
      ctx.fillStyle = skin.color;
      ctx.shadowColor = skin.trail;
      ctx.shadowBlur = this.opts.lowQuality ? 0 : 16;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(this.mover.x + 1, my, this.mover.w - 2, 3);
    }

    // Tumbling offcuts.
    for (const t of this.trims) {
      ctx.save();
      ctx.translate(t.x + t.w / 2, t.y + this.bh / 2);
      ctx.rotate(t.rot);
      ctx.globalAlpha = Math.min(1, t.life);
      ctx.fillStyle = t.color;
      ctx.fillRect(-t.w / 2, -this.bh / 2, t.w, this.bh - 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Particles.
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Floating score text.
    ctx.textAlign = "center";
    ctx.font = "700 15px system-ui, sans-serif";
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, f.life);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private loop = (now: number) => {
    if (this.phase !== "running") return;
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(0.05, raw > 0 ? raw : 0.016);

    this.fpsSamples += 1;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsSamples / this.fpsTime;
      this.fpsSamples = 0;
      this.fpsTime = 0;
    }

    // Fixed-step simulation keeps timing identical on frame spikes.
    this.acc += dt;
    const step = 1 / 120;
    let guard = 0;
    while (this.acc >= step && guard < 8) {
      this.update(step);
      this.acc -= step;
      guard += 1;
      if (this.phase !== "running") break;
    }
    if (this.phase !== "running") return;
    this.acc = Math.min(this.acc, step);
    this.draw();

    this.snapshotTimer += dt;
    if (this.snapshotTimer > 0.1) {
      this.snapshotTimer = 0;
      this.emit();
    }
  };
}
