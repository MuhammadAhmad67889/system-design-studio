/*
 * Cache behaviour: a real entry-level cache the engine runs
 * requests through.
 *
 * Each entry is one cached key with its insert time, last use,
 * and use count, so eviction, TTL expiry, and invalidation are
 * all operations on real entries — not a hit-rate number set by
 * hand. A lookup that hits returns the entry and never touches
 * the database; a lookup that misses inserts the key (evicting
 * one entry first when the cache is full) and the request goes
 * to the database instead. The cache state is plain data, so
 * the engine carries it from tick to tick and two runs with the
 * same seed replay it exactly.
 *
 * Eviction policies:
 * - LRU drops the entry used least recently.
 * - LFU drops the entry used least often (ties break to the
 *   least recently used).
 * - FIFO drops the entry inserted longest ago.
 */

export type EvictionPolicy = "lru" | "lfu" | "fifo";

/** The eviction policies the cache panel offers. */
export const EVICTION_POLICIES: EvictionPolicy[] = ["lru", "lfu", "fifo"];

/** Plain-language label for an eviction policy. */
export function evictionPolicyLabel(policy: EvictionPolicy): string {
  switch (policy) {
    case "lru":
      return "LRU (least recently used)";
    case "lfu":
      return "LFU (least frequently used)";
    case "fifo":
      return "FIFO (oldest first)";
  }
}

/** One cached key. Sequence numbers order uses and inserts. */
export interface CacheEntry {
  key: string;
  insertedAtSec: number;
  insertedSeq: number;
  lastUsedSeq: number;
  useCount: number;
}

/** The cache's live state, carried by the engine. */
export interface CacheState {
  entries: CacheEntry[];
  /** Next sequence number, for ordering uses and inserts. */
  seq: number;
  hits: number;
  misses: number;
  evictions: number;
  invalidations: number;
  /** True while the cache is failed: every lookup misses. */
  failed: boolean;
  /** True once the failure has been announced as an event. */
  failedAnnounced: boolean;
}

/** What the topology node config says about the cache. */
export interface CacheConfig {
  /** Most entries the cache holds. */
  capacity: number;
  /** Seconds an entry lives after it was last used; 0 means it expires at once. */
  ttlSec: number;
  evictionPolicy: EvictionPolicy;
  /** Keys filled before traffic arrives (warm-up). */
  warmKeys: string[];
  /** When true the cache is down and every lookup misses. */
  failed: boolean;
}

/** The cache's defaults, used when the node config says nothing. */
export const DEFAULT_CACHE_CONFIG: CacheConfig = {
  capacity: 50,
  ttlSec: 60,
  evictionPolicy: "lru",
  warmKeys: ["hot-0", "hot-1", "hot-2"],
  failed: false,
};

/** Bounds the config values are clamped to. */
export const CACHE_CAPACITY_MIN = 1;
export const CACHE_CAPACITY_MAX = 10000;
export const CACHE_TTL_MIN_SEC = 0;
export const CACHE_TTL_MAX_SEC = 3600;

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/**
 * Read a cache config out of a topology node's free-form config
 * record, filling in defaults and clamping impossible values.
 * Unknown keys are ignored, so a node config may carry only the
 * fields the learner changed.
 */
export function cacheConfigFromNode(
  config: Record<string, unknown>,
): CacheConfig {
  const policy =
    config.evictionPolicy === "lru" ||
    config.evictionPolicy === "lfu" ||
    config.evictionPolicy === "fifo"
      ? config.evictionPolicy
      : DEFAULT_CACHE_CONFIG.evictionPolicy;
  const warmKeys = Array.isArray(config.warmKeys)
    ? config.warmKeys.filter((key): key is string => typeof key === "string")
    : DEFAULT_CACHE_CONFIG.warmKeys;
  return {
    capacity: clampInt(
      finiteNumber(config.capacity, DEFAULT_CACHE_CONFIG.capacity),
      CACHE_CAPACITY_MIN,
      CACHE_CAPACITY_MAX,
    ),
    ttlSec: Math.min(
      CACHE_TTL_MAX_SEC,
      Math.max(CACHE_TTL_MIN_SEC, finiteNumber(config.ttlSec, DEFAULT_CACHE_CONFIG.ttlSec)),
    ),
    evictionPolicy: policy,
    warmKeys,
    failed: config.failed === true,
  };
}

