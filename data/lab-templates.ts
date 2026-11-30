/*
 * Architecture templates: 12 editable designs that load onto the
 * Design Lab canvas as real projects — nodes, edges and configs —
 * never as pictures. Loading one replaces the canvas; the user can
 * then edit, connect, validate and save it like any design they
 * drew themselves.
 *
 * Each template is built to be a sensible starting point: entry
 * points carry a rate limit, services run two copies, databases
 * have backups, and a monitoring node watches the system. The
 * monolith template is the honest exception: one server and no
 * cache or monitoring, so the validation engine will say so
 * plainly when it loads instead of hiding the trade-off.
 */

import type {
  DesignProject,
  EdgeKind,
  LabNodeData,
  NodeCapacity,
  NodeKind,
} from "@/lib/types";
import type { LabFlowEdge, LabFlowNode } from "@/lib/lab-flow";
import { DEFAULT_EDGE_OPTIONS } from "@/lib/lab-flow";

export interface TemplateNode {
  id: string;
  kind: NodeKind;
  label: string;
  x: number;
  y: number;
  data: LabNodeData;
}

export interface TemplateEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  kind?: EdgeKind;
}

export interface LabTemplateProject {
  id: string;
  name: string;
  description: string;
  nodes: TemplateNode[];
  edges: TemplateEdge[];
}

function cap(value: number, unit: NodeCapacity["unit"]): NodeCapacity {
  return { value, unit };
}

/*
 * One template node. Sensible defaults are filled in so each
 * template does not repeat them: two replicas, one region, 99.9%
 * availability, retry behaviour, and authentication required on
 * services. A node passes its own values to override any of these.
 */
function node(
  id: string,
  kind: NodeKind,
  label: string,
  x: number,
  y: number,
  extra: Partial<LabNodeData> & { capacity: NodeCapacity; description: string },
): TemplateNode {
  const { description, capacity, ...rest } = extra;
  const data: LabNodeData = {
    label,
    kind,
    description,
    capacity,
    replicas: 2,
    region: "eu-west-1",
    availabilityPct: 99.9,
    latencyMs: 20,
    failureBehaviour: "retry",
    requiresAuth: true,
    status: "healthy",
    ...rest,
  };
  return { id, kind, label, x, y, data };
}

function edge(
  id: string,
  source: string,
  target: string,
  label: string,
  kind: EdgeKind = "request",
): TemplateEdge {
  return { id, source, target, label, kind };
}

const USERS = (x = 40, y = 200): TemplateNode =>
  node("users", "client", "Users", x, y, {
    description: "People using the product from their browsers.",
    capacity: cap(10000, "connections"),
    replicas: undefined,
    requiresAuth: undefined,
    failureBehaviour: undefined,
  });

const MONITORING = (x = 1080, y = 340): TemplateNode =>
  node("monitoring", "monitoring", "Monitoring", x, y, {
    description: "Watches health, latency and errors across the system.",
    capacity: cap(1000, "GB"),
    requiresAuth: undefined,
  });

