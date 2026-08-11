export type GamePhase = "ready" | "running" | "paused" | "over";

export interface GameSnapshot {
  phase: GamePhase;
  score: number;
  best: number;
  wave: number;
  shards: number;
  combo: number;
  shield: boolean;
  fps: number;
}

export interface RunResult {
  score: number;
  wave: number;
  shards: number;
  ringsCleared: number;
  durationMs: number;
  maxCombo: number;
}

export interface Settings {
  music: boolean;
  sfx: boolean;
  vibration: boolean;
  lowQuality: boolean;
}

export interface Profile {
  version: number;
  playerName: string;
  xp: number;
  level: number;
  currency: number;
  bestScore: number;
  bestWave: number;
  gamesPlayed: number;
  totalShards: number;
  totalRings: number;
  maxCombo: number;
  unlockedSkins: string[];
  activeSkin: string;
  achievements: string[];
  dailyDate: string;
  dailyProgress: number;
  dailyClaimed: boolean;
  streak: number;
  settings: Settings;
}
