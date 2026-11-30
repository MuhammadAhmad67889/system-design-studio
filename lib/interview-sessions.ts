/*
 * Interview Arena sessions (Phase 7).
 *
 * A session is a guest's attempt at one problem: which problem,
 * which saved Design Lab project holds the design, the trade-off
 * notes they wrote, and the rubric result when they asked for an
 * evaluation. Sessions live in localStorage, in the same pattern
 * as the progress store — nothing leaves this browser, and there
 * is no cloud copy until a backend exists.
 */

import type { RubricResult } from "@/lib/arena-rubric";

export const ARENA_SESSIONS_KEY = "sds-arena-sessions-v1";

export interface ArenaSession {
  id: string;
  problemId: string;
  /** Saved Design Lab project id holding the design, when one is chosen. */
  projectId: string | null;
  tradeoffNotes: string[];
  evaluation: RubricResult | null;
  updatedAt: string;
}

function isSession(value: unknown): value is ArenaSession {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.problemId === "string" &&
    (record.projectId === null || typeof record.projectId === "string") &&
    Array.isArray(record.tradeoffNotes) &&
    typeof record.updatedAt === "string"
  );
}

/** Parse stored sessions, dropping anything corrupt instead of crashing. */
export function parseArenaSessions(raw: string | null | undefined): ArenaSession[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isSession);
}

/** Serialize sessions for storage. */
export function serializeArenaSessions(sessions: ArenaSession[]): string {
  return JSON.stringify(sessions);
}

export function newArenaSession(problemId: string): ArenaSession {
  return {
    id: `arena-${Date.now()}`,
    problemId,
    projectId: null,
    tradeoffNotes: [],
    evaluation: null,
    updatedAt: new Date().toISOString(),
  };
}

/** Upsert one session into the list, newest first. */
export function upsertArenaSession(sessions: ArenaSession[], session: ArenaSession): ArenaSession[] {
  const rest = sessions.filter((entry) => entry.id !== session.id);
  return [session, ...rest];
}