export const LAB_TEMPLATES: LabTemplateProject[] = [
  {
    id: "three-tier",
    name: "Three-tier application",
    description:
      "Users, a load balancer, app servers, and a database with a read replica and a cache.",
    nodes: [
      USERS(),
      node("lb", "lb", "Load Balancer", 300, 200, {
        description: "Spreads incoming requests across healthy servers.",
        capacity: cap(50000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
        requiresAuth: undefined,
      }),
      node("app-1", "server", "App Server 1", 560, 120, {
        description: "Runs the application logic and talks to storage.",
        capacity: cap(4, "vCPU"),
      }),
      node("app-2", "server", "App Server 2", 560, 280, {
        description: "Runs the application logic and talks to storage.",
        capacity: cap(4, "vCPU"),
      }),
      node("db", "primary-db", "Primary Database", 820, 120, {
        description: "Takes all writes; replicas copy from it.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("replica", "read-replica", "Read Replica", 820, 280, {
        description: "A copy of the primary that answers reads.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("cache", "cache", "Cache", 820, 420, {
        description: "In-memory store for hot data.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      MONITORING(1080, 200),
    ],
    edges: [
      edge("e1", "users", "lb", "HTTPS requests"),
      edge("e2", "lb", "app-1", "forwards"),
      edge("e3", "lb", "app-2", "forwards"),
      edge("e4", "app-1", "db", "reads / writes"),
      edge("e5", "app-2", "db", "reads / writes"),
      edge("e6", "app-1", "replica", "reads"),
      edge("e7", "app-1", "cache", "cache reads"),
      edge("e8", "app-2", "cache", "cache reads"),
      edge("e9", "db", "replica", "replication", "replication"),
      edge("e10", "app-1", "monitoring", "metrics"),
      edge("e11", "app-2", "monitoring", "metrics"),
    ],
  },
  {
    id: "monolith",
    name: "Monolithic application",
    description:
      "One server that does everything, with one database. Simple to run, and the validation panel will say plainly where it is fragile.",
    nodes: [
      USERS(),
      node("lb", "lb", "Load Balancer", 300, 200, {
        description: "Spreads incoming requests across healthy servers.",
        capacity: cap(50000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
        replicas: 1,
        requiresAuth: undefined,
      }),
      node("app", "server", "App Server", 560, 200, {
        description: "One server that runs the whole application.",
        capacity: cap(4, "vCPU"),
        replicas: 1,
      }),
      node("db", "primary-db", "Primary Database", 820, 200, {
        description: "The single database for the whole application.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
    ],
    edges: [
      edge("e1", "users", "lb", "HTTPS requests"),
      edge("e2", "lb", "app", "forwards"),
      edge("e3", "app", "db", "reads / writes"),
    ],
  },
  {
    id: "microservices",
    name: "Microservices architecture",
    description:
      "An API gateway in front of small services that own one capability each, talking through a database, a cache, and a queue.",
    nodes: [
      USERS(),
      node("gateway", "gateway", "API Gateway", 300, 200, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("auth", "auth-service", "Auth Service", 560, 60, {
        description: "Issues and checks login sessions and tokens.",
        capacity: cap(5000, "req/s"),
      }),
      node("users-svc", "service", "Users Service", 560, 200, {
        description: "Owns user accounts and profiles.",
        capacity: cap(2, "vCPU"),
      }),
      node("orders-svc", "service", "Orders Service", 560, 340, {
        description: "Owns orders and payments.",
        capacity: cap(2, "vCPU"),
      }),
      node("db", "primary-db", "Primary Database", 820, 200, {
        description: "Takes all writes; replicas copy from it.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("cache", "cache", "Cache", 820, 60, {
        description: "In-memory store for hot data.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      node("queue", "queue", "Queue", 820, 340, {
        description: "Holds jobs until a worker is free to process them.",
        capacity: cap(100000, "messages"),
        replicas: 1,
      }),
      node("dlq", "dlq", "Dead-Letter Queue", 1080, 340, {
        description: "Holds messages that failed too many times.",
        capacity: cap(10000, "messages"),
        replicas: 1,
      }),
      MONITORING(1080, 120),
    ],
    edges: [
      edge("e1", "users", "gateway", "HTTPS requests"),
      edge("e2", "gateway", "auth", "checks login"),
      edge("e3", "gateway", "users-svc", "forwards"),
      edge("e4", "gateway", "orders-svc", "forwards"),
      edge("e5", "users-svc", "db", "reads / writes"),
      edge("e6", "orders-svc", "db", "reads / writes"),
      edge("e7", "users-svc", "cache", "cache reads"),
      edge("e8", "orders-svc", "queue", "publishes events", "async"),
      edge("e9", "queue", "dlq", "failed messages", "async"),
      edge("e10", "users-svc", "monitoring", "metrics"),
      edge("e11", "orders-svc", "monitoring", "metrics"),
    ],
  },
  {
    id: "ecommerce",
    name: "E-commerce platform",
    description:
      "A shop front: CDN for product images, gateway and servers for the store, a database with a replica, a queue for orders, and search.",
    nodes: [
      USERS(),
      node("cdn", "cdn", "CDN", 300, 60, {
        description: "Serves product images from edge locations.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        requiresAuth: undefined,
      }),
      node("gateway", "gateway", "API Gateway", 300, 260, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("web", "server", "Web Server", 560, 120, {
        description: "Serves the shop pages.",
        capacity: cap(4, "vCPU"),
      }),
      node("app", "server", "App Server", 560, 300, {
        description: "Runs checkout, cart and order logic.",
        capacity: cap(4, "vCPU"),
      }),
      node("db", "primary-db", "Primary Database", 820, 120, {
        description: "Takes all writes; replicas copy from it.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("replica", "read-replica", "Read Replica", 820, 260, {
        description: "A copy of the primary that answers reads.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("cache", "cache", "Cache", 820, 400, {
        description: "In-memory store for hot data.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      node("queue", "queue", "Order Queue", 1080, 120, {
        description: "Holds orders until a worker processes them.",
        capacity: cap(100000, "messages"),
        replicas: 1,
      }),
      node("search", "elasticsearch", "Search", 1080, 260, {
        description: "Full-text search over the product catalogue.",
        capacity: cap(500, "GB"),
        replicas: 1,
      }),
      MONITORING(1080, 400),
    ],
    edges: [
      edge("e1", "users", "cdn", "loads images"),
      edge("e2", "users", "gateway", "HTTPS requests"),
      edge("e3", "gateway", "web", "forwards"),
      edge("e4", "gateway", "app", "forwards"),
      edge("e5", "web", "replica", "reads"),
      edge("e6", "app", "db", "reads / writes"),
      edge("e7", "app", "replica", "reads"),
      edge("e8", "app", "cache", "cache reads"),
      edge("e9", "app", "queue", "places order", "async"),
      edge("e10", "app", "search", "searches products"),
      edge("e11", "db", "replica", "replication", "replication"),
      edge("e12", "app", "monitoring", "metrics"),
    ],
  },
  {
    id: "url-shortener",
    name: "URL shortener",
    description:
      "Short links in, redirects out: a gateway, app servers, a fast cache for redirects, and one database for the mappings.",
    nodes: [
      USERS(),
      node("gateway", "gateway", "API Gateway", 300, 200, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("app-1", "server", "App Server 1", 560, 120, {
        description: "Creates short links and resolves redirects.",
        capacity: cap(4, "vCPU"),
      }),
      node("app-2", "server", "App Server 2", 560, 280, {
        description: "Creates short links and resolves redirects.",
        capacity: cap(4, "vCPU"),
      }),
      node("db", "postgres", "PostgreSQL", 820, 120, {
        description: "Stores short code to long URL mappings.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("cache", "redis", "Redis", 820, 280, {
        description: "Hot redirects, so most visits never touch the database.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      MONITORING(1080, 200),
    ],
    edges: [
      edge("e1", "users", "gateway", "HTTPS requests"),
      edge("e2", "gateway", "app-1", "forwards"),
      edge("e3", "gateway", "app-2", "forwards"),
      edge("e4", "app-1", "cache", "cache reads"),
      edge("e5", "app-2", "cache", "cache reads"),
      edge("e6", "app-1", "db", "reads / writes"),
      edge("e7", "app-2", "db", "reads / writes"),
      edge("e8", "app-1", "monitoring", "metrics"),
    ],
  },
  {
    id: "chat",
    name: "Chat application",
    description:
      "Real-time messages: a gateway, chat servers, a database for history, Redis for presence, and Kafka for delivery.",
    nodes: [
      USERS(),
      node("gateway", "gateway", "API Gateway", 300, 200, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("chat-1", "server", "Chat Server 1", 560, 120, {
        description: "Holds open connections and delivers messages live.",
        capacity: cap(4, "vCPU"),
        maxConnections: 100000,
      }),
      node("chat-2", "server", "Chat Server 2", 560, 280, {
        description: "Holds open connections and delivers messages live.",
        capacity: cap(4, "vCPU"),
        maxConnections: 100000,
      }),
      node("db", "postgres", "PostgreSQL", 820, 120, {
        description: "Stores message history.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("redis", "redis", "Redis", 820, 280, {
        description: "Tracks who is online right now.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      node("kafka", "kafka", "Kafka", 820, 420, {
        description: "Streams messages between chat servers.",
        capacity: cap(10000, "messages"),
        replicas: 1,
      }),
      MONITORING(1080, 200),
    ],
    edges: [
      edge("e1", "users", "gateway", "HTTPS requests"),
      edge("e2", "gateway", "chat-1", "forwards"),
      edge("e3", "gateway", "chat-2", "forwards"),
      edge("e4", "chat-1", "db", "stores messages"),
      edge("e5", "chat-2", "db", "stores messages"),
      edge("e6", "chat-1", "redis", "presence"),
      edge("e7", "chat-2", "redis", "presence"),
      edge("e8", "chat-1", "kafka", "publishes", "async"),
      edge("e9", "chat-2", "kafka", "publishes", "async"),
      edge("e10", "chat-1", "monitoring", "metrics"),
    ],
  },
  {
    id: "video-streaming",
    name: "Video streaming platform",
    description:
      "Video in, video out: uploads land in object storage, a worker transcodes them, and the CDN serves the finished files.",
    nodes: [
      USERS(),
      node("cdn", "cdn", "CDN", 300, 60, {
        description: "Serves finished video from edge locations.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        requiresAuth: undefined,
      }),
      node("gateway", "gateway", "API Gateway", 300, 260, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("app", "server", "App Server", 560, 120, {
        description: "Handles uploads and video metadata.",
        capacity: cap(4, "vCPU"),
      }),
      node("worker", "worker", "Transcode Worker", 560, 300, {
        description: "Turns uploads into watchable formats.",
        capacity: cap(4, "vCPU"),
      }),
      node("object", "object-storage", "Object Storage", 820, 120, {
        description: "Durable storage for raw and finished video.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("db", "postgres", "PostgreSQL", 820, 300, {
        description: "Stores video metadata and watch progress.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("queue", "queue", "Transcode Queue", 1080, 120, {
        description: "Holds uploads waiting to be transcoded.",
        capacity: cap(100000, "messages"),
        replicas: 1,
      }),
      MONITORING(1080, 300),
    ],
    edges: [
      edge("e1", "users", "cdn", "streams video"),
      edge("e2", "users", "gateway", "HTTPS requests"),
      edge("e3", "gateway", "app", "forwards"),
      edge("e4", "app", "object", "stores uploads"),
      edge("e5", "app", "db", "reads / writes"),
      edge("e6", "app", "queue", "queues transcode", "async"),
      edge("e7", "queue", "worker", "picks up jobs", "async"),
      edge("e8", "worker", "object", "stores finished video"),
      edge("e9", "app", "monitoring", "metrics"),
    ],
  },
  {
    id: "social-feed",
    name: "Social media feed",
    description:
      "A feed of posts: services for posts and the feed, a database with a replica, a cache for hot feeds, and search.",
    nodes: [
      USERS(),
      node("cdn", "cdn", "CDN", 300, 60, {
        description: "Serves photos and media from edge locations.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        requiresAuth: undefined,
      }),
      node("gateway", "gateway", "API Gateway", 300, 260, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("feed", "service", "Feed Service", 560, 120, {
        description: "Builds each user's feed from posts and follows.",
        capacity: cap(2, "vCPU"),
      }),
      node("posts", "service", "Posts Service", 560, 300, {
        description: "Owns posts, likes and comments.",
        capacity: cap(2, "vCPU"),
      }),
      node("db", "primary-db", "Primary Database", 820, 120, {
        description: "Takes all writes; replicas copy from it.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("replica", "read-replica", "Read Replica", 820, 260, {
        description: "A copy of the primary that answers reads.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("cache", "cache", "Cache", 820, 400, {
        description: "Hot feeds and profiles, so most reads skip the database.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      node("search", "elasticsearch", "Search", 1080, 120, {
        description: "Full-text search over posts.",
        capacity: cap(500, "GB"),
        replicas: 1,
      }),
      MONITORING(1080, 300),
    ],
    edges: [
      edge("e1", "users", "cdn", "loads media"),
      edge("e2", "users", "gateway", "HTTPS requests"),
      edge("e3", "gateway", "feed", "forwards"),
      edge("e4", "gateway", "posts", "forwards"),
      edge("e5", "feed", "replica", "reads"),
      edge("e6", "feed", "cache", "cache reads"),
      edge("e7", "posts", "db", "reads / writes"),
      edge("e8", "posts", "search", "indexes posts"),
      edge("e9", "db", "replica", "replication", "replication"),
      edge("e10", "feed", "monitoring", "metrics"),
      edge("e11", "posts", "monitoring", "metrics"),
    ],
  },
  {
    id: "ride-sharing",
    name: "Ride-sharing application",
    description:
      "Riders and drivers matched live: location updates stream in, matching pairs them, and the trip is stored once it ends.",
    nodes: [
      USERS(40, 120),
      node("gateway", "gateway", "API Gateway", 300, 200, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("matching", "service", "Matching Service", 560, 120, {
        description: "Pairs riders with nearby drivers.",
        capacity: cap(2, "vCPU"),
      }),
      node("location", "service", "Location Service", 560, 300, {
        description: "Tracks where every driver is right now.",
        capacity: cap(2, "vCPU"),
      }),
      node("db", "postgres", "PostgreSQL", 820, 120, {
        description: "Stores trips, riders and drivers.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("redis", "redis", "Redis", 820, 300, {
        description: "Live driver locations, updated every few seconds.",
        capacity: cap(8, "GB"),
        replicas: 1,
      }),
      node("kafka", "kafka", "Kafka", 820, 420, {
        description: "Streams location and trip events.",
        capacity: cap(10000, "messages"),
        replicas: 1,
      }),
      MONITORING(1080, 200),
    ],
    edges: [
      edge("e1", "users", "gateway", "HTTPS requests"),
      edge("e2", "gateway", "matching", "forwards"),
      edge("e3", "gateway", "location", "forwards"),
      edge("e4", "matching", "redis", "reads driver locations"),
      edge("e5", "matching", "db", "stores trips"),
      edge("e6", "location", "redis", "writes locations"),
      edge("e7", "location", "kafka", "publishes", "async"),
      edge("e8", "matching", "monitoring", "metrics"),
    ],
  },
  {
    id: "distributed-file-storage",
    name: "Distributed file storage",
    description:
      "Files split across many machines: a metadata service knows where every piece lives, and storage nodes hold the pieces.",
    nodes: [
      USERS(),
      node("gateway", "gateway", "API Gateway", 300, 200, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("metadata", "service", "Metadata Service", 560, 200, {
        description: "Knows which storage node holds each file piece.",
        capacity: cap(2, "vCPU"),
      }),
      node("db", "postgres", "PostgreSQL", 820, 60, {
        description: "Stores file metadata: names, owners, piece locations.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("replica", "read-replica", "Read Replica", 820, 200, {
        description: "A copy of the primary that answers reads.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("storage", "distributed-storage", "Distributed Storage", 820, 340, {
        description: "File pieces spread across many machines.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      MONITORING(1080, 200),
    ],
    edges: [
      edge("e1", "users", "gateway", "HTTPS requests"),
      edge("e2", "gateway", "metadata", "forwards"),
      edge("e3", "metadata", "db", "reads / writes"),
      edge("e4", "metadata", "replica", "reads"),
      edge("e5", "metadata", "storage", "reads / writes pieces"),
      edge("e6", "db", "replica", "replication", "replication"),
      edge("e7", "metadata", "monitoring", "metrics"),
    ],
  },
  {
    id: "event-driven",
    name: "Event-driven architecture",
    description:
      "Services that never call each other directly: one publishes events, the broker carries them, and workers react.",
    nodes: [
      USERS(),
      node("gateway", "gateway", "API Gateway", 300, 200, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("orders", "service", "Orders Service", 560, 120, {
        description: "Takes orders and publishes an event for each one.",
        capacity: cap(2, "vCPU"),
      }),
      node("kafka", "kafka", "Kafka", 820, 120, {
        description: "Carries events between services.",
        capacity: cap(10000, "messages"),
        replicas: 1,
      }),
      node("worker", "worker", "Order Worker", 820, 280, {
        description: "Reacts to order events: billing, shipping, email.",
        capacity: cap(2, "vCPU"),
      }),
      node("db", "postgres", "PostgreSQL", 1080, 120, {
        description: "Stores orders and their state.",
        capacity: cap(500, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("dlq", "dlq", "Dead-Letter Queue", 1080, 280, {
        description: "Holds events that failed too many times.",
        capacity: cap(10000, "messages"),
        replicas: 1,
      }),
      MONITORING(1080, 420),
    ],
    edges: [
      edge("e1", "users", "gateway", "HTTPS requests"),
      edge("e2", "gateway", "orders", "forwards"),
      edge("e3", "orders", "kafka", "publishes events", "async"),
      edge("e4", "kafka", "worker", "delivers events", "async"),
      edge("e5", "worker", "db", "reads / writes"),
      edge("e6", "kafka", "dlq", "failed events", "async"),
      edge("e7", "orders", "monitoring", "metrics"),
      edge("e8", "worker", "monitoring", "metrics"),
    ],
  },
  {
    id: "serverless",
    name: "Serverless application",
    description:
      "No servers to manage: functions run on demand behind a gateway, with managed storage and a queue in between.",
    nodes: [
      USERS(),
      node("cdn", "cdn", "CDN", 300, 60, {
        description: "Serves the front end from edge locations.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        requiresAuth: undefined,
      }),
      node("gateway", "gateway", "API Gateway", 300, 260, {
        description: "Single entry point: routing, auth checks and rate limits.",
        capacity: cap(20000, "req/s"),
        rateLimitRps: 10000,
        isPublic: true,
      }),
      node("api-fn", "serverless", "API Function", 560, 120, {
        description: "Answers API requests; runs only when called.",
        capacity: cap(1000, "req/s"),
      }),
      node("worker-fn", "serverless", "Processor Function", 560, 300, {
        description: "Processes jobs from the queue; runs only when called.",
        capacity: cap(1000, "req/s"),
      }),
      node("db", "dynamodb", "DynamoDB", 820, 120, {
        description: "Key-value store for application data.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      node("queue", "sqs", "SQS", 820, 300, {
        description: "Holds jobs until a function picks them up.",
        capacity: cap(100000, "messages"),
        replicas: 1,
      }),
      node("object", "object-storage", "Object Storage", 1080, 120, {
        description: "Durable storage for files and uploads.",
        capacity: cap(1000, "GB"),
        replicas: 1,
        backupEnabled: true,
      }),
      MONITORING(1080, 300),
    ],
    edges: [
      edge("e1", "users", "cdn", "loads front end"),
      edge("e2", "users", "gateway", "HTTPS requests"),
      edge("e3", "gateway", "api-fn", "invokes"),
      edge("e4", "api-fn", "db", "reads / writes"),
      edge("e5", "api-fn", "queue", "queues jobs", "async"),
      edge("e6", "queue", "worker-fn", "triggers", "async"),
      edge("e7", "worker-fn", "db", "reads / writes"),
      edge("e8", "worker-fn", "object", "stores files"),
      edge("e9", "api-fn", "monitoring", "metrics"),
    ],
  },
];

export function findTemplate(id: string): LabTemplateProject | undefined {
  return LAB_TEMPLATES.find((template) => template.id === id);
}

/** A template as a stored project, so it can be saved like any design. */
export function templateToProject(template: LabTemplateProject): DesignProject {
  return {
    id: `template-${template.id}`,
    name: template.name,
    updatedAt: new Date().toISOString(),
    nodes: template.nodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
      x: node.x,
      y: node.y,
      data: { ...node.data },
    })),
    edges: template.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      kind: edge.kind ?? "request",
    })),
  };
}

/** A template as canvas flow, for loading straight onto the canvas. */
export function templateToFlow(template: LabTemplateProject): {
  nodes: LabFlowNode[];
  edges: LabFlowEdge[];
} {
  return {
    nodes: template.nodes.map((node) => ({
      id: node.id,
      type: "lab" as const,
      position: { x: node.x, y: node.y },
      data: { ...node.data },
    })),
    edges: template.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      data: { kind: edge.kind ?? "request" },
      ...DEFAULT_EDGE_OPTIONS,
    })),
  };
}
