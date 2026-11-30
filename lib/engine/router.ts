/*
 * Request Router: which server in the pool a request batch goes to.
 *
 * The load balancer routes along graph edges, and the router
 * decides the last hop: which server in the pool takes the batch.
 * Three strategies, each with a different visible behaviour:
 * round-robin cycles through the servers in order, least-
 * connections sends each batch to the server with the fewest
 * requests still in flight, and hash pins a request key to one
 * server, so a skewed key set piles load onto a few servers.
 *
 * The router is pure and holds no clock or randomness: it keeps a
 * small state (next round-robin index, in-flight counts, served
 * totals) that the engine carries from tick to tick, and every
 * decision is a function of that state and the batch it is given.
 * A later step can route between pool nodes the same way; the
 * single-request decision is the seam it plugs into.
 */

/** The routing strategies the load balancer can use. */
export type RouterStrategy = "round-robin" | "least-connections" | "hash";

/** One routing strategy per label, for the strategy picker. */
export const ROUTER_STRATEGIES: RouterStrategy[] = [
  "round-robin",
  "least-connections",
  "hash",
];

/** Plain-language label for a routing strategy. */
export function routerStrategyLabel(strategy: RouterStrategy): string {
  switch (strategy) {
    case "round-robin":
      return "Round-robin";
    case "least-connections":
      return "Least connections";
    case "hash":
      return "Hash";
  }
}

/**
 * Router state, carried by the engine. `connections` is the
 * in-flight count per server (assigned but not yet served);
 * `perServerServedTotal` is the cumulative work each server has
 * done. `lastServerIndex` and `lastEdgeId` are what the UI shows
 * as the most recent routing decision.
 */
export interface RouterState {
  strategy: RouterStrategy;
  nextIndex: number;
  connections: number[];
  perServerServedTotal: number[];
  lastServerIndex: number;
  lastEdgeId: string | null;
  lastKey: string | null;
}

/** How many sub-batches one tick's arrivals are split into, so hash routing sees several keys per tick. */
export const ROUTER_BATCH_KEYS = 8;

/** Fresh router state for a pool of `serverCount` servers. */
export function createRouter(
  strategy: RouterStrategy,
  serverCount: number,
): RouterState {
  const count = Math.max(0, Math.floor(serverCount));
  return {
    strategy,
    nextIndex: 0,
    connections: Array.from({ length: count }, () => 0),
    perServerServedTotal: Array.from({ length: count }, () => 0),
    lastServerIndex: -1,
    lastEdgeId: null,
    lastKey: null,
  };
}

/**
 * Resize a router to a new server count (autoscaling adds or
 * removes servers): keep the counts of the servers that remain,
 * start new servers at zero. The round-robin index is kept inside
 * the new range.
 */
export function resizeRouter(state: RouterState, serverCount: number): RouterState {
  const count = Math.max(0, Math.floor(serverCount));
  const connections = Array.from(
    { length: count },
    (_, i) => state.connections[i] ?? 0,
  );
  const perServerServedTotal = Array.from(
    { length: count },
    (_, i) => state.perServerServedTotal[i] ?? 0,
  );
  return {
    ...state,
    nextIndex: count > 0 ? state.nextIndex % count : 0,
    connections,
    perServerServedTotal,
    lastServerIndex:
      state.lastServerIndex >= 0 && state.lastServerIndex < count
        ? state.lastServerIndex
        : -1,
  };
}

/**
 * FNV-1a hash of a request key, as an unsigned 32-bit number.
 * Small and deterministic, so the same key always lands on the
 * same server — that stability is the whole point of hash routing.
 */