/** Plain-language problems with a cache config, empty when it is usable. */
export function cacheConfigProblems(config: Record<string, unknown>): string[] {
  const problems: string[] = [];
  if (config.capacity !== undefined) {
    const value = config.capacity;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < CACHE_CAPACITY_MIN ||
      value > CACHE_CAPACITY_MAX
    ) {
      problems.push(`Cache capacity must be between ${CACHE_CAPACITY_MIN} and ${CACHE_CAPACITY_MAX}.`);
    }
  }
  if (config.ttlSec !== undefined) {
    const value = config.ttlSec;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < CACHE_TTL_MIN_SEC ||
      value > CACHE_TTL_MAX_SEC
    ) {
      problems.push(`Cache TTL must be between ${CACHE_TTL_MIN_SEC} and ${CACHE_TTL_MAX_SEC} seconds.`);
    }
  }
  if (
    config.evictionPolicy !== undefined &&
    config.evictionPolicy !== "lru" &&
    config.evictionPolicy !== "lfu" &&
    config.evictionPolicy !== "fifo"
  ) {
    problems.push("Cache eviction policy must be lru, lfu, or fifo.");
  }
  if (config.failed !== undefined && typeof config.failed !== "boolean") {
    problems.push("Cache failed flag must be a boolean.");
  }
  return problems;
}

/** An empty cache, optionally warmed with the config's warm keys at `timeSec`. */
export function createCacheState(
  config: CacheConfig,
  timeSec: number,
  warm = true,
): CacheState {
  const state: CacheState = {
    entries: [],
    seq: 0,
    hits: 0,
    misses: 0,
    evictions: 0,
    invalidations: 0,
    failed: config.failed,
    failedAnnounced: false,
  };
  if (!warm) return state;
  return cacheWarmUp(state, config.warmKeys, timeSec, config);
}

/** True when the entry's TTL has run out at `timeSec`. */
export function isExpired(entry: CacheEntry, timeSec: number, ttlSec: number): boolean {
  return timeSec - entry.insertedAtSec > ttlSec;
}

/** The entry the policy would evict next, or null when the cache is empty. */
export function evictionCandidate(
  entries: CacheEntry[],
  policy: EvictionPolicy,
): CacheEntry | null {
  if (entries.length === 0) return null;
  let candidate = entries[0]!;
  for (const entry of entries) {
    if (policy === "lru") {
      if (entry.lastUsedSeq < candidate.lastUsedSeq) candidate = entry;
    } else if (policy === "lfu") {
      if (
        entry.useCount < candidate.useCount ||
        (entry.useCount === candidate.useCount &&
          entry.lastUsedSeq < candidate.lastUsedSeq)
      ) {
        candidate = entry;
      }
    } else {
      if (entry.insertedSeq < candidate.insertedSeq) candidate = entry;
    }
  }
  return candidate;
}

export interface CacheLookup {
  state: CacheState;
  hit: boolean;
  /** Entries evicted to make room for this lookup's insert, if any. */
  evicted: number;
}

/**
 * Look a key up. A hit refreshes the entry's use and its TTL —
 * the TTL runs from the last use, so entries in constant use
 * stay warm and idle entries expire — and never touches the
 * database. A miss inserts the key (evicting one entry first
 * when the cache is full) and the caller sends the request to
 * the database. An expired entry counts as a miss. While the
 * cache is failed every lookup misses and nothing is inserted,
 * so all reads fall through to the database.
 */
