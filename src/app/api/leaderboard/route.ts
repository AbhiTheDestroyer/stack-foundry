import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { scores } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await db.select().from(scores).orderBy(desc(scores.score)).limit(25);
    return NextResponse.json({ ok: true, entries: rows });
  } catch {
    return NextResponse.json({ ok: false, entries: [], error: "Leaderboard unavailable" }, { status: 200 });
  }
}

function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ").slice(0, 16);
  if (name.length < 2) return null;
  if (!/^[\p{L}\p{N} _.-]+$/u.test(name)) return null;
  return name;
}

function sanitizeInt(raw: unknown, max: number): number | null {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.floor(n);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const playerName = sanitizeName(data.playerName);
  const score = sanitizeInt(data.score, 10_000_000);
  const wave = sanitizeInt(data.wave, 1000);
  const shards = sanitizeInt(data.shards, 1_000_000);

  if (!playerName || score === null || wave === null || shards === null) {
    return NextResponse.json({ ok: false, error: "Invalid submission" }, { status: 400 });
  }

  try {
    const [row] = await db.insert(scores).values({ playerName, score, wave, shards }).returning();
    return NextResponse.json({ ok: true, entry: row });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not save score right now" }, { status: 200 });
  }
}
