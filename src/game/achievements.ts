import type { Profile, RunResult } from "./types";

export interface Achievement {
  id: string;
  title: string;
  description: string;
  reward: number;
  check: (p: Profile, r: RunResult | null) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-orbit", title: "First Orbit", description: "Play your first run", reward: 10, check: (p) => p.gamesPlayed >= 1 },
  { id: "score-500", title: "Warming Up", description: "Score 500 in one run", reward: 20, check: (p) => p.bestScore >= 500 },
  { id: "score-2000", title: "Gatecrasher", description: "Score 2,000 in one run", reward: 50, check: (p) => p.bestScore >= 2000 },
  { id: "score-6000", title: "Prism Master", description: "Score 6,000 in one run", reward: 120, check: (p) => p.bestScore >= 6000 },
  { id: "wave-8", title: "High Rise", description: "Reach peak 8", reward: 40, check: (p) => p.bestWave >= 8 },
  { id: "combo-15", title: "Rivet Chain", description: "Chain a x15 perfect combo", reward: 45, check: (p) => p.maxCombo >= 15 },
  { id: "shards-250", title: "Steel Aim", description: "Land 100 perfect drops in total", reward: 35, check: (p) => p.totalShards >= 100 },
  { id: "rings-500", title: "Master Builder", description: "Stack 500 blocks in total", reward: 60, check: (p) => p.totalRings >= 500 },
  { id: "level-5", title: "Rising Pilot", description: "Reach pilot level 5", reward: 50, check: (p) => p.level >= 5 },
  { id: "streak-3", title: "Daily Habit", description: "Play 3 days in a row", reward: 60, check: (p) => p.streak >= 3 },
];

export const SKINS: { id: string; name: string; cost: number; color: string; trail: string }[] = [
  { id: "cyan", name: "Pulse", cost: 0, color: "#38f0e4", trail: "#0ea5b7" },
  { id: "magenta", name: "Nova", cost: 60, color: "#ff5ecb", trail: "#a3238c" },
  { id: "amber", name: "Ember", cost: 120, color: "#ffb547", trail: "#c26f10" },
  { id: "lime", name: "Toxin", cost: 200, color: "#a6ff4d", trail: "#5c9e15" },
  { id: "violet", name: "Quasar", cost: 320, color: "#b18bff", trail: "#6a3fd6" },
];

export function skinById(id: string) {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}
