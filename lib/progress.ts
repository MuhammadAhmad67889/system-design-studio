/*
 * Pure helpers for progress and simulation math.
 * Kept free of React and storage so Vitest can test them directly.
 */

import type { Chapter, Lesson } from '@/lib/types';

/** Whole-number percent of completed lessons, 0–100. */
export function percentComplete(completedCount: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  const clamped = Math.min(Math.max(completedCount, 0), totalCount);
  return Math.round((clamped / totalCount) * 100);
}

/** First lesson the learner has not finished yet, in curriculum order. */
export function nextLesson(chapters: Chapter[], completedIds: Set<string>): Lesson | null {
  for (const chapter of chapters) {
    for (const lesson of chapter.lessons) {
      if (!completedIds.has(lesson.id)) return lesson;
    }
  }
  return null;
}

/** Lesson that follows `lessonId` in curriculum order, or null at the end. */
export function followingLesson(chapters: Chapter[], lessonId: string): Lesson | null {
  const flat = chapters.flatMap((c) => c.lessons);
  const index = flat.findIndex((l) => l.id === lessonId);
  if (index === -1 || index === flat.length - 1) return null;
  return flat[index + 1];
}

/** Lesson that precedes `lessonId` in curriculum order, or null at the start. */
export function previousLesson(chapters: Chapter[], lessonId: string): Lesson | null {
  const flat = chapters.flatMap((c) => c.lessons);
  const index = flat.findIndex((l) => l.id === lessonId);
  if (index <= 0) return null;
  return flat[index - 1];
}

/** Clamp a step index into the valid range for a step list. */
export function clampStep(step: number, stepCount: number): number {
  if (stepCount <= 0) return 0;
  return Math.min(Math.max(step, 0), stepCount - 1);
}

/** Next step index, staying on the last step instead of overflowing. */
export function nextStepIndex(current: number, stepCount: number): number {
  return clampStep(current + 1, stepCount);
}

/** Previous step index, staying on the first step instead of underflowing. */
export function prevStepIndex(current: number, stepCount: number): number {
  return clampStep(current - 1, stepCount);
}

/**
 * Little's Law: average number of items in a system (L) equals the
 * average arrival rate (lambda, items/sec) times the average time an
 * item spends in the system (W, seconds). L = λW.
 */export function littlesLaw(arrivalRatePerSec: number, avgTimeSec: number): number {
  if (arrivalRatePerSec < 0 || avgTimeSec < 0) return 0;
  return arrivalRatePerSec * avgTimeSec;
}

/**
 * Utilization of a single server: arrival rate × service time.
 * At or above 1 the queue grows without bound — that is the point
 * of the Latency & Throughput lesson.
 */
export function utilization(arrivalRatePerSec: number, serviceTimeSec: number): number {
  if (arrivalRatePerSec < 0 || serviceTimeSec < 0) return 0;
  return arrivalRatePerSec * serviceTimeSec;
}

/** Capacity-planning math for the calculator. All results are estimates. */
export interface CapacityInputs {
  dailyActiveUsers: number;
  requestsPerUserPerDay: number;
  peakMultiplier: number;
  avgPayloadKb: number;
  readWriteRatio: number; // reads per 1 write, e.g. 9 means 9 reads : 1 write
  storagePerUserMb: number;
  retentionDays: number;
  serverCapacityRps: number;
}

export interface CapacityOutputs {
  requestsPerDay: number;
  avgRps: number;
  peakRps: number;
  bandwidthMbps: number;
  storageGb: number;
  readRps: number;
  writeRps: number;
  serversNeeded: number;
  /**
   * Average requests in the system at peak, from Little's Law
   * (L = λW) with W as the service time: the requests being served
   * right now, assuming no queueing wait.
   */
  requestsInFlightAtPeak: number;
  /**
   * Average time a request spends in the system at peak, in
   * milliseconds — L divided by λ, which is the service time when
   * there is no queueing wait. Real latency is higher once a queue
   * forms, so this is a floor, not a prediction.
   */
  timeInSystemMs: number;
  /** Fraction of one server busy at peak, 0–1. */
  utilizationPerServer: number;
  /** Servers needed plus one spare (N+1 redundancy). */
  serversWithSpare: number;
  /** Spare capacity fraction with one spare server, 0–1. */
  headroomWithSpare: number;
}

