/*
 * Extra calculators (Phase 6): six small tools beside the capacity
 * calculator, each in the same input/output + formula-string +
 * shareable-URL pattern. Every function is pure, so Vitest tests
 * the math directly and the page only renders fields and results.
 * All results are estimates from the stated inputs, not sizing
 * recommendations.
 */

/** One input field on a tool. */
export interface ExtraToolField {
  key: string;
  label: string;
  hint: string;
  defaultValue: string;
  /** True when the field needs a value above 0, not just 0 or above. */
  mustBePositive?: boolean;
}

/** One computed output, with the formula that produced it. */
export interface ExtraToolOutput {
  label: string;
  value: number;
  unit: string;
  formula: string;
  decimals: number;
}

/** A whole tool: its fields, its math, and its page copy. */
export interface ExtraTool {
  id: string;
  title: string;
  intro: string;
  fields: ExtraToolField[];
  compute: (values: Record<string, number>) => ExtraToolOutput[];
}

/** Only non-negative finite numbers count; anything else is 0. */
export function safeNumber(raw: number): number {
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function out(
  label: string,
  value: number,
  unit: string,
  formula: string,
  decimals = 2,
): ExtraToolOutput {
  return { label, value, unit, formula, decimals };
}

/**
 * Concurrent users: how many people are online at once, from daily
 * users, average session length, and a peak multiplier. Average
 * concurrent = DAU x session minutes / 1440 minutes a day.
 */
export const concurrentUsersTool: ExtraTool = {
  id: 'concurrent-users',
  title: 'Concurrent Users',
  intro:
    'How many people are online at the same time, from daily users and how long a session lasts. Little\u2019s Law in disguise: people in the system equals arrivals times time spent.',
  fields: [
    { key: 'dailyActiveUsers', label: 'Daily active users', hint: 'People using the system each day', defaultValue: '100000' },
    { key: 'avgSessionMin', label: 'Average session (minutes)', hint: 'How long one visit lasts', defaultValue: '15', mustBePositive: true },
    { key: 'peakMultiplier', label: 'Peak multiplier', hint: 'How much busier the busiest hour is than the average', defaultValue: '3', mustBePositive: true },
  ],
  compute: (v) => {
    const dau = safeNumber(v.dailyActiveUsers);
    const sessionMin = safeNumber(v.avgSessionMin);
    const peak = safeNumber(v.peakMultiplier);
    const avgConcurrent = (dau * sessionMin) / 1440;
    const peakConcurrent = avgConcurrent * peak;
    const sessionsPerSec = dau / 86400;
    return [
      out('Average concurrent users', avgConcurrent, 'users', 'DAU x session minutes / 1440 minutes a day', 0),
      out('Peak concurrent users', peakConcurrent, 'users', 'average concurrent x peak multiplier', 0),
      out('New sessions per second', sessionsPerSec, 'sessions/sec', 'DAU / 86,400 seconds a day'),
    ];
  },
};

/**
 * Database capacity: how much storage a growing table needs, with
 * index overhead and replication copies counted honestly.
 */
export const databaseCapacityTool: ExtraTool = {
  id: 'database-capacity',
  title: 'Database Capacity',
  intro:
    'How much storage a growing table needs: raw rows, the indexes on top, and every replica copy. Change the retention and watch the total move.',
  fields: [
    { key: 'rowsPerDay', label: 'New rows per day', hint: 'Rows added each day', defaultValue: '1000000' },
    { key: 'avgRowKb', label: 'Average row size (KB)', hint: 'One row, in kilobytes', defaultValue: '1', mustBePositive: true },
    { key: 'retentionDays', label: 'Retention (days)', hint: 'How long rows are kept', defaultValue: '365' },
    { key: 'indexOverheadPct', label: 'Index overhead (%)', hint: 'Extra storage the indexes add, as a percent of the raw data', defaultValue: '50' },
    { key: 'replicationFactor', label: 'Replication factor', hint: 'Copies of the data kept, including the original', defaultValue: '3', mustBePositive: true },
  ],
  compute: (v) => {
    const rows = safeNumber(v.rowsPerDay);
    const rowKb = safeNumber(v.avgRowKb);
    const days = safeNumber(v.retentionDays);
    const overhead = safeNumber(v.indexOverheadPct) / 100;
    const replicas = safeNumber(v.replicationFactor);
    const rawGb = (rows * rowKb * days) / (1024 * 1024);
    const withIndexesGb = rawGb * (1 + overhead);
    const totalGb = withIndexesGb * replicas;
    const dailyGrowthGb = (rows * rowKb) / (1024 * 1024);
    return [
      out('Raw data', rawGb, 'GB', 'rows per day x row KB x days / 1024 / 1024'),
      out('With indexes', withIndexesGb, 'GB', 'raw data x (1 + index overhead)'),
      out('Total with replication', totalGb, 'GB', 'with indexes x replication factor'),
      out('Daily growth', dailyGrowthGb, 'GB/day', 'rows per day x row KB / 1024 / 1024'),
    ];
  },
};

/**
 * Cache sizing: how much memory a cache needs to hold the hot set,
 * with overhead for the cache\u2019s own bookkeeping.
 */
export const cacheSizingTool: ExtraTool = {
  id: 'cache-sizing',
  title: 'Cache Sizing',
  intro:
    'How much memory a cache needs to hold the hot set: the data that is actually read often, not the whole dataset. The miss traffic shows what the database still sees.',
  fields: [
    { key: 'datasetGb', label: 'Total dataset (GB)', hint: 'Everything that could be cached', defaultValue: '100' },
    { key: 'hotSetPct', label: 'Hot set (%)', hint: 'Share of the dataset that gets most reads', defaultValue: '10', mustBePositive: true },
    { key: 'overheadPct', label: 'Cache overhead (%)', hint: 'Extra memory for keys, expiry, and bookkeeping', defaultValue: '25' },
    { key: 'readRps', label: 'Read requests per second', hint: 'Reads arriving each second', defaultValue: '1000' },
    { key: 'hitRatePct', label: 'Target hit rate (%)', hint: 'Share of reads the cache should answer', defaultValue: '90' },
  ],
  compute: (v) => {
    const dataset = safeNumber(v.datasetGb);
    const hotPct = safeNumber(v.hotSetPct) / 100;
    const overhead = safeNumber(v.overheadPct) / 100;
    const reads = safeNumber(v.readRps);
    const hitRate = safeNumber(v.hitRatePct) / 100;
    const hotSetGb = dataset * hotPct;
    const cacheGb = hotSetGb * (1 + overhead);
    const missRps = reads * (1 - hitRate);
    const hitRps = reads * hitRate;
    return [
      out('Hot set size', hotSetGb, 'GB', 'dataset x hot set percent'),
      out('Cache memory needed', cacheGb, 'GB', 'hot set x (1 + overhead)'),
      out('Reads served from cache', hitRps, 'req/sec', 'read RPS x hit rate'),
      out('Reads reaching the database', missRps, 'req/sec', 'read RPS x (1 - hit rate)'),
    ];
  },
};

/**
 * Availability and downtime: what an availability target allows in
 * downtime per year, month, week, and day. Downtime = (1 - A) x period.
 */
export const availabilityTool: ExtraTool = {
  id: 'availability-downtime',
  title: 'Availability and Downtime',
  intro:
    'What an availability target really allows: 99.9 percent still means hours of downtime a year. The budget is (1 - availability) times the period.',
  fields: [
    { key: 'availabilityPct', label: 'Availability target (%)', hint: 'For example 99.9 for three nines', defaultValue: '99.9', mustBePositive: true },
  ],
  compute: (v) => {
    const availability = safeNumber(v.availabilityPct) / 100;
    const downtimeFraction = Math.max(0, 1 - availability);
    const minutes = (seconds: number) => (downtimeFraction * seconds) / 60;
    return [
      out('Downtime per year', minutes(365 * 86400), 'minutes', '(1 - availability) x minutes in a year'),
      out('Downtime per month', minutes((365 / 12) * 86400), 'minutes', '(1 - availability) x minutes in a month'),
      out('Downtime per week', minutes(7 * 86400), 'minutes', '(1 - availability) x minutes in a week'),
      out('Downtime per day', minutes(86400), 'minutes', '(1 - availability) x minutes in a day'),
    ];
  },
};

/**
 * Replication requirements: how many read replicas a read load
 * needs, and whether one primary can take the write load.
 */
export const replicationTool: ExtraTool = {
  id: 'replication-requirements',
  title: 'Replication Requirements',
  intro:
    'How many read replicas a read load needs, and whether one primary can take the writes. One primary takes all writes; replicas share the reads.',
  fields: [
    { key: 'readRps', label: 'Read RPS at peak', hint: 'Reads per second at the busiest time', defaultValue: '5000' },
    { key: 'writeRps', label: 'Write RPS at peak', hint: 'Writes per second at the busiest time', defaultValue: '500' },
    { key: 'replicaCapacityRps', label: 'One replica\u2019s capacity (RPS)', hint: 'Reads per second one replica can serve', defaultValue: '1000', mustBePositive: true },
    { key: 'primaryCapacityRps', label: 'Primary write capacity (RPS)', hint: 'Writes per second the primary can take', defaultValue: '1000', mustBePositive: true },
  ],
  compute: (v) => {
    const reads = safeNumber(v.readRps);
    const writes = safeNumber(v.writeRps);
    const replicaCap = safeNumber(v.replicaCapacityRps);
    const primaryCap = safeNumber(v.primaryCapacityRps);
    const replicasNeeded = replicaCap > 0 ? Math.ceil(reads / replicaCap) : 0;
    const totalNodes = replicasNeeded > 0 ? replicasNeeded + 1 : 0;
    const primaryUtilization = primaryCap > 0 ? writes / primaryCap : 0;
    return [
      out('Read replicas needed', replicasNeeded, 'replicas', 'read RPS / one replica capacity, rounded up', 0),
      out('Total database nodes', totalNodes, 'nodes', 'replicas + 1 primary', 0),
      out('Primary write utilization', primaryUtilization * 100, '%', 'write RPS / primary write capacity x 100'),
      out('Writes the primary can still take', Math.max(0, primaryCap - writes), 'req/sec', 'primary capacity - write RPS', 0),
    ];
  },
};

/**
 * Latency budget: how a total latency budget splits across the hops
 * of a request, and what is left once the known costs are counted.
 */
export const latencyBudgetTool: ExtraTool = {
  id: 'latency-budget',
  title: 'Latency Budget',
  intro:
    'How a total latency budget splits across the hops of a request. Count the known costs first: what is left is the budget for everything else.',
  fields: [
    { key: 'totalBudgetMs', label: 'Total latency budget (ms)', hint: 'How long one request may take, end to end', defaultValue: '200', mustBePositive: true },
    { key: 'hops', label: 'Number of hops', hint: 'Services the request passes through', defaultValue: '4', mustBePositive: true },
    { key: 'networkMs', label: 'Network time (ms)', hint: 'Time on the wire in total', defaultValue: '40' },
    { key: 'dbMs', label: 'Database time (ms)', hint: 'Time the database takes in total', defaultValue: '30' },
  ],
  compute: (v) => {
    const total = safeNumber(v.totalBudgetMs);
    const hops = safeNumber(v.hops);
    const network = safeNumber(v.networkMs);
    const db = safeNumber(v.dbMs);
    const remaining = total - network - db;
    const perHop = hops > 0 ? remaining / hops : 0;
    const usedPct = total > 0 ? ((network + db) / total) * 100 : 0;
    return [
      out('Budget left for services', remaining, 'ms', 'total budget - network - database'),
      out('Budget per hop', perHop, 'ms', 'remaining budget / number of hops'),
      out('Budget used by network and DB', usedPct, '%', '(network + database) / total budget x 100'),
      out('Network plus database', network + db, 'ms', 'network time + database time', 0),
    ];
  },
};

/** All six tools, in the order they appear as tabs. */
export const extraTools: ExtraTool[] = [
  concurrentUsersTool,
  databaseCapacityTool,
  cacheSizingTool,
  availabilityTool,
  replicationTool,
  latencyBudgetTool,
];

export function getExtraTool(id: string): ExtraTool | undefined {
  return extraTools.find((tool) => tool.id === id);
}