export function cacheLookup(
  state: CacheState,
  key: string,
  timeSec: number,
  config: CacheConfig,
): CacheLookup {
  const failed = config.failed;
  const base: CacheState = { ...state, failed };
  if (failed) {
    return {
      state: { ...base, misses: state.misses + 1 },
      hit: false,
      evicted: 0,
    };
  }
  const existing = base.entries.find((entry) => entry.key === key);
  if (existing && !isExpired(existing, timeSec, config.ttlSec)) {
    const seq = state.seq + 1;
    return {
      state: {
        ...base,
        seq,
        hits: state.hits + 1,
        entries: base.entries.map((entry) =>
          entry.key === key
            ? {
                ...entry,
                insertedAtSec: timeSec,
                lastUsedSeq: seq,
                useCount: entry.useCount + 1,
              }
            : entry,
        ),
      },
      hit: true,
      evicted: 0,
    };
  }
  // A miss drops an expired entry for the same key without
  // counting it as an eviction — it was already dead.
  let entries = base.entries.filter(
    (entry) => entry.key !== key,
  );
  let evicted = 0;
  if (entries.length >= config.capacity) {
    const victim = evictionCandidate(entries, config.evictionPolicy);
    if (victim) {
      entries = entries.filter((entry) => entry.key !== victim.key);
      evicted = 1;
    }
  }
  const seq = state.seq + 1;
  const entry: CacheEntry = {
    key,
    insertedAtSec: timeSec,
    insertedSeq: seq,
    lastUsedSeq: seq,
    useCount: 1,
  };
  return {
    state: {
      ...base,
      seq,
      misses: state.misses + 1,
      evictions: state.evictions + evicted,
      entries: [...entries, entry],
    },
    hit: false,
    evicted,
  };
}

/**
 * Drop entries back to the capacity, evicting by the policy.
 * The engine runs this after a config change shrinks the cache,
 * so the stored entries always fit the live capacity.
 */
export function cacheTrim(state: CacheState, config: CacheConfig): CacheState {
  if (state.entries.length <= config.capacity) return state;
  let entries = [...state.entries];
  let evicted = 0;
  while (entries.length > config.capacity) {
    const victim = evictionCandidate(entries, config.evictionPolicy);
    if (!victim) break;
    entries = entries.filter((entry) => entry.key !== victim.key);
    evicted += 1;
  }
  return { ...state, entries, evictions: state.evictions + evicted };
}

/**
 * Fill entries before traffic arrives. Warm keys are inserted in
 * order, evicting by the policy when the cache is full, and an
 * already-present warm key is left alone.
 */
export function cacheWarmUp(
  state: CacheState,
  keys: string[],
  timeSec: number,
  config: CacheConfig,
): CacheState {
  let next = state;
  for (const key of keys) {
    if (next.entries.some((entry) => entry.key === key)) continue;
    // A warm-up insert is a miss that fills the cache, so it goes
    // through the same lookup path as a real request.
    next = cacheLookup(next, key, timeSec, config).state;
  }
  // Warm-up fills entries; it is not traffic, so it does not
  // count as misses.
  return { ...next, misses: state.misses };
}

/**
 * Drop every entry whose key starts with `prefix` ("all" drops
 * the whole cache). Returns the new state and how many entries
 * went, so the caller can say so plainly.
 */
export function cacheInvalidate(
  state: CacheState,
  prefix: string,
): { state: CacheState; removed: number } {
  const removed =
    prefix === "all"
      ? state.entries.length
      : state.entries.filter((entry) => entry.key.startsWith(prefix)).length;
  const entries =
    prefix === "all"
      ? []
      : state.entries.filter((entry) => !entry.key.startsWith(prefix));
  return {
    state: {
      ...state,
      entries,
      invalidations: state.invalidations + removed,
    },
    removed,
  };
}

/** Measured hit rate over the cache's whole run: hits over all lookups. */
export function cacheHitRate(state: CacheState): number {
  const total = state.hits + state.misses;
  if (total <= 0) return 0;
  return state.hits / total;
}
