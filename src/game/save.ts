import { ACHIEVEMENTS } from "./achievements";
import type { Profile, RunResult } from "./types";

const KEY = "prism-orbit.profile.v1";
const VERSION = 1;

export function defaultProfile(): Profile {
  return {
    version: VERSION,
    playerName: "Pilot",
    xp: 0,
    level: 1,
    currency: 0,
    bestScore: 0,
    bestWave: 1,
    gamesPlayed: 0,
    totalShards: 0,
    totalRings: 0,
    maxCombo: 0,
    unlockedSkins: ["cyan"],
    activeSkin: "cyan",
    achievements: [],
    dailyDate: "",
    dailyProgress: 0,
    dailyClaimed: false,
    streak: 0,
    settings: { music: true, sfx: true, vibration: true, lowQuality: false },
  };
}

export function xpForLevel(level: number): number {
  return 100 + (level - 1) * 75;
}

function coerce(raw: unknown): Profile {
  const base = defaultProfile();
  if (!raw || typeof raw !== "object") return base;
  const p = raw as Partial<Profile>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : d);
  const arr = (v: unknown, d: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : d);
  const merged: Profile = {
    version: VERSION,
    playerName: typeof p.playerName === "string" && p.playerName.trim() ? p.playerName.trim().slice(0, 16) : base.playerName,
    xp: num(p.xp, 0),
    level: Math.max(1, num(p.level, 1)),
    currency: num(p.currency, 0),
    bestScore: num(p.bestScore, 0),
    bestWave: Math.max(1, num(p.bestWave, 1)),
    gamesPlayed: num(p.gamesPlayed, 0),
    totalShards: num(p.totalShards, 0),
    totalRings: num(p.totalRings, 0),
    maxCombo: num(p.maxCombo, 0),
    unlockedSkins: arr(p.unlockedSkins, ["cyan"]),
    activeSkin: typeof p.activeSkin === "string" ? p.activeSkin : "cyan",
    achievements: arr(p.achievements, []),
    dailyDate: typeof p.dailyDate === "string" ? p.dailyDate : "",
    dailyProgress: num(p.dailyProgress, 0),
    dailyClaimed: p.dailyClaimed === true,
    streak: num(p.streak, 0),
    settings: {
      music: p.settings?.music !== false,
      sfx: p.settings?.sfx !== false,
      vibration: p.settings?.vibration !== false,
      lowQuality: p.settings?.lowQuality === true,
    },
  };
  if (!merged.unlockedSkins.includes("cyan")) merged.unlockedSkins.push("cyan");
  if (!merged.unlockedSkins.includes(merged.activeSkin)) merged.activeSkin = "cyan";
  return merged;
}

/** Reads the profile, self-healing corrupted or partial saves. */
export function loadProfile(): Profile {
  if (typeof window === "undefined") return defaultProfile();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return defaultProfile();
    return coerce(JSON.parse(raw));
  } catch {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* storage disabled — run in memory */
    }
    return defaultProfile();
  }
}

export function saveProfile(profile: Profile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* quota or private mode — game stays playable in memory */
  }
}

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export const DAILY_GOAL = 1200;

/** Rolls the daily challenge over and maintains the play streak. */
export function refreshDaily(profile: Profile): Profile {
  const today = todayKey();
  if (profile.dailyDate === today) return profile;
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  return {
    ...profile,
    dailyDate: today,
    dailyProgress: 0,
    dailyClaimed: false,
    streak: profile.dailyDate === yesterday ? profile.streak + 1 : 1,
  };
}

export interface ApplyRunOutcome {
  profile: Profile;
  levelUps: number;
  unlocked: string[];
  xpGained: number;
  coinsGained: number;
  isBest: boolean;
}

export function applyRun(input: Profile, run: RunResult): ApplyRunOutcome {
  let profile = refreshDaily(input);
  const xpGained = Math.floor(run.score / 10) + run.shards * 2 + run.wave * 5;
  const coinsGained = run.shards + Math.floor(run.score / 250);
  const isBest = run.score > profile.bestScore;

  profile = {
    ...profile,
    xp: profile.xp + xpGained,
    currency: profile.currency + coinsGained,
    bestScore: Math.max(profile.bestScore, run.score),
    bestWave: Math.max(profile.bestWave, run.wave),
    gamesPlayed: profile.gamesPlayed + 1,
    totalShards: profile.totalShards + run.shards,
    totalRings: profile.totalRings + run.ringsCleared,
    maxCombo: Math.max(profile.maxCombo, run.maxCombo),
    dailyProgress: Math.min(DAILY_GOAL, profile.dailyProgress + run.score),
  };

  let levelUps = 0;
  while (profile.xp >= xpForLevel(profile.level)) {
    profile = { ...profile, xp: profile.xp - xpForLevel(profile.level), level: profile.level + 1 };
    levelUps += 1;
  }

  const unlocked: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (!profile.achievements.includes(a.id) && a.check(profile, run)) {
      unlocked.push(a.id);
      profile = { ...profile, achievements: [...profile.achievements, a.id], currency: profile.currency + a.reward };
    }
  }

  saveProfile(profile);
  return { profile, levelUps, unlocked, xpGained, coinsGained, isBest };
}
