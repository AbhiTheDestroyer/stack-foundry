"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameEngine } from "@/game/engine";
import { audio } from "@/game/audio";
import { ACHIEVEMENTS, SKINS, skinById } from "@/game/achievements";
import { DAILY_GOAL, applyRun, defaultProfile, loadProfile, refreshDaily, saveProfile, xpForLevel } from "@/game/save";
import type { GameSnapshot, Profile, RunResult } from "@/game/types";
import { Bar, GameButton, Panel, Stat, Toggle } from "@/components/ui";

type Screen = "splash" | "menu" | "play" | "profile" | "achievements" | "leaderboard" | "settings" | "shop" | "about";

interface Entry {
  id: number;
  playerName: string;
  score: number;
  wave: number;
}

const emptySnapshot: GameSnapshot = {
  phase: "ready",
  score: 0,
  best: 0,
  wave: 1,
  shards: 0,
  combo: 0,
  shield: false,
  fps: 60,
};

export default function Game() {
  const [screen, setScreen] = useState<Screen>("splash");
  const [profile, setProfile] = useState<Profile>(defaultProfile);
  const [snapshot, setSnapshot] = useState<GameSnapshot>(emptySnapshot);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [rewards, setRewards] = useState<{ xp: number; coins: number; levelUps: number; unlocked: string[]; isBest: boolean } | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [toast, setToast] = useState<string | null>(null);
  const [continueUsed, setContinueUsed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2200);
  }, []);

  /* ---------- boot ---------- */
  useEffect(() => {
    const loaded = refreshDaily(loadProfile());
    saveProfile(loaded);
    setProfile(loaded);
    audio.setMusic(loaded.settings.music);
    audio.setSfx(loaded.settings.sfx);
    const t = window.setTimeout(() => setScreen("menu"), 1500);
    return () => window.clearTimeout(t);
  }, []);

  /* ---------- lifecycle: pause + audio on blur ---------- */
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        audio.suspend();
        if (engineRef.current && snapshot.phase === "running") {
          engineRef.current.pause();
          setPaused(true);
        }
      } else if (profileRef.current.settings.music) {
        audio.resume();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [snapshot.phase]);

  const update = useCallback((next: Profile) => {
    saveProfile(next);
    setProfile(next);
  }, []);

  /* ---------- game over ---------- */
  const handleGameOver = useCallback(
    (run: RunResult) => {
      setResult(run);
      const outcome = applyRun(profileRef.current, run);
      setProfile(outcome.profile);
      setRewards({
        xp: outcome.xpGained,
        coins: outcome.coinsGained,
        levelUps: outcome.levelUps,
        unlocked: outcome.unlocked,
        isBest: outcome.isBest,
      });
      setSubmitState("idle");
      if (outcome.unlocked.length || outcome.levelUps) audio.play("reward");
    },
    [],
  );

  /* ---------- engine mount ---------- */
  useEffect(() => {
    if (screen !== "play") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: GameEngine;
    try {
      engine = new GameEngine(canvas, {
        skinId: profileRef.current.activeSkin,
        lowQuality: profileRef.current.settings.lowQuality,
        vibration: profileRef.current.settings.vibration,
        onSnapshot: setSnapshot,
        onGameOver: handleGameOver,
      });
    } catch {
      showToast("Graphics unavailable on this device");
      setScreen("menu");
      return;
    }
    engineRef.current = engine;
    engine.setBest(profileRef.current.bestScore);
    audio.unlock();
    if (profileRef.current.settings.music) audio.startMusic();
    engine.start();

    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      engine.destroy();
      engineRef.current = null;
    };
  }, [screen, handleGameOver, showToast]);

  const startRun = () => {
    setResult(null);
    setRewards(null);
    setPaused(false);
    setContinueUsed(false);
    setSnapshot({ ...emptySnapshot, phase: "running", best: profile.bestScore });
    if (screen === "play" && engineRef.current) engineRef.current.start();
    else setScreen("play");
  };

  const retry = () => {
    setResult(null);
    setRewards(null);
    setContinueUsed(false);
    engineRef.current?.start();
  };

  const quitToMenu = () => {
    engineRef.current?.destroy();
    setPaused(false);
    setResult(null);
    setScreen("menu");
  };

  const secondChance = () => {
    const cost = 60;
    if (profile.currency < cost || continueUsed) return;
    update({ ...profile, currency: profile.currency - cost });
    setContinueUsed(true);
    setResult(null);
    setRewards(null);
    audio.play("power");
    engineRef.current?.start();
    showToast("Second chance used — go again!");
  };

  /* ---------- leaderboard ---------- */
  const loadBoard = useCallback(async () => {
    setEntries(null);
    setBoardError(null);
    try {
      const res = await fetch("/api/leaderboard", { cache: "no-store" });
      const data = (await res.json()) as { ok: boolean; entries: Entry[]; error?: string };
      if (!data.ok) setBoardError(data.error ?? "Leaderboard offline");
      setEntries(data.entries ?? []);
    } catch {
      setEntries([]);
      setBoardError("You are offline — the game still works fine.");
    }
  }, []);

  useEffect(() => {
    if (screen === "leaderboard") void loadBoard();
  }, [screen, loadBoard]);

  const submitScore = async () => {
    if (!result || submitState === "sending" || submitState === "sent") return;
    setSubmitState("sending");
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: profile.playerName,
          score: result.score,
          wave: result.wave,
          shards: result.shards,
        }),
      });
      const data = (await res.json()) as { ok: boolean };
      setSubmitState(data.ok ? "sent" : "failed");
      if (!data.ok) showToast("Could not reach the leaderboard");
    } catch {
      setSubmitState("failed");
      showToast("No connection — score saved locally");
    }
  };

  const share = async () => {
    if (!result) return;
    const text = `I stacked ${result.ringsCleared} layers and scored ${result.score} in Stack Foundry. Beat that!`;
    try {
      if (navigator.share) await navigator.share({ title: "Prism Orbit", text });
      else {
        await navigator.clipboard.writeText(text);
        showToast("Result copied to clipboard");
      }
    } catch {
      /* user cancelled */
    }
  };

  const dailyDone = profile.dailyProgress >= DAILY_GOAL;
  const nextLevelXp = xpForLevel(profile.level);
  const unlockedAchievements = useMemo(() => new Set(profile.achievements), [profile.achievements]);

  const claimDaily = () => {
    if (!dailyDone || profile.dailyClaimed) return;
    update({ ...profile, dailyClaimed: true, currency: profile.currency + 100, xp: profile.xp + 80 });
    audio.play("reward");
    showToast("Daily reward claimed: +100 shards");
  };

  const buySkin = (id: string) => {
    const skin = skinById(id);
    if (profile.unlockedSkins.includes(id)) {
      update({ ...profile, activeSkin: id });
      return;
    }
    if (profile.currency < skin.cost) {
      showToast("Not enough shards yet");
      return;
    }
    update({
      ...profile,
      currency: profile.currency - skin.cost,
      unlockedSkins: [...profile.unlockedSkins, id],
      activeSkin: id,
    });
    audio.play("reward");
  };

  /* ---------- screens ---------- */
  const Header = ({ title }: { title: string }) => (
    <div className="mb-4 flex items-center gap-3">
      <button
        onClick={() => {
          audio.play("ui");
          setScreen("menu");
        }}
        className="h-11 w-11 rounded-2xl border border-white/15 bg-white/5 text-lg"
        aria-label="Back"
      >
        ‹
      </button>
      <h2 className="text-xl font-black uppercase tracking-widest">{title}</h2>
    </div>
  );

  return (
    <main className="relative mx-auto flex h-[100dvh] w-full max-w-[520px] flex-col overflow-hidden bg-[#070b1c]">
      {screen === "splash" && (
        <div className="flex h-full flex-col items-center justify-center gap-6 animate-[fadeIn_.6s_ease]">
          <div className="relative h-32 w-32 animate-[spin_6s_linear_infinite]">
            <div className="absolute inset-0 rounded-full border-8 border-rose-400/70 border-t-transparent" />
            <div className="absolute inset-5 rounded-full border-4 border-cyan-300/70 border-b-transparent" />
          </div>
          <h1 className="text-2xl font-black tracking-[0.25em] text-cyan-300">STACK FOUNDRY</h1>
          <p className="text-xs uppercase tracking-widest text-slate-500">Loading…</p>
        </div>
      )}

      {screen === "menu" && (
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="mt-2 text-center">
            <h1 className="text-4xl font-black tracking-[0.18em] text-cyan-300 drop-shadow-[0_0_18px_rgba(56,240,228,.35)]">
              STACK
            </h1>
            <h1 className="-mt-1 text-4xl font-black tracking-[0.28em] text-white">FOUNDRY</h1>
            <p className="mt-2 text-xs uppercase tracking-[0.25em] text-slate-400">Tap to drop. Stack to the sky.</p>
          </div>

          <Panel className="flex items-center gap-4">
            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-cyan-400/15 text-xl font-black text-cyan-300">
              {profile.level}
            </div>
            <div className="flex-1">
              <div className="flex justify-between text-xs text-slate-300">
                <span className="font-semibold">{profile.playerName}</span>
                <span>
                  {profile.xp}/{nextLevelXp} XP
                </span>
              </div>
              <div className="mt-2">
                <Bar value={profile.xp} max={nextLevelXp} />
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Shards</div>
              <div className="text-lg font-bold text-amber-300">{profile.currency}</div>
            </div>
          </Panel>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Best" value={profile.bestScore} />
            <Stat label="Best peak" value={profile.bestWave} />
          </div>

          <GameButton onClick={startRun}>▶ Play</GameButton>

          <Panel>
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Daily Challenge</span>
              <span className="text-slate-400">🔥 {profile.streak} day streak</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">Score {DAILY_GOAL} points today</p>
            <div className="mt-3">
              <Bar value={profile.dailyProgress} max={DAILY_GOAL} color="bg-amber-400" />
            </div>
            <div className="mt-3">
              <GameButton
                variant={dailyDone && !profile.dailyClaimed ? "gold" : "ghost"}
                disabled={!dailyDone || profile.dailyClaimed}
                onClick={claimDaily}
              >
                {profile.dailyClaimed ? "Claimed today" : dailyDone ? "Claim +100 shards" : `${profile.dailyProgress}/${DAILY_GOAL}`}
              </GameButton>
            </div>
          </Panel>

          <div className="grid grid-cols-2 gap-3">
            <GameButton variant="ghost" onClick={() => setScreen("leaderboard")}>🏆 Ranks</GameButton>
            <GameButton variant="ghost" onClick={() => setScreen("achievements")}>🎖 Awards</GameButton>
            <GameButton variant="ghost" onClick={() => setScreen("shop")}>🎨 Skins</GameButton>
            <GameButton variant="ghost" onClick={() => setScreen("profile")}>👤 Profile</GameButton>
            <GameButton variant="ghost" onClick={() => setScreen("settings")}>⚙ Settings</GameButton>
            <GameButton variant="ghost" onClick={() => setScreen("about")}>ℹ About</GameButton>
          </div>
        </div>
      )}

      {screen === "play" && (
        <div className="relative h-full w-full">
          <canvas
            ref={canvasRef}
            className="h-full w-full touch-none"
            onPointerDown={(e) => {
              e.preventDefault();
              engineRef.current?.tap();
            }}
          />

          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Score</div>
              <div className="text-3xl font-black tabular-nums text-white">{snapshot.score}</div>
              <div className="text-xs text-slate-400">Best {Math.max(profile.bestScore, snapshot.score)}</div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <div className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-widest">
                Peak {snapshot.wave}
 
             </div>
              {snapshot.combo > 1 && (
                <div className="rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-300">
                  x{snapshot.combo} combo
                </div>
              )}
              {snapshot.shield && (
                <div className="rounded-full bg-cyan-400/20 px-3 py-1 text-xs font-bold text-cyan-200">shield</div>
              )}
              <div className="text-[10px] text-amber-300">◆ {snapshot.shards}</div>
            </div>
          </div>

          <button
            onClick={() => {
              audio.play("ui");
              engineRef.current?.pause();
              setPaused(true);
            }}
            className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 h-14 w-14 rounded-2xl border border-white/15 bg-black/40 text-xl backdrop-blur"
            aria-label="Pause"
          >
            ❚❚
          </button>

          {!result && !paused && snapshot.score === 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-28 text-center text-sm uppercase tracking-[0.25em] text-slate-400 animate-pulse">
              Tap to drop the layer
            </div>
          )}

          {paused && !result && (
            <Overlay>
              <Panel className="w-full">
                <h2 className="mb-4 text-center text-2xl font-black uppercase tracking-widest">Paused</h2>
                <div className="flex flex-col gap-3">
                  <GameButton
                    onClick={() => {
                      setPaused(false);
                      engineRef.current?.resume();
                    }}
                  >
                    Resume
                  </GameButton>
                  <GameButton variant="ghost" onClick={() => { setPaused(false); retry(); }}>
                    Restart
                  </GameButton>
                  <GameButton variant="ghost" onClick={() => { setPaused(false); setScreen("settings"); }}>
                    Settings
                  </GameButton>
                  <GameButton variant="danger" onClick={quitToMenu}>
                    Exit to menu
                  </GameButton>
                </div>
              </Panel>
            </Overlay>
          )}

          {result && (
            <Overlay>
              <Panel className="game-over-panel w-full">
                <h2 className="text-center text-2xl font-black uppercase tracking-widest text-rose-300">Run over</h2>
                {rewards?.isBest && (
                  <p className="mt-1 text-center text-xs font-bold uppercase tracking-widest text-amber-300">
                    ★ New personal best
                  </p>
                )}
                <div className="game-over-stats mt-3 grid grid-cols-2 gap-2 landscape:grid-cols-4 landscape:gap-2 sm:mt-4 sm:gap-3">
                  <Stat label="Score" value={result.score} />
                  <Stat label="Best" value={profile.bestScore} />
                  <Stat label="Peak" value={result.wave} />
                  <Stat label="Max combo" value={result.maxCombo} />
                </div>
                {rewards && (
                  <p className="mt-3 text-center text-xs text-slate-300">
                    +{rewards.xp} XP · +{rewards.coins} shards
                    {rewards.levelUps > 0 && ` · Level up! Now ${profile.level}`}
                    {rewards.unlocked.length > 0 &&
                      ` · Unlocked ${rewards.unlocked
                        .map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.title ?? id)
                        .join(", ")}`}
                  </p>
                )}
		<div className="game-over-actions mt-3 grid grid-cols-1 gap-2 landscape:grid-cols-2 landscape:gap-2 sm:mt-4 sm:gap-3">
		  {!continueUsed && (
		    <GameButton
		      variant="gold"
		      disabled={profile.currency < 60}
		      onClick={secondChance}
		    >
		      Second chance · 60 ◆
		    </GameButton>
		  )}

		  <GameButton onClick={retry}>
		    Retry
		  </GameButton>

		  <GameButton
		    variant="ghost"
		    onClick={submitScore}
		    disabled={submitState === "sent"}
		  >
		    {submitState === "sending"
		      ? "Sending…"
		      : submitState === "sent"
		        ? "Submitted ✓"
		        : "Submit score"}
		  </GameButton>

		  <GameButton variant="ghost" onClick={share}>
		    Share
		  </GameButton>

		  <GameButton variant="danger" onClick={quitToMenu}>
		    Home
		  </GameButton>
		</div>
              </Panel>
            </Overlay>
          )}
        </div>
      )}

      {screen === "leaderboard" && (
        <ScrollScreen>
          <Header title="Leaderboard" />
          {boardError && <p className="mb-3 rounded-2xl bg-amber-400/10 p-3 text-xs text-amber-200">{boardError}</p>}
          {entries === null ? (
            <p className="text-sm text-slate-400">Loading ranks…</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-slate-400">No scores yet. Be the first to submit one.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {entries.map((e, i) => (
                <div key={e.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3">
                  <span className={`w-6 text-sm font-black ${i < 3 ? "text-amber-300" : "text-slate-500"}`}>{i + 1}</span>
                  <span className="flex-1 truncate text-sm font-semibold">{e.playerName}</span>
                  <span className="text-xs text-slate-400">W{e.wave}</span>
                  <span className="w-16 text-right font-bold tabular-nums">{e.score}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4">
            <GameButton variant="ghost" onClick={() => void loadBoard()}>Refresh</GameButton>
          </div>
        </ScrollScreen>
      )}

      {screen === "achievements" && (
        <ScrollScreen>
          <Header title="Achievements" />
          <div className="flex flex-col gap-2">
            {ACHIEVEMENTS.map((a) => {
              const done = unlockedAchievements.has(a.id);
              return (
                <div
                  key={a.id}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${done ? "bg-cyan-400/10 border border-cyan-400/30" : "bg-white/5"}`}
                >
                  <span className="text-xl">{done ? "🏅" : "🔒"}</span>
                  <div className="flex-1">
                    <div className="text-sm font-bold">{a.title}</div>
                    <div className="text-xs text-slate-400">{a.description}</div>
                  </div>
                  <span className="text-xs font-bold text-amber-300">+{a.reward}◆</span>
                </div>
              );
            })}
          </div>
        </ScrollScreen>
      )}

      {screen === "shop" && (
        <ScrollScreen>
          <Header title="Skins" />
          <p className="mb-3 text-xs text-slate-400">Cosmetic only — no gameplay advantage. Earn shards by playing.</p>
          <div className="grid grid-cols-2 gap-3">
            {SKINS.map((s) => {
              const owned = profile.unlockedSkins.includes(s.id);
              const active = profile.activeSkin === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => buySkin(s.id)}
                  className={`rounded-3xl border p-4 text-center ${active ? "border-cyan-300 bg-cyan-400/10" : "border-white/10 bg-white/5"}`}
                >
                  <span
                    className="mx-auto block h-10 w-10 rounded-full"
                    style={{ background: s.color, boxShadow: `0 0 18px ${s.trail}` }}
                  />
                  <div className="mt-2 text-sm font-bold">{s.name}</div>
                  <div className="text-xs text-slate-400">{active ? "Equipped" : owned ? "Tap to equip" : `${s.cost} ◆`}</div>
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-center text-xs text-slate-500">Balance: {profile.currency} ◆</p>
        </ScrollScreen>
      )}

      {screen === "profile" && (
        <ScrollScreen>
          <Header title="Profile" />
          <Panel>
            <label className="text-[10px] uppercase tracking-widest text-slate-400">Pilot name</label>
            <input
              value={profile.playerName}
              maxLength={16}
              onChange={(e) => update({ ...profile, playerName: e.target.value.slice(0, 16) })}
              onBlur={() => {
                if (!profile.playerName.trim()) update({ ...profile, playerName: "Pilot" });
              }}
              className="mt-2 w-full rounded-2xl bg-white/10 px-4 py-3 text-base font-semibold outline-none focus:ring-2 focus:ring-cyan-400"
            />
            <div className="mt-4 flex items-center justify-between text-xs text-slate-300">
              <span>Level {profile.level}</span>
              <span>
                {profile.xp}/{nextLevelXp} XP
              </span>
            </div>
            <div className="mt-2">
              <Bar value={profile.xp} max={nextLevelXp} />
            </div>
          </Panel>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Stat label="High score" value={profile.bestScore} />
            <Stat label="Best peak" value={profile.bestWave} />
            <Stat label="Games played" value={profile.gamesPlayed} />
            <Stat label="Blocks stacked" value={profile.totalRings} />
            <Stat label="Perfect drops" value={profile.totalShards} />
            <Stat label="Max combo" value={profile.maxCombo} />
            <Stat label="Achievements" value={`${profile.achievements.length}/${ACHIEVEMENTS.length}`} />
            <Stat label="Streak" value={`${profile.streak} d`} />
          </div>
        </ScrollScreen>
      )}

      {screen === "settings" && (
        <ScrollScreen>
          <Header title="Settings" />
          <div className="flex flex-col gap-2">
            <Toggle
              label="Music"
              on={profile.settings.music}
              onChange={(v) => {
                audio.setMusic(v);
                update({ ...profile, settings: { ...profile.settings, music: v } });
              }}
            />
            <Toggle
              label="Sound effects"
              on={profile.settings.sfx}
              onChange={(v) => {
                audio.setSfx(v);
                update({ ...profile, settings: { ...profile.settings, sfx: v } });
              }}
            />
            <Toggle
              label="Vibration"
              on={profile.settings.vibration}
              onChange={(v) => {
                engineRef.current?.setOptions({ vibration: v });
                update({ ...profile, settings: { ...profile.settings, vibration: v } });
              }}
            />
            <Toggle
              label="Battery saver graphics"
              on={profile.settings.lowQuality}
              onChange={(v) => {
                engineRef.current?.setOptions({ lowQuality: v });
                engineRef.current?.resize();
                update({ ...profile, settings: { ...profile.settings, lowQuality: v } });
              }}
            />
          </div>
          <div className="mt-5">
            <GameButton
              variant="danger"
              onClick={() => {
                if (window.confirm("Reset all progress? This cannot be undone.")) {
                  const fresh = defaultProfile();
                  update(fresh);
                  audio.setMusic(fresh.settings.music);
                  showToast("Progress reset");
                }
              }}
            >
              Reset progress
            </GameButton>
          </div>
          <p className="mt-5 text-xs leading-relaxed text-slate-400">
            Privacy: progress is stored only on this device. Nothing is uploaded unless you tap “Submit score”, which
            sends the pilot name and score you chose. No ads, no trackers, no personal data.
          </p>
        </ScrollScreen>
      )}

      {screen === "about" && (
        <ScrollScreen>
          <Header title="About" />
          <Panel>
            <h3 className="text-lg font-black tracking-widest text-cyan-300">STACK FOUNDRY</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              A one-tap arcade game. A metal layer slides above your tower — tap to drop it. Overhang gets trimmed off
              and tumbles away; land it perfectly and your tower grows full-size. Chain perfects for big combos as the
              layers get faster every level.
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-300">
              <li>Plays fully offline</li>
              <li>Optional global leaderboard</li>
              <li>Cosmetic-only shop, no pay-to-win</li>
              <li>All art and audio generated procedurally — original and license-safe</li>
            </ul>
            <p className="mt-3 text-xs text-slate-500">Version 1.0.0 (versionCode 1)</p>
          </Panel>
        </ScrollScreen>
      )}

      {toast && (
        <div className="pointer-events-none absolute bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-black/80 px-5 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-black/70">
      <div className="flex min-h-full w-full items-start justify-center p-4 landscape:py-2">
        <div className="w-full max-w-md py-2 landscape:max-w-2xl">
          {children}
        </div>
      </div>
    </div>
  );
}

function ScrollScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      {children}
    </div>
  );
}
