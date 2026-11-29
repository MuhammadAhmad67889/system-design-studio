/*
 * Cheatsheet library: six concise references for the studio.
 * All content is original teaching material written for this app.
 */

import type { Cheatsheet } from '@/lib/types';

export const cheatsheets: Cheatsheet[] = [
  {
    id: 'networking-fundamentals',
    title: 'Networking Fundamentals',
    category: 'Foundations',
    summary:
      'The moving parts behind every request: DNS, TCP, TLS, and HTTP, and the latency each one adds.',
    difficulty: 'Beginner',
    readMin: 6,
    sections: [
      {
        heading: 'DNS: names to addresses',
        body: 'The browser knows a name like example.com, but the network routes by IP address. A DNS resolver translates the name, and the answer is cached at the browser, the operating system, and the resolver so repeat visits skip the lookup. A slow or distant resolver adds latency to every first visit.',
        bullets: [
          'A cached answer costs nothing; a full lookup costs a round trip.',
          'TTL (time to live) controls how long an answer stays cached.',
        ],
      },
      {
        heading: 'TCP: a reliable connection',
        body: 'TCP opens a connection with a three-way handshake, then guarantees that bytes arrive in order and without loss. That reliability costs round trips up front, and lost packets are retransmitted rather than skipped. Most of a request’s network time is spent in these round trips, not in moving bytes.',
        bullets: [
          'Handshake: SYN, SYN-ACK, ACK: one round trip before any data.',
          'Distance sets the floor: a round trip across an ocean is never fast.',
        ],
      },
      {
        heading: 'TLS: encryption before data',
        body: 'TLS negotiates encryption on top of TCP so that nobody in the middle can read or change the traffic. TLS 1.3 usually finishes its handshake in one round trip; older versions needed two. No application data is sent until the handshake completes, so TLS time is part of every new connection’s latency.',
        bullets: [
          'TLS 1.3: one round trip. TLS 1.2: two.',
          'Session resumption can skip the full handshake on repeat visits.',
        ],
      },
      {
        heading: 'HTTP: the request itself',
        body: 'HTTP defines the verbs and the shape of the exchange: GET to read, POST to create, PUT and PATCH to update, DELETE to remove. Status codes report the outcome: 2xx for success, 4xx when the client asked for something wrong, 5xx when the server failed. Keep-alive connections reuse one TCP connection for many requests, avoiding a fresh handshake each time.',
        bullets: [
          '2xx success, 3xx redirect, 4xx client error, 5xx server error.',
          'Reuse connections with keep-alive instead of opening one per request.',
        ],
        formula:
          'GET, PUT, and DELETE are idempotent: sending the same request twice has the same effect as sending it once, so they are safe to retry',
      },
      {
        heading: 'WebSockets: one connection, both directions',
        body: 'Polling asks the server again and again whether anything changed, and most answers are empty: polling every 2 seconds means 30 requests a minute, and when updates are rare, 29 of those 30 replies carry nothing. A WebSocket opens one persistent connection instead, and the server pushes each update the moment it happens, in about 5 milliseconds. Use WebSockets when updates flow both ways and need to feel live; use polling or server-sent events when updates are rare or one-way.',
        bullets: [
          'Polling every 2 seconds: 30 requests a minute, 29 of 30 replies empty.',
          'One WebSocket connection replaces all of those polls.',
          'Dead connections are found by heartbeats; reconnects use backoff, then resume.',
        ],
        formula:
          'Polling cost grows with the poll rate, not the update rate: 30 polls a minute for 1 update wastes 29 requests',
      },
      {
        heading: 'Latency: where the time goes',
        body: 'A request’s latency is the sum of its hops: DNS lookup, TCP and TLS handshakes, server processing, and the response travelling back. Cutting round trips beats squeezing bytes: a nearby server or a CDN edge usually helps more than a smaller payload. Measure each hop separately before optimizing any one of them.',
        formula: 'Total latency ≈ DNS + TCP + TLS + server time + transfer time',
      },
      {
        heading: 'CDNs: move the content closer',
        body: 'A content delivery network caches static content on edge servers near users, so images, stylesheets, and scripts travel a short distance instead of crossing the world. Dynamic requests still reach the origin server, but the static majority of a page can be served from the edge. A CDN also absorbs traffic spikes before they reach your servers.',
        bullets: [
          'Static assets belong on the edge; dynamic data stays at the origin.',
          'Cache lifetimes on the CDN are set with the same TTL thinking as DNS.',
        ],
      },
    ],
    relatedLessons: ['l1', 'l2', 'l20', 'l21'],
  },
  {
    id: 'caching-patterns',
    title: 'Caching Patterns',
    category: 'Data & Storage',
    summary:
      'Where to put a cache, how it fills, and how to keep it from lying to your users.',
    difficulty: 'Intermediate',
    readMin: 7,
    sections: [
      {
        heading: 'Why cache at all',
        body: 'The fastest database call is the one you never make. A cache stores a copy of a slow or expensive result, a database row, a rendered page, an API response, in fast memory close to where it is needed. Reads that hit the cache skip the database entirely, which lowers latency and protects the database from read load.',
        bullets: [
          'Cache what is read often and changes rarely.',
          'A cache hit is fast; a cache miss costs the lookup plus the work.',
        ],
      },
      {
        heading: 'Cache-aside (lazy loading)',
        body: 'The application checks the cache first. On a hit it returns the cached value; on a miss it reads the database, stores the result in the cache, and returns it. The cache only ever holds data somebody actually asked for, which keeps it small and relevant. The risk is a cold cache after a restart, when every request misses at once.',
        bullets: [
          'Application owns both the read and the fill.',
          'Stale data is possible until the entry expires or is removed.',
        ],
      },
      {
        heading: 'Write-through and write-behind',
        body: 'In write-through caching, every write goes to the cache and the database together, so the cache is never stale, but every write pays the cost of both. Write-behind writes to the cache first and flushes to the database later, which makes writes fast but risks losing data if the cache fails before the flush. Choose by how much a lost write would cost you.',
        bullets: [
          'Write-through: consistent, slower writes.',
          'Write-behind: fast writes, small risk of loss.',
        ],
      },
      {
        heading: 'TTL and eviction',
        body: 'Every cached entry needs a time to live (TTL): after it expires, the next read fetches a fresh copy. Short TTLs keep data fresh and increase database load; long TTLs do the opposite. When the cache fills up, eviction policies decide what goes: least-recently-used (LRU) is the usual default, keeping what is actually being read.',
        bullets: [
          'Short TTL: fresher data, more database load.',
          'LRU eviction keeps hot data and drops what nobody reads.',
        ],
      },
      {
        heading: 'Invalidation: the hard part',
        body: 'The classic options are expiry (wait for the TTL), explicit invalidation (delete the entry when the data changes), and versioned keys (write to a new key and let the old one expire). Explicit invalidation is precise but easy to forget in one code path; expiry is foolproof but slow to reflect changes. Most real systems combine both.',
        bullets: [
          'Delete on write for data that must be fresh.',
          'Versioned keys avoid delete races entirely.',
        ],
      },
      {
        heading: 'Stampedes and how to stop them',
        body: 'When a popular entry expires, many requests can miss at once and all hit the database together: a cache stampede. The usual defences are locking (only one request refills while the rest wait), early refresh (refill before expiry), and jittered TTLs so entries do not all expire at the same second.',
        formula: 'Stampede risk rises with (requests per second) × (refill cost)',
      },
    ],
    relatedLessons: ['l14', 'l15', 'l16', 'l17'],
  },
  {
    id: 'database-scaling',
    title: 'Database Scaling',
    category: 'Data & Storage',
    summary:
      'Replication, sharding, and partitioning: the three ways a database grows past one machine.',
    difficulty: 'Intermediate',
    readMin: 8,
    sections: [
      {
        heading: 'Start with the cheap wins',
        body: 'Before adding machines, make one machine work less: add indexes for the queries you actually run, cache hot reads, and move large blobs to object storage. Most databases that look overloaded are really just missing an index or answering the same read a thousand times a minute. Scaling out a bad query only spreads the damage.',
        bullets: [
          'Index the columns your WHERE and JOIN clauses use.',
          'Cache reads before you replicate for them.',
        ],
      },
      {
        heading: 'Replication: copies for reads',
        body: 'Replication keeps one primary that takes every write and one or more replicas that copy it and answer reads. It scales read throughput almost linearly with each replica, and a replica can be promoted if the primary fails. The cost is replication lag: replicas trail the primary, so reads can return slightly stale data.',
        bullets: [
          'Writes: primary only. Reads: any copy.',
          'Lag is the price of asynchronous copying.',
        ],
      },
      {
        heading: 'Sharding: splitting writes',
        body: 'When writes, not just reads, outgrow one machine, the data itself must be split. Sharding partitions rows across several databases by a shard key, such as a user id, so each machine holds a slice of the whole. Writes scale because they spread across shards, but queries that cross shards get harder and joins across shards may be impossible.',
        bullets: [
          'Pick a shard key that spreads load evenly and matches your queries.',
          'Hot shards, one key with most of the traffic, defeat the point.',
        ],
      },
      {
        heading: 'Partitioning strategies',
        body: 'Range partitioning splits by a value range, such as dates, which keeps recent data together but can overload the newest partition. Hash partitioning spreads rows evenly by hashing the key, at the cost of range queries that must touch every partition. List partitioning assigns explicit values to partitions, which suits data with natural categories. The strategy should follow the access pattern, not the other way round.',
        bullets: [
          'Range: good for time-ordered queries, risks a hot newest partition.',
          'Hash: even spread, poor for range scans.',
        ],
      },
      {
        heading: 'Consistency choices',
        body: 'Synchronous replication waits for a replica to confirm before answering a write, so the copy is never behind, but every write pays a network round trip. Asynchronous replication answers immediately and copies later, so writes stay fast and replicas lag. Most systems use asynchronous replication and send reads that must be fresh to the primary.',
        formula: 'Strong consistency costs write latency; eventual consistency costs freshness',
      },
      {
        heading: 'When to shard (and when not to)',
        body: 'Shard when a single primary cannot keep up with writes even after indexing and caching, or when the data no longer fits on one machine. Do not shard early: it adds operational cost, makes some queries slower, and is painful to undo. Replication plus caching carries most products much further than their teams expect.',
        bullets: [
          'Replicate first for reads; shard only when writes demand it.',
          'A shard key chosen badly is worse than no sharding at all.',
        ],
      },
    ],
    relatedLessons: ['l11', 'l12', 'l13'],
  },
  {
    id: 'reliability-patterns',
    title: 'Reliability Patterns',
    category: 'Reliability',
    summary:
      'Timeouts, retries, circuit breakers, and rate limits: the small disciplines that keep failures small.',
    difficulty: 'Intermediate',
    readMin: 7,
    sections: [
      {
        heading: 'Timeouts: decide how long to wait',
        body: 'Every call to another service needs a timeout, or one slow dependency can hold your threads hostage until your own callers give up. Set timeouts from measured latency, a little above the usual case, far below the worst, and use a shorter timeout for calls your user is waiting on than for background work. A timeout turns an unbounded wait into a fast, visible failure.',
        bullets: [
          'No timeout means one slow dependency can stall your whole service.',
          'Tune from real latency percentiles, not guesses.',
        ],
      },
      {
        heading: 'Retries: try again, carefully',
        body: 'Transient failures, a dropped packet, a brief restart, often succeed on a second try. Retry only idempotent operations, where repeating the call is harmless, and only a small number of times. A retry storm, where every client retries at once, can finish off a service that was only briefly struggling.',
        bullets: [
          'Retry idempotent calls only, and cap the attempts.',
          'Add jittered backoff so retries do not all land together.',
        ],
      },
      {
        heading: 'Circuit breakers: stop calling the dead',
        body: 'A circuit breaker watches a dependency’s failures. After a threshold it opens: calls fail immediately instead of waiting for a timeout, and the failing service gets room to recover. After a pause it lets one probe through; if the probe succeeds, the circuit closes and traffic resumes. Without one, a dead dependency is called thousands of times a second by clients that already know it is dead.',
        bullets: [
          'Closed: traffic flows. Open: fail fast. Half-open: one probe.',
          'Fail fast protects both sides of the call.',
        ],
      },
      {
        heading: 'Rate limiting: fair sharing',
        body: 'Rate limiting caps how much work any one caller can demand, so one abusive or buggy client cannot starve the rest. The token bucket is the usual shape: tokens refill at a steady rate and each request spends one, which allows short bursts while capping the average. Return a clear 429 status with a retry-after hint, and limit by something meaningful, a user, a key, or an IP, not by nothing at all.',
        formula: 'Token bucket: tokens refill at a fixed rate, each request spends one',
      },
      {
        heading: 'Redundancy: no single point of failure',
        body: 'Any component with no backup is a single point of failure, including the load balancer that was supposed to remove them. Run at least two of everything on the request path, across failure domains, and rehearse the failover: a backup nobody has tested is a hope, not a plan. Redundancy costs machines and complexity, so apply it where an outage costs more.',
        bullets: [
          'Two of everything on the critical path, in different failure domains.',
          'Test failover before you need it.',
        ],
      },
      {
        heading: 'Graceful degradation',
        body: 'When a dependency fails, a good system does less rather than nothing: show cached recommendations instead of personalized ones, accept the order and send the confirmation email later, hide the non-essential widget. Degradation is a design decision made in advance, not an accident discovered during an outage: decide in calm times what your system does when a part of it is down.',
        bullets: [
          'Serve stale data rather than an error page when you can.',
          'Decide the fallback before the outage, not during it.',
        ],
      },
    ],
    relatedLessons: ['l24', 'l25', 'l26', 'l27'],
  },
  {
    id: 'architecture-patterns',
    title: 'Architecture Patterns',
    category: 'Architecture',
    summary:
      'Monoliths, microservices, gateways, sagas, and consistency: how to split a system and still keep it correct.',
    difficulty: 'Advanced',
    readMin: 7,
    sections: [
      {
        heading: 'Monolith: one deployable',
        body: 'A monolith holds everything in one codebase and deploys as one unit: web pages, checkout logic, emails, and reports. Its parts call each other directly in the same process, so a function call costs almost nothing and there is no network between them. One deployable means one thing to test, one log to read, and one database to back up. Most products start this way, and most should.',
        bullets: [
          'In-process call: under 1 ms; one deployable to test, log, and back up.',
          'Growth strains it: four teams sharing one codebase must agree on every release, and deploy time stretches to 25 minutes.',
          'A slow report query can starve checkout of memory, and checkout latency reaches 900 ms.',
        ],
      },
      {
        heading: 'Microservices: split by business capability',
        body: 'Microservices split the application along business boundaries: one service owns orders, another owns payments, another owns inventory, and each keeps its own database. Each service deploys on its own, so the payments team can ship a fix without waiting for the orders team, and each service scales on its own. The price is that a call that used to be a function call is now a network request.',
        bullets: [
          'A service boundary should follow a business capability, not a layer like “the database service”.',
          'Cross-service call: 8 ms against under 1 ms in-process, and a request now crosses 3 services with 3 failure points.',
          'Data is split too: there is no single database query that joins orders and inventory anymore.',
          'Debugging means following one request through logs in 3 places.',
        ],
      },
      {
        heading: 'Modular monolith: the middle path',
        body: 'There is a middle path: the modular monolith. The code is split into strict modules with clear boundaries, orders cannot reach into payments’ tables, but everything still deploys as one unit. You get most of the discipline of services without the network, the separate databases, or the operations burden. If one module later needs to scale or ship alone, its boundary is already drawn, and extracting it is a real job instead of a rewrite.',
        bullets: [
          'A module boundary is only real if the code enforces it.',
          'One deployable, with the split lines drawn early.',
        ],
      },
      {
        heading: 'API gateway: one front door',
        body: 'An API gateway is the single front door. Clients talk only to the gateway, and it routes each request to the right service: /orders goes to the orders service, /payments to payments. One place also handles the cross-cutting jobs: checking login, enforcing rate limits, logging, and translating between versions. Services behind it stay simple, and clients stay simple, because they only ever learn one address.',
        bullets: [
          'Routing is usually by path or host, and routing rules live in one place, so changing them is a configuration change, not a release of every client.',
          'The gateway can split traffic: send 10% of requests to a new version to test it on real users.',
          'Gateway latency added: 5 ms.',
          'Keep the gateway thin and stateless, with several copies behind a load balancer: if it goes down, every service behind it becomes unreachable.',
        ],
      },
      {
        heading: 'Service discovery: where does it live now?',
        body: 'Services come and go: they scale up, crash, and restart on new machines with new addresses. Service discovery keeps a registry, a live list of which instances of each service are running and where. Each service registers itself when it starts and sends regular heartbeats; the registry removes any instance whose heartbeat stops. The gateway asks the registry where the orders service lives right now, instead of trusting an address written down months ago.',
        bullets: [
          'Heartbeat interval: 10 s; a dead instance is removed in about 30 s.',
          'The registry removes any instance whose heartbeat stops, so the gateway never routes to a dead service.',
        ],
      },
      {
        heading: 'Sagas: consistency without a shared transaction',
        body: 'A transaction cannot span services that own separate databases, so a saga breaks the work into a chain of small local transactions, one per service, each with a compensating action that undoes it. If inventory fails, the saga runs the compensations in reverse: refund the payment, then cancel the order. The system is consistent in the end, but there is a window of partial state, measured in seconds, where the order exists and the payment has not yet been refunded.',
        bullets: [
          'Two-phase commit is the textbook answer, but it blocks: while a service waits for the coordinator, it holds locks, and a crashed coordinator leaves services stuck waiting.',
          'Choreography has no boss: services react to each other’s events, which is simple to start and hard to follow.',
          'Orchestration puts one coordinator in charge, which is easy to read and debug, but its own state must survive a restart.',
          'Every step carries an idempotency key, so a retried payment with the same key is charged only once.',
        ],
        formula: 'A saga step must be safe to run twice.',
      },
      {
        heading: 'Eventual consistency: pick your promise',
        body: 'Strong consistency promises that once a write is acknowledged, every reader sees it. That is easy with one copy and expensive with many, because a slow copy slows every write. Eventual consistency chooses availability: writes are accepted on one copy and spread to the others afterwards, so for a short window, usually milliseconds, the copies disagree, but if writes stop, the copies converge and agree. The CAP theorem is about partitions: when the network splits, a system cannot guarantee both consistency and availability, so it must pick.',
        bullets: [
          'Read-your-writes: a user always sees their own changes. Monotonic reads: once they have seen version five of a page, they never see version four again.',
          'Session guarantees hold for one user’s session; they do not promise two different users see the same thing at the same moment.',
          'Use strong consistency where being wrong costs money, like a bank balance or the last ticket. Use eventual consistency where a short delay is harmless, like a like count or a comment feed.',
        ],
        formula: 'During a partition, pick consistency or availability, never both.',
      },
    ],
    relatedLessons: ['l28', 'l29', 'l30', 'l31'],
  },
  {
    id: 'security-fundamentals',
    title: 'Security Fundamentals',
    category: 'Security',
    summary:
      'Identity, encryption, and the boring checklist: proving who you are, protecting data, and stopping the common breaches.',
    difficulty: 'Intermediate',
    readMin: 7,
    sections: [
      {
        heading: 'Authentication is not authorization',
        body: 'Authentication and authorization sound alike, but they answer different questions. Authentication is proving who you are: a password, a fingerprint, or a login with another provider. Authorization is proving what you may do once you are known: can this user read this document, delete this project, or refund this order? Mixing them up is how systems end up checking that a user is logged in but never checking whether they are allowed to do what they asked.',
        bullets: [
          'Two checks, always: identity first, then permission, per user, per action.',
          'Checking that a user is logged in is not the same as checking whether they are allowed to do what they asked.',
        ],
      },
      {
        heading: 'Sessions and tokens',
        body: 'The oldest pattern is the session. A user logs in, the server creates a session record, a random id tied to that user, stores it in its database, and hands the id back in a cookie. Every later request carries the cookie, and the server looks the session up. Logging out deletes the record, which ends the session everywhere at once. Tokens flip the model: the server hands the client a signed token, commonly a JSON Web Token, that carries the user’s id and expiry inside it, and any server can verify the signature without a database lookup.',
        bullets: [
          'Sessions are simple to revoke because the server holds the record, but a fleet of servers must share the session store.',
          'A token stays valid until it expires, so tokens are kept short-lived, often minutes, and refreshed with a separate refresh token the server can revoke.',
          'Tokens trade easy revocation for no server-side lookup.',
        ],
      },
      {
        heading: 'OAuth 2.0 and OpenID Connect',
        body: 'OAuth 2.0 lets a user log in with an account they already have, without giving your app their password. The user is sent to the provider, approves access, and the provider sends your app a short-lived authorization code, which your server exchanges for tokens. OpenID Connect adds an identity layer on top: an ID token that says who the user is. Your app never sees the password, and the user can revoke access from the provider at any time.',
        bullets: [
          'Delegated login means your app never touches the password.',
          'The authorization code is short-lived, measured in minutes.',
        ],
      },
      {
        heading: 'Roles, attributes, least privilege',
        body: 'Once identity is settled, authorization decides what each user may do. Role-based access control gives users roles, admin, editor, viewer, and each role carries a fixed set of permissions. It is simple, but roles multiply as products grow. Attribute-based access control decides from attributes instead: the user’s department, the document’s owner, the time of day. It is more flexible but harder to reason about. Either way, the rule is least privilege: give each user only the permissions their job needs.',
        bullets: [
          'Permissions should be denied by default: nothing is allowed unless it is explicitly granted.',
          'A reporting service gets a read-only database role; a web server never gets the right to drop tables.',
          'Access is reviewed regularly, every 90 days, because roles quietly grow over time.',
        ],
        formula: 'Least privilege: only the permissions the job needs, nothing else.',
      },
      {
        heading: 'Encryption and keys',
        body: 'Encryption scrambles data so only someone with the right key can read it. Symmetric encryption uses one shared key for both locking and unlocking, which makes it fast: it is what protects the bulk of your data. Asymmetric encryption uses a pair, a public key anyone can use to lock data and a private key only the owner holds to unlock it. It is slower, so systems use it mainly to exchange a symmetric key safely, then switch to the fast symmetric cipher for the rest. TLS encrypts data in transit after a short handshake, and disk encryption protects data at rest.',
        bullets: [
          'Symmetric key: 256 bits, bulk cipher AES-256. Asymmetric key: 2048 bits, used to agree the symmetric key.',
          'TLS 1.3 completes its handshake in one round trip, and a valid certificate is what makes the browser show the padlock.',
          'The key itself must never sit next to the data: it lives in a separate key management service, and the application fetches a short-lived data key when it needs one.',
        ],
        formula: 'Encryption is only as strong as the place you keep the key.',
      },
      {
        heading: 'Hashing and secrets',
        body: 'Hashing looks like encryption but is a different job. Encryption is reversible with the key; hashing is one-way by design: you can turn a password into a hash, but you cannot turn the hash back into the password. To check a login, the server hashes the password the user typed and compares the two hashes. A slow, salted hash such as bcrypt or Argon2 makes guessing expensive, and a unique salt per user means the same password produces a different hash for every account. Secrets, a database password, an API key, a private key, belong in a secrets manager that hands them to the application at runtime and records who asked for them.',
        bullets: [
          'Fast hashes such as SHA-256 are built for speed, which is exactly what an attacker guessing passwords wants: password hashing needs a deliberately slow algorithm.',
          'Secrets never belong in source code, chat messages, or screenshots: 0 secrets in the repo.',
          'Secrets live 24 hours and rotate every 90 days, and immediately after any suspected leak.',
        ],
        formula: 'If a secret is in the repo, treat it as already leaked.',
      },
      {
        heading: 'Application and infrastructure defense',
        body: 'Application security starts with treating input as hostile: parameterized queries stop injection, escaping stops XSS, and CSRF tokens stop forged requests. Least privilege bounds the damage when an account is compromised, network segmentation adds layers an attacker must cross, and the routine work, scanning dependencies, patching quickly, collecting logs, and keeping a written incident runbook, is what turns a secure design into a system that stays secure.',
        bullets: [
          'Parameterized queries: 100%. SQL built from input: 0. Validation helps, but it is a second layer, not the fix.',
          'Escape output so text is never interpreted as code, mark session cookies HttpOnly, and check an unpredictable CSRF token on state-changing forms.',
          'Servers live in private subnets with no public address; the database accepts connections only from the application servers, on one port. Public database ports: 0.',
          'Critical patches land within 48 hours; dependencies are scanned for known vulnerabilities on every build.',
          'When something goes wrong, follow the runbook: contain the damage, find the cause, fix it, and write down what changed so it does not happen twice.',
        ],
        formula: 'Treat every input as hostile until proven otherwise.',
      },
    ],
    relatedLessons: ['l32', 'l33', 'l34'],
  },
];
