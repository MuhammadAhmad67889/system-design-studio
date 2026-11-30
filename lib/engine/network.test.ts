import { describe, expect, it } from 'vitest';
import {
  activePartitions,
  createPartition,
  healPartition,
  isEdgePartitioned,
  isPartitionActive,
  isPathPartitioned,
  pathEdges,
  pathLatencyMs,
  pathLossRate,
} from '@/lib/engine/network';
import { defaultPlaygroundTopology } from '@/lib/engine/topology';

describe('pathEdges', () => {
  it('finds the shortest path from users to the servers', () => {
    const topology = defaultPlaygroundTopology();
    const path = pathEdges(topology, 'users', 'servers');
    expect(path.map((edge) => edge.id)).toEqual([
      'e-users-lb',
      'e-lb-queue',
      'e-queue-servers',
    ]);
  });

  it('returns no path when the nodes are not connected', () => {
    const topology = defaultPlaygroundTopology();
    expect(pathEdges(topology, 'db', 'users')).toEqual([]);
  });
});

describe('pathLatencyMs', () => {
  it('sums the latency of the links on the path', () => {
    const topology = defaultPlaygroundTopology();
    expect(pathLatencyMs(topology, 'users', 'servers')).toBe(0);
    const slow = defaultPlaygroundTopology();
    const edge = slow.edges.find((item) => item.id === 'e-queue-servers');
    if (edge) edge.latencyMs = 100;
    expect(pathLatencyMs(slow, 'users', 'servers')).toBe(100);
  });
});

describe('pathLossRate', () => {
  it('is zero when no link loses anything', () => {
    expect(pathLossRate(defaultPlaygroundTopology(), 'users', 'servers')).toBe(0);
  });

  it('combines link losses multiplicatively', () => {
    const topology = defaultPlaygroundTopology();
    for (const id of ['e-users-lb', 'e-lb-queue']) {
      const edge = topology.edges.find((item) => item.id === id);
      if (edge) edge.lossRate = 0.1;
    }
    // Each link keeps 90%, so the path keeps 81% and loses 19%.
    expect(pathLossRate(topology, 'users', 'servers')).toBeCloseTo(0.19);
  });
});

describe('partitions', () => {
  it('is active from its start until it is healed', () => {
    const partition = createPartition('e-queue-servers', 5);
    expect(isPartitionActive(partition, 4.9)).toBe(false);
    expect(isPartitionActive(partition, 5)).toBe(true);
    expect(isPartitionActive(partition, 100)).toBe(true);
    const healed = healPartition(partition, 10);
    expect(isPartitionActive(healed, 9.9)).toBe(true);
    expect(isPartitionActive(healed, 10)).toBe(false);
  });

  it('reports which edges are partitioned at a time', () => {
    const partitions = [createPartition('e-queue-servers', 5)];
    expect(isEdgePartitioned(partitions, 'e-queue-servers', 6)).toBe(true);
    expect(isEdgePartitioned(partitions, 'e-users-lb', 6)).toBe(false);
    expect(isEdgePartitioned(partitions, 'e-queue-servers', 4)).toBe(false);
  });

  it('lists only the partitions open at a time', () => {
    const partitions = [
      createPartition('e-users-lb', 0),
      healPartition(createPartition('e-lb-queue', 0), 5),
    ];
    expect(activePartitions(partitions, 6).map((item) => item.edgeId)).toEqual([
      'e-users-lb',
    ]);
  });

  it('blocks a path when any link on it is partitioned', () => {
    const topology = defaultPlaygroundTopology();
    const partitions = [createPartition('e-lb-queue', 5)];
    expect(isPathPartitioned(topology, partitions, 'users', 'servers', 6)).toBe(true);
    expect(isPathPartitioned(topology, partitions, 'users', 'servers', 4)).toBe(false);
    expect(isPathPartitioned(topology, partitions, 'servers', 'db', 6)).toBe(false);
  });
});
