import { integer, pgTable, serial, text, timestamp, index } from "drizzle-orm/pg-core";

/** Anonymous global leaderboard. No accounts, no personal data. */
export const scores = pgTable(
  "scores",
  {
    id: serial("id").primaryKey(),
    playerName: text("player_name").notNull(),
    score: integer("score").notNull(),
    wave: integer("wave").notNull().default(1),
    shards: integer("shards").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("scores_score_idx").on(t.score)],
);

export type ScoreRow = typeof scores.$inferSelect;
