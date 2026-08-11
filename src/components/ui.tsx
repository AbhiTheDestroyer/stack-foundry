"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { audio } from "@/game/audio";

type Variant = "primary" | "ghost" | "danger" | "gold";

const styles: Record<Variant, string> = {
  primary:
    "bg-gradient-to-b from-cyan-400 to-cyan-600 text-slate-950 shadow-[0_6px_0_#0e7490] active:shadow-[0_2px_0_#0e7490]",
  gold: "bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_6px_0_#b45309] active:shadow-[0_2px_0_#b45309]",
  ghost:
    "bg-white/5 text-slate-100 border border-white/15 shadow-[0_4px_0_rgba(255,255,255,0.06)] active:shadow-none",
  danger: "bg-gradient-to-b from-rose-400 to-rose-600 text-white shadow-[0_6px_0_#9f1239] active:shadow-[0_2px_0_#9f1239]",
};

export function GameButton({
  children,
  variant = "primary",
  className = "",
  onClick,
  ...rest
}: { children: ReactNode; variant?: Variant } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      onClick={(e) => {
        audio.play("ui");
        onClick?.(e);
      }}
      className={`w-full min-h-[56px] rounded-2xl px-5 text-base font-bold uppercase tracking-wider transition-transform duration-100 active:translate-y-1 disabled:opacity-40 disabled:active:translate-y-0 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-3xl border border-white/10 bg-[#0d1233]/85 p-5 backdrop-blur-md shadow-2xl ${className}`}
    >
      {children}
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/5 px-3 py-2 text-center">
      <div className="text-[10px] uppercase tracking-widest text-slate-400">{label}</div>
      <div className="text-lg font-bold text-white">{value}</div>
    </div>
  );
}

export function Bar({ value, max, color = "bg-cyan-400" }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
      <div className={`h-full rounded-full ${color} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => {
        audio.play("ui");
        onChange(!on);
      }}
      className="flex w-full items-center justify-between rounded-2xl bg-white/5 px-4 py-3.5 text-left"
    >
      <span className="text-sm font-semibold text-slate-100">{label}</span>
      <span className={`relative h-7 w-12 rounded-full transition-colors ${on ? "bg-cyan-400" : "bg-white/15"}`}>
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-6" : "left-1"}`}
        />
      </span>
    </button>
  );
}
