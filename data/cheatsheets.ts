/*
 * Cheatsheet library: twelve concise references for the studio.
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
  {
    id: 'load-balancing',
    title: 'Load Balancing',
    category: 'Scaling',
    summary:
      'How a front door spreads requests across servers: the strategies, the health checks, and the failure modes.',
    difficulty: 'Intermediate',
    readMin: 6,
    sections: [
      {
        heading: 'What a load balancer does',
        body: 'A load balancer sits in front of a pool of servers and hands each incoming request to one of them, so no single server carries the whole load. It is the one place where TLS ends, where rates can be limited, and where traffic can be watched. The balancer itself must be redundant, or it becomes the single point of failure it was meant to remove.',
        bullets: [
          'One front door, many servers behind it.',
          'A single load balancer with no standby is a single point of failure.',
        ],
      },
      {
        heading: 'Round robin',
        body: 'Round robin cycles through the servers in order: the first request goes to server one, the next to server two, and so on. It is simple and needs no state, and it is fair when servers are equal and requests cost about the same. It is unfair when servers differ in speed or when request costs vary widely, because it cannot see how busy each server already is.',
        bullets: [
          'Fair when servers are equal and requests cost the same.',
          'Blind to real load: a slow server gets the same share as a fast one.',
        ],
      },
      {
        heading: 'Least connections',
        body: 'Least connections sends each new request to the server with the fewest requests still running. It tracks real load, so it spreads work evenly when requests take very different amounts of time. It needs the balancer to know how many requests each server is handling, which is a small amount of state to keep.',
        bullets: [
          'Best when request costs vary a lot.',
          'Needs live connection counts per server.',
        ],
      },
      {
        heading: 'Hash routing',
        body: 'Hash routing sends the same key, usually a user id or an IP address, to the same server every time. That keeps a user\u2019s requests on one server, which helps when a server holds something per user. The cost is uneven load: a popular key can pile work onto one server, and adding or removing a server moves keys around.',
        bullets: [
          'Same key, same server: useful for per-user state.',
          'A hot key can overload one server while the others idle.',
        ],
      },
      {
        heading: 'Health checks',
        body: 'A health check is a small probe the balancer sends on a schedule, asking each server whether it is still able to serve. A server that stops answering leaves the pool, and returns when it answers again. Without health checks, a dead server keeps receiving requests and every one of them fails.',
        bullets: [
          'Check the real path, not just that the machine answers a ping.',
          'A server that fails its checks leaves the pool automatically.',
        ],
      },
      {
        heading: 'Layer 4 vs layer 7',
        body: 'A layer 4 balancer works on connections: it forwards TCP traffic without looking inside it, which is fast and simple. A layer 7 balancer works on requests: it can route by URL path or header, end TLS, and reject bad requests, at the cost of more work per request. Most web systems use layer 7 at the edge and layer 4 where raw speed matters.',
        bullets: [
          'Layer 4: fast, connection-level, blind to the request.',
          'Layer 7: request-level routing, TLS termination, and smarter rules.',
        ],
      },
    ],
    relatedLessons: ['l5', 'l6', 'l7', 'l8'],
  },
  {
    id: 'cap-theorem',
    title: 'CAP Theorem',
    category: 'Data & Storage',
    summary:
      'Consistency, availability, and partition tolerance: what the theorem really says, and how real systems choose.',
    difficulty: 'Advanced',
    readMin: 6,
    sections: [
      {
        heading: 'The three properties',
        body: 'Consistency means every read sees the latest write. Availability means every request gets an answer, even if it is not the latest. Partition tolerance means the system keeps working when the network splits and parts cannot talk to each other. A partition is not a rare disaster: networks drop packets and machines lose contact in normal operation, so partition tolerance is not optional.',
        bullets: [
          'Consistency: every read sees the latest write.',
          'Availability: every request gets an answer.',
          'Partition tolerance: the system works when the network splits.',
        ],
      },
      {
        heading: 'What the theorem actually says',
        body: 'The theorem says that during a partition, a system must choose between consistency and availability: it cannot have both at once. When the network is healthy, it can have both. The common version, "pick two of three", misleads: partition tolerance is a fact of distributed life, and the real choice is made during a partition, not in advance.',
        formula: 'During a partition: choose consistency or availability. When the network is healthy: have both.',
      },
      {
        heading: 'Choosing consistency',
        body: 'A CP system stops answering, or answers with an error, rather than risk a stale answer during a partition. Money movement, stock counts, and seat reservations usually choose consistency: a wrong answer is worse than no answer. The cost is that some requests fail while the partition lasts.',
        bullets: [
          'Wrong answers are worse than no answers for money and stock.',
          'Some requests fail during a partition, by design.',
        ],
      },
      {
        heading: 'Choosing availability',
        body: 'An AP system keeps answering during a partition, accepting that different copies may disagree for a while. A like count, a feed, or a product review can be slightly stale without harm. The system converges afterwards, when the partition heals and the copies catch up.',
        bullets: [
          'Every request gets an answer, even a slightly stale one.',
          'Copies converge when the partition heals.',
        ],
      },
      {
        heading: 'Eventual consistency',
        body: 'Eventual consistency is the AP promise: if writes stop, every copy will eventually hold the same value. The window of disagreement is bounded by replication lag, which is the time a write takes to reach the furthest copy. The design must say, per read, whether stale is acceptable: a user reading their own new post needs a fresh read, while a feed can tolerate a short delay.',
        bullets: [
          'The stale window is bounded by replication lag.',
          'Decide per read, not per system, whether stale is acceptable.',
        ],
      },
      {
        heading: 'The practical takeaway',
        body: 'Do not ask which of CAP a system "is". Ask what it does during a partition, and for which data. Most real systems are mixed: the payment path chooses consistency, the feed chooses availability, and both run in the same product. The per-read decision, not a single global choice, is what makes the design honest.',
        bullets: [
          'Money and stock: consistency. Feeds and likes: availability.',
          'The choice is per read and per write, not per system.',
        ],
      },
    ],
    relatedLessons: ['l11', 'l27', 'l30', 'l31'],
  },
  {
    id: 'message-queues',
    title: 'Message Queues',
    category: 'Communication',
    summary:
      'Decoupling with a durable middle: producers, consumers, delivery promises, and the dead-letter queue.',
    difficulty: 'Intermediate',
    readMin: 6,
    sections: [
      {
        heading: 'The shape',
        body: 'A queue sits between a producer and a consumer. The producer drops a message in and moves on; the consumer picks it up when it is ready. Neither side waits for the other, and neither side knows the other exists. The queue absorbs bursts: when producers outrun consumers, the messages wait in line instead of being dropped.',
        bullets: [
          'Producers never wait for consumers.',
          'Bursts wait in the queue instead of dropping requests.',
        ],
      },
      {
        heading: 'Delivery promises',
        body: 'At-most-once delivery may lose a message. At-least-once delivery may deliver it twice, and is the common choice: the consumer acknowledges each message, and the queue redelivers anything unacknowledged. Exactly-once delivery is a promise the queue alone cannot keep, since a crash between handling and acknowledging looks the same as a lost message. The honest design is at-least-once plus an idempotent consumer.',
        bullets: [
          'At-least-once is the practical default.',
          'Exactly-once needs the consumer to be idempotent.',
        ],
        formula: 'At-least-once delivery plus an idempotent consumer behaves like exactly-once.',
      },
      {
        heading: 'Acknowledgements and retries',
        body: 'A consumer acknowledges a message only after handling it. If the consumer crashes before acknowledging, the message returns to the queue and another consumer tries it. Retries use backoff, so a failing message does not hammer the consumer in a tight loop, and a retry limit stops a poison message from retrying forever.',
        bullets: [
          'Acknowledge after handling, never before.',
          'Backoff between retries; a limit on how many.',
        ],
      },
      {
        heading: 'The dead-letter queue',
        body: 'A message that fails its retry limit moves to the dead-letter queue, where it waits for a human to look at it. Without a dead-letter queue, a poison message either retries forever or is silently dropped. The dead-letter queue is the difference between a message that is lost and a message that is waiting to be understood.',
        bullets: [
          'Failed messages go to the dead-letter queue, not to oblivion.',
          'Someone must actually read the dead-letter queue.',
        ],
      },
      {
        heading: 'Ordering',
        body: 'A queue with one consumer delivers in order. With many consumers, ordering is only guaranteed within a partition or a key: messages sharing a key go to the same partition and the same consumer, in order. Ordering across keys is not promised, and a design that needs global order from a parallel queue is fighting the tool.',
        bullets: [
          'Order is per key or per partition, not global.',
          'One consumer: in order. Many consumers: order per key only.',
        ],
      },
      {
        heading: 'When not to use a queue',
        body: 'A queue is the wrong tool when the caller needs an immediate answer, when the data must be queried, or when the work is really a scheduled job. A queue is also not a database: messages are consumed and gone, and the queue has no query language. Use it to decouple and to absorb bursts, not to store state.',
        bullets: [
          'Need an answer now? Call directly, do not queue.',
          'Need to query it? That is a database, not a queue.',
        ],
      },
    ],
    relatedLessons: ['l22', 'l23', 'l24'],
  },
  {
    id: 'api-design',
    title: 'API Design',
    category: 'Foundations',
    summary:
      'Resources, verbs, status codes, and the rules that keep an API safe to retry and easy to evolve.',
    difficulty: 'Beginner',
    readMin: 6,
    sections: [
      {
        heading: 'Resources, not actions',
        body: 'A REST API names things, not actions: /orders/42 is a resource, and the verb says what to do with it. GET reads, POST creates, PUT replaces, PATCH updates part, DELETE removes. An endpoint shaped like /getOrder or /deleteUser is a remote procedure call wearing a REST costume, and it loses the shared meaning the verbs carry.',
        bullets: [
          'Name the thing in the URL; put the action in the verb.',
          'One resource, one URL: the same order is always /orders/42.',
        ],
      },
      {
        heading: 'Verbs and safety',
        body: 'GET, PUT, and DELETE are idempotent: sending the same request twice has the same effect as sending it once, so they are safe to retry after a network failure. POST is not idempotent: sending it twice can create two things. A client that retries a POST needs an idempotency key, so the server recognises the retry as the same request.',
        bullets: [
          'GET, PUT, DELETE: safe to retry.',
          'POST: needs an idempotency key before a client retries it.',
        ],
        formula: 'Idempotent verbs are safe to retry; POST needs an idempotency key.',
      },
      {
        heading: 'Status codes',
        body: 'Status codes report the outcome in a form every client understands: 2xx for success, 3xx for redirects, 4xx when the client asked for something wrong, 5xx when the server failed. A 200 response with an error hidden in the body breaks every client that trusts the code. Pick the code that matches the outcome, and put the detail in the body.',
        bullets: [
          '200 OK, 201 Created, 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 429 Too Many Requests, 500 Server Error.',
          'Never return 200 for an error.',
        ],
      },
      {
        heading: 'Pagination',
        body: 'A list endpoint never returns everything at once. Offset pagination (page 2 of 10) is simple but shifts when new items arrive, so a reader can see the same item twice or miss one. Cursor pagination (give me the next page after this item) stays stable as the list grows, which is why feeds and timelines use it.',
        bullets: [
          'Offset pages shift as items arrive; cursor pages stay stable.',
          'Always cap the page size on the server, never trust the client to ask small.',
        ],
      },
      {
        heading: 'Versioning',
        body: 'An API is a promise, and changing it breaks every client that trusted the old shape. Version in the URL or a header, keep the old version working while clients migrate, and add fields rather than renaming them. A breaking change is a new version, not a quiet edit.',
        bullets: [
          'Add fields; do not rename or remove them in place.',
          'A breaking change is a new version, announced in advance.',
        ],
      },
      {
        heading: 'Errors that help',
        body: 'An error response should say what went wrong and what the caller can do about it: a stable error code, a human sentence, and, for rate limits, a Retry-After hint. The caller should be able to fix the request from the response alone, without opening a support ticket or guessing.',
        bullets: [
          'A stable error code, a human sentence, and the next step.',
          'Rate-limited? Say so, and say when to retry.',
        ],
      },
    ],
    relatedLessons: ['l20', 'l26'],
  },
  {
    id: 'observability',
    title: 'Observability',
    category: 'Shipping',
    summary:
      'Metrics, logs, and traces: the three signals that tell you something is wrong, what happened, and where.',
    difficulty: 'Intermediate',
    readMin: 6,
    sections: [
      {
        heading: 'Metrics: numbers over time',
        body: 'A metric is a number measured over time: request rate, error rate, latency, queue depth, CPU. Metrics answer "is something wrong, and how bad is it" at a glance, and they are cheap to keep for months. Their weakness is averages: a healthy average can hide a slow tail, so watch percentiles (p50, p95, p99) beside the mean.',
        bullets: [
          'Rates, errors, durations, saturation: the numbers that describe health.',
          'Watch p95 and p99, not just the average.',
        ],
      },
      {
        heading: 'Logs: what happened',
        body: 'A log is a timestamped record of an event: a request arrived, a payment failed, a worker restarted. Logs answer "what happened" with detail that numbers cannot carry, but they cost storage and are hard to search when every service logs everything at debug level. Log the events that explain a decision, at a level that stays readable in production.',
        bullets: [
          'Log decisions and failures, not every heartbeat.',
          'Structured logs (fields, not free text) are searchable; free text is not.',
        ],
      },
      {
        heading: 'Traces: where it went wrong',
        body: 'A trace follows one request across services as a chain of spans, each with a name, a start time, and a duration. When a request is slow, the trace shows which span took the time, which no aggregate metric can do. Tracing needs one request id carried across every service call, and sampling, since tracing every request is expensive.',
        bullets: [
          'One request id, carried across every service.',
          'Sample the traces: keep all the errors, a share of the rest.',
        ],
      },
      {
        heading: 'The four golden signals',
        body: 'Four signals cover most of what a service needs to watch: latency (how long requests take), traffic (how many arrive), errors (how many fail), and saturation (how full the system is). If all four are healthy, the service is healthy. If one moves, it names the kind of problem before anyone opens a dashboard.',
        bullets: [
          'Latency, traffic, errors, saturation.',
          'Alert on these four before adding anything else.',
        ],
      },
      {
        heading: 'Alerting on symptoms',
        body: 'Alert on what users feel, not on what the machines feel. A CPU alert pages a human for a number that may not matter; a latency or error-rate alert pages for a real problem. Every alert needs a runbook: what to check first and what to do. An alert nobody acts on teaches the team to ignore alerts, which is worse than having none.',
        bullets: [
          'Page for symptoms (latency, errors), not for causes (CPU).',
          'Every alert needs a runbook, or it will be ignored.',
        ],
      },
      {
        heading: 'Little\u2019s Law in production',
        body: 'Little\u2019s Law, L = \u03bbW, is the quickest sanity check in observability: the average number of requests in the system equals the arrival rate times the average time in the system. If the arrival rate and the time in system are both known, the queue depth is predicted, and a depth far above the prediction means something is stuck.',
        formula: 'L = \u03bbW: items in system = arrival rate x time in system.',
      },
    ],
    relatedLessons: ['l2', 'l36'],
  },
  {
    id: 'cloud-architecture',
    title: 'Cloud Architecture',
    category: 'Architecture',
    summary:
      'The building blocks of a cloud deployment: regions, networks, managed services, and the habits that keep them honest.',
    difficulty: 'Intermediate',
    readMin: 6,
    sections: [
      {
        heading: 'Regions and availability zones',
        body: 'A region is a geographic area with several availability zones: separate buildings with separate power and networks, a short distance apart. Deploying across zones means one building\u2019s failure does not take the system down. Deploying across regions protects against a whole region failing, at the cost of data that must be copied across a distance.',
        bullets: [
          'Zones protect against one building failing; regions protect against a whole area failing.',
          'Data copied across regions arrives late: cross-region reads can be stale.',
        ],
      },
      {
        heading: 'Networks: public and private',
        body: 'Servers that serve users live in public subnets; databases and internal services live in private subnets with no public address. A load balancer is the front door, and a NAT gateway lets private servers reach the internet for updates without being reachable from it. The rule is simple: nothing that holds data has a public address.',
        bullets: [
          'Public subnets: load balancers only.',
          'Private subnets: app servers and databases, no public address.',
        ],
      },
      {
        heading: 'Managed services vs self-hosted',
        body: 'A managed database, queue, or cache is operated by the provider: backups, patching, and failover are included, and the cost is a higher bill and less control. Self-hosting gives control and a lower bill, and hands you the pager for every failure. The honest choice weighs the team\u2019s operating capacity, not just the price.',
        bullets: [
          'Managed: the provider carries the pager.',
          'Self-hosted: you carry it, and you keep the control.',
        ],
      },
      {
        heading: 'Serverless',
        body: 'Serverless functions run only when called, and scale to zero when idle, so there is no server to keep warm and no bill for idle time. They fit event-driven work and bursty traffic. They fit badly when a call must stay warm, when start-up time matters, or when the work runs long: cold starts and time limits are real constraints, not footnotes.',
        bullets: [
          'Scales to zero, bills per call: good for bursty, event-driven work.',
          'Cold starts and time limits rule it out for always-on or long work.',
        ],
      },
      {
        heading: 'Stateless services, stateful stores',
        body: 'Cloud deployments work best when the compute is stateless and the state lives in managed stores: a database for records, a cache for hot reads, object storage for files, a queue for work. Any server can be replaced, any zone can fail, and the state survives because it never lived in the servers.',
        bullets: [
          'Servers are replaceable; stores are durable.',
          'Session state lives in a shared store, never in server memory.',
        ],
      },
      {
        heading: 'The habits that keep it honest',
        body: 'Cloud architecture fails quietly: an open storage bucket, a key in a repository, a backup nobody tested. The habits that stop it are boring and regular: least-privilege access, secrets in a manager, backups that are restored on a schedule, and infrastructure written as code so the deployment can be reviewed like any other change.',
        bullets: [
          'Least privilege for every service account.',
          'Backups are tested by restoring them, not by assuming they work.',
        ],
      },
    ],
    relatedLessons: ['l5', 'l7', 'l27', 'l28', 'l35'],
  },
];