export function hashKey(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Route one request to one server. Returns the server index and
 * the router state after the assignment (-1 and the state
 * unchanged when there is no server to route to). Round-robin
 * advances its index; least-connections picks the smallest
 * in-flight count, scanning from the round-robin index so ties
 * rotate instead of always landing on server 0; hash takes the
 * key's hash modulo the server count.
 */
export function routeSingle(
  state: RouterState,
  key: string,
  serverCount: number,
): { serverIndex: number; state: RouterState } {
  const sized = resizeRouter(state, serverCount);
  const count = sized.connections.length;
  if (count === 0) {
    return { serverIndex: -1, state: { ...sized, lastServerIndex: -1, lastKey: key } };
  }
  let serverIndex = 0;
  let nextIndex = sized.nextIndex;
  if (sized.strategy === "round-robin") {
    serverIndex = sized.nextIndex % count;
    nextIndex = (sized.nextIndex + 1) % count;
  } else if (sized.strategy === "least-connections") {
    // Scan from the round-robin index, so ties go to the server
    // whose turn it is rather than always to server 0 — with
    // tiny per-tick batches an always-lowest-index tie-break
    // would pile a steady share onto the first server.
    let least = sized.connections[sized.nextIndex % count] ?? 0;
    serverIndex = sized.nextIndex % count;
    for (let offset = 1; offset < count; offset += 1) {
      const index = (sized.nextIndex + offset) % count;
      const connections = sized.connections[index] ?? 0;
      if (connections < least) {
        least = connections;
        serverIndex = index;
      }
    }
    nextIndex = (serverIndex + 1) % count;
  } else {
    serverIndex = hashKey(key) % count;
  }
  const connections = [...sized.connections];
  connections[serverIndex] = (connections[serverIndex] ?? 0) + 1;
  return {
    serverIndex,
    state: {
      ...sized,
      nextIndex,
      connections,
      lastServerIndex: serverIndex,
      lastKey: key,
    },
  };
}

/**
 * Route a batch of `count` requests, split across `keys` (one key
 * per sub-batch, as equal as possible). Returns the new router
 * state and how many requests each server was assigned. A batch
 * with no keys routes as one unkeyed batch, so callers that have
 * no keys still get a real decision.
 */
export function routeBatch(
  state: RouterState,
  count: number,
  keys: string[],
  serverCount: number,
): { state: RouterState; perServerCounts: number[] } {
  const sized = resizeRouter(state, serverCount);
  const servers = sized.connections.length;
  const perServerCounts = Array.from({ length: servers }, () => 0);
  const total = Math.max(0, count);
  if (total <= 0 || servers === 0) {
    return { state: sized, perServerCounts };
  }
  const batches = keys.length > 0 ? keys : [""];
  const base = Math.floor(total / batches.length);
  const remainder = total % batches.length;
  let next = sized;
  for (let i = 0; i < batches.length; i += 1) {
    const batchCount = base + (i < remainder ? 1 : 0);
    if (batchCount <= 0) continue;
    // One decision per sub-batch would under-count the in-flight
    // load, so the whole sub-batch counts as assigned to its
    // server at once.
    const { serverIndex, state: after } = routeSingle(
      next,
      batches[i] ?? "",
      servers,
    );
    if (serverIndex < 0) continue;
    const assigned = after.connections[serverIndex] ?? 0;
    next = {
      ...after,
      connections: after.connections.map((value, index) =>
        index === serverIndex ? assigned + batchCount - 1 : value,
      ),
    };
    perServerCounts[serverIndex] =
      (perServerCounts[serverIndex] ?? 0) + batchCount;
  }
  return { state: next, perServerCounts };
}

/**
 * Drain completed work out of the in-flight counts: each server's
 * connections fall by what it served, never below zero. Returns
 * the router state after the drain.
 */
export function releaseConnections(
  state: RouterState,
  servedPerServer: number[],
): RouterState {
  return {
    ...state,
    connections: state.connections.map(
      (value, index) => Math.max(0, value - (servedPerServer[index] ?? 0)),
    ),
  };
}

/**
 * Record completed work: add what each server served to its
 * cumulative total. The totals are what the per-server load bars
 * are derived from.
 */
export function recordServed(
  state: RouterState,
  servedPerServer: number[],
): RouterState {
  return {
    ...state,
    perServerServedTotal: state.perServerServedTotal.map(
      (value, index) => value + (servedPerServer[index] ?? 0),
    ),
  };
}