export function calculateCapacity(input: CapacityInputs): CapacityOutputs {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const dau = safe(input.dailyActiveUsers);
  const rpu = safe(input.requestsPerUserPerDay);
  // A peak multiplier or server capacity of 0 is invalid input, not
  // a request for 1: the calculator page shows an error for those
  // fields instead of silently substituting 1 here.
  const peak = safe(input.peakMultiplier);
  const payloadKb = safe(input.avgPayloadKb);
  const ratio = safe(input.readWriteRatio);
  const storageMb = safe(input.storagePerUserMb);
  const retention = safe(input.retentionDays);
  const serverRps = safe(input.serverCapacityRps);

  const requestsPerDay = dau * rpu;
  const avgRps = requestsPerDay / 86400;
  const peakRps = avgRps * peak;
  // Mbps: bytes per second × 8 bits, averaged over the day at peak rate.
  const bandwidthMbps = (peakRps * payloadKb * 1024 * 8) / 1_000_000;
  const storageGb = (dau * storageMb * retention) / 1024;
  const readShare = ratio / (ratio + 1);
  const readRps = peakRps * readShare;
  const writeRps = peakRps * (1 - readShare);
  // With no usable server capacity there is no server count to give:
  // 0 marks the invalid input, and the page shows the error.
  const serversNeeded =
    serverRps > 0 ? Math.max(1, Math.ceil(peakRps / serverRps)) : 0;

  // One request takes 1 / serverCapacityRps seconds of service.
  const serviceTimeSec = serverRps > 0 ? 1 / serverRps : 0;
  const requestsInFlightAtPeak = littlesLaw(peakRps, serviceTimeSec);
  const timeInSystemMs =
    peakRps > 0 ? (requestsInFlightAtPeak / peakRps) * 1000 : 0;
  const utilizationPerServer =
    serversNeeded > 0
      ? utilization(peakRps / serversNeeded, serviceTimeSec)
      : 0;
  const serversWithSpare = serversNeeded > 0 ? serversNeeded + 1 : 0;
  const headroomWithSpare =
    serversWithSpare > 0
      ? 1 - utilization(peakRps / serversWithSpare, serviceTimeSec)
      : 0;

  return {
    requestsPerDay,
    avgRps,
    peakRps,
    bandwidthMbps,
    storageGb,
    readRps,
    writeRps,
    serversNeeded,
    requestsInFlightAtPeak,
    timeInSystemMs,
    utilizationPerServer,
    serversWithSpare,
    headroomWithSpare,
  };
}

/** Learning streak: consecutive local calendar days with activity. */
export interface StreakState {
  current: number;
  longest: number;
  /** Local calendar date (YYYY-MM-DD) of the last active day, or null. */
  lastActiveDate: string | null;
}

/**
 * Local calendar date key (YYYY-MM-DD) for `d`, built from local
 * year/month/day — never UTC, so the streak follows the learner's
 * own calendar, not the server's.
 */
export function todayKey(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parse a YYYY-MM-DD key into a local date, or null when it is not a real date. */
function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  // The Date constructor rolls impossible dates forward (Feb 30
  // becomes Mar 2), so check the parts round-trip before trusting it.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

/** True when `a` is the local calendar day before `b`. Both are YYYY-MM-DD keys. */
export function isYesterday(a: string | null, b: string): boolean {
  if (a === null) return false;
  const bDate = parseDateKey(b);
  if (bDate === null) return false;
  bDate.setDate(bDate.getDate() - 1);
  return todayKey(bDate) === a;
}

/**
 * Streak after activity on `today`, from the stored streak.
 * Same day: unchanged. Yesterday: current grows by one.
 * Any longer gap (or no previous day): the streak restarts at 1.
 * `longest` only ever grows, so it keeps the best run so far.
 */
export function streakAfter(
  lastActiveDate: string | null,
  current: number,
  longest: number,
  today: string,
): StreakState {
  if (lastActiveDate === today) {
    return { current, longest, lastActiveDate };
  }
  const safeCurrent = Math.max(0, Math.floor(current));
  const safeLongest = Math.max(0, Math.floor(longest));
  const next = isYesterday(lastActiveDate, today) ? safeCurrent + 1 : 1;
  return {
    current: next,
    longest: Math.max(safeLongest, next),
    lastActiveDate: today,
  };
}
