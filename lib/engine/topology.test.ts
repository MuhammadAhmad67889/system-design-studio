import { describe, expect, it } from 'vitest';
import {
  defaultPlaygroundTopology,
  diagramKindFor,
  isValidTopology,
  validateTopology,
  type Topology,
} from '@/lib/engine/topology';

describe('validateTopology', () => {
  it('accepts the default playground topology', () => {
    const topology = defaultPlaygroundTopology();
    expect(validateTopology(topology)).toEqual([]);
    expect(isValidTopology(topology)).toBe(true);
    expect(topology.nodes).toHaveLength(6);
    expect(topology.edges).toHaveLength(5);
  });

  it('rejects an empty topology', () => {
    expect(validateTopology({ nodes: [], edges: [] })).toEqual([
      'Topology has no nodes.',
    ]);
  });

  it('rejects duplicate node ids in plain words', () => {
    const topology = defaultPlaygroundTopology();
    topology.nodes.push({ ...topology.nodes[0]! });
    const problems = validateTopology(topology);
    expect(problems).toContain('Duplicate node id: users.');
  });

  it('rejects duplicate edge ids in plain words', () => {
    const topology = defaultPlaygroundTopology();
    topology.edges.push({ ...topology.edges[0]! });
    const problems = validateTopology(topology);
    expect(problems).toContain('Duplicate edge id: e-users-lb.');
  });

  it('rejects edges that reference unknown nodes', () => {
    const topology = defaultPlaygroundTopology();
    topology.edges.push({
      id: 'e-bad',
      from: 'users',
      to: 'nowhere',
      label: 'bad',
      latencyMs: 0,
      lossRate: 0,
    });
    const problems = validateTopology(topology);
    expect(problems).toContain('Edge e-bad ends at unknown node nowhere.');
  });

  it('rejects self-loops', () => {
    const topology: Topology = {
      nodes: [
        {
          id: 'a',
          type: 'client',
          label: 'A',
          x: 0,
          y: 0,
          capacityRps: 0,
          latencyMs: 0,
          failure: { canFail: false },
          config: {},
        },
      ],
      edges: [
        { id: 'e-loop', from: 'a', to: 'a', label: 'loop', latencyMs: 0, lossRate: 0 },
      ],
    };
    expect(validateTopology(topology)).toContain(
      'Edge e-loop is a self-loop on node a.',
    );
  });

  it('rejects impossible numbers', () => {
    const topology = defaultPlaygroundTopology();
    topology.nodes[0]!.capacityRps = -5;
    topology.edges[0]!.lossRate = 1.5;
    const problems = validateTopology(topology);
    expect(problems).toContain('Node users has an invalid capacity.');
    expect(problems).toContain('Edge e-users-lb has a loss rate outside 0..1.');
  });
});

describe('diagramKindFor', () => {
  it('maps every engine node type to a diagram kind', () => {
    expect(diagramKindFor('client')).toBe('client');
    expect(diagramKindFor('load-balancer')).toBe('lb');
    expect(diagramKindFor('queue')).toBe('queue');
    expect(diagramKindFor('server-pool')).toBe('server');
    expect(diagramKindFor('cache')).toBe('cache');
    expect(diagramKindFor('database')).toBe('db');
  });
});

describe('defaultPlaygroundTopology', () => {
  it('keeps the six-node chain the diagram used to hard-code', () => {
    const topology = defaultPlaygroundTopology();
    expect(topology.nodes.map((node) => node.id)).toEqual([
      'users',
      'lb',
      'queue',
      'servers',
      'db',
      'cache',
    ]);
    expect(topology.edges.map((edge) => `${edge.from}->${edge.to}`)).toEqual([
      'users->lb',
      'lb->queue',
      'queue->servers',
      'servers->db',
      'servers->cache',
    ]);
  });

  it('gives every node a position and the database a failure config', () => {
    const topology = defaultPlaygroundTopology();
    for (const node of topology.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    const db = topology.nodes.find((node) => node.id === 'db');
    expect(db?.failure.canFail).toBe(true);
    const users = topology.nodes.find((node) => node.id === 'users');
    expect(users?.failure.canFail).toBe(false);
  });
});
