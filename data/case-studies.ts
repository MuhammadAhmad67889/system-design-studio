/*
 * Case study library: two full worked designs — a URL shortener and
 * a chat application.
 *
 * These are educational design exercises written for this app, not
 * descriptions of any real company’s architecture. All traffic and
 * storage numbers are assumptions made for the exercise.
 */

import type { CaseStudy, DiagramConfig } from '@/lib/types';
import { newCaseStudies, newCaseStudyDiagrams } from '@/data/case-studies-new';

export const caseStudies: CaseStudy[] = [
  {
    id: 'url-shortener',
    title: 'Design a URL Shortener',
    difficulty: 'Intermediate',
    estMin: 20,
    problem:
      'Design a service like the well-known URL shorteners: a user pastes a long URL and gets back a short link, and anyone who opens the short link is redirected to the original. This is an educational design exercise, not a description of any real company’s architecture. The interesting parts are not the redirect itself: they are generating short codes that never collide, serving far more reads than writes, and keeping the service fast at internet scale. All numbers below are assumptions chosen for this exercise, not measurements from a real system.',
    requirements: [
      'Shorten a long URL into a short link, for example https://sho.rt/aB3x9Q',
      'Redirect a short link to its original URL with a fast HTTP redirect',
      'Short codes must be unique: two different URLs may share a code only if the same URL is shortened twice',
      'Support custom aliases when a user picks their own short code',
      'Let link owners see basic click statistics: total clicks and clicks over time',
      'Links can expire or be deleted by their owner',
      'The service must stay available and fast under far more reads than writes',
      'Do not serve malicious or illegal destinations: check new URLs against a blocklist',
    ],
    estimates: [
      {
        label: 'New short URLs per day',
        value: '5M',
        note: 'Assumption for this exercise: most users share links they already have, so creation is the smaller flow.',
      },
      {
        label: 'Redirects per day',
        value: '500M',
        note: 'Assumption: each short link is opened many times, so reads dominate the system.',
      },
      {
        label: 'Read-to-write ratio',
        value: '~100:1',
        note: '500M redirects a day against 5M new URLs a day: roughly 100 reads for every write.',
      },
      {
        label: 'Average redirects per second',
        value: '~5,800/sec',
        note: '500M redirects divided by 86,400 seconds in a day.',
      },
      {
        label: 'Peak redirects per second',
        value: '~11,600/sec',
        note: 'Assumption: peak traffic runs about twice the daily average.',
      },
      {
        label: 'Storage for 5 years',
        value: '~4.5 TB',
        note: 'Assumption: each stored URL record is about 500 bytes; 5M a day is about 2.5 GB a day, or about 4.5 TB over 5 years.',
      },
    ],
    apis: [
      {
        method: 'POST',
        path: '/shorten',
        desc: 'Accepts a long URL (and an optional custom alias) and returns the short link. Returns the existing code if the same URL was already shortened.',
      },
      {
        method: 'GET',
        path: '/{code}',
        desc: 'Looks up the code and redirects to the original URL with a 302 (or 301 for permanent links). The hottest path in the system, so it must avoid slow work.',
      },
      {
        method: 'DELETE',
        path: '/urls/{code}',
        desc: 'Deletes a short link owned by the caller. The code is retired and future visits return a 404.',
      },
      {
        method: 'GET',
        path: '/stats/{code}',
        desc: 'Returns click statistics for a link: total clicks and a breakdown over time, for the link owner.',
      },
    ],
    dataModel: [
      'One row per short link: short code, original URL, owner id, creation time, expiry time, and click count.',
      'The short code is the primary key: lookups are a single key fetch, never a scan.',
      'Short codes use base62, digits, lowercase, and uppercase letters, so a 7-character code gives 62^7, or about 3.5 trillion, possible values.',
      'Two ways to make a code: hash the URL and take the first characters, or take a global counter and encode it in base62. A counter guarantees uniqueness; a hash needs a collision check and a retry.',
      'A counter avoids collisions but needs a single source of numbers; a hash is stateless but can collide, so the design checks the database and retries with a salt on collision.',
      'Click events are written separately from the link table: counting clicks in the same row would make every redirect a write to a hot row.',
    ],
    architecture: [
      'A load balancer spreads traffic across stateless app servers, so any server can handle any request and servers can be added or removed freely.',
      'A cache sits in front of the database on the read path: the hottest short links live in memory, so most redirects never touch the database.',
      'The primary database stores every short link and is replicated to read replicas for the stats and admin reads that can tolerate slight delay.',
      'A distributed counter service hands out unique numbers for base62 encoding, so code generation never depends on one machine’s local counter.',
      'Click events go to a message queue first and are counted asynchronously, keeping the redirect path fast and letting analytics lag slightly behind.',
      'A blocklist service checks new URLs at creation time, not at redirect time, so the hot path stays a single cache lookup.',
      'Static assets and the landing page are served from a CDN, leaving the app servers to do only shortening and redirecting.',
    ],
    tradeoffs: [
      {
        choice: 'Counter-based codes vs hash-based codes',
        pro: 'A counter encoded in base62 never collides, so creation is a single insert.',
        con: 'The counter is a shared dependency: it must stay available and ordered, or creation stalls.',
      },
      {
        choice: 'Cache the hot links vs read the database every time',
        pro: 'Caching makes redirects a fast memory lookup and protects the database from the read load.',
        con: 'A deleted or expired link can linger in the cache, so expiry and deletion need explicit cache invalidation.',
      },
      {
        choice: '301 permanent vs 302 temporary redirects',
        pro: 'A 301 lets browsers cache the redirect, cutting repeat traffic to the service.',
        con: 'A cached 301 cannot be revoked easily if the destination changes, so 302 is safer for links that may move.',
      },
      {
        choice: 'Count clicks synchronously vs via a queue',
        pro: 'Queueing keeps the redirect path to one lookup and absorbs click spikes without slowing redirects.',
        con: 'Statistics lag behind reality by seconds, and a lost queue message loses a click.',
      },
    ],
    bottlenecks: [
      'The redirect read path: 500M reads a day must be served mostly from cache, or the database becomes the bottleneck.',
      'The counter service for code generation: every new URL needs a unique number, so the counter must be fast and highly available.',
      'The click-counting pipeline: counting every redirect synchronously would turn a read-heavy system into a write-heavy one.',
      'Cache invalidation on delete and expiry: a stale cache entry can keep serving a link the owner already removed.',
    ],
    nonFunctionalRequirements: [
      { category: 'Performance', items: ['A redirect completes in well under 100 ms from the cache', 'Shortening a URL completes in under a second'] },
      { category: 'Availability', items: ['Redirects keep working when the click-counting pipeline lags', 'The service stays up when one app server fails'] },
      { category: 'Correctness', items: ['Two different URLs never share a short code', 'A deleted link stops redirecting once its cache entry is gone'] },
    ],
    failureScenarios: [
      { scenario: 'The counter service is down', impact: 'No new short links can be created, since codes need unique numbers.', mitigation: 'Redirects keep working from the cache and database; creation waits in a queue and resumes when the counter returns.' },
      { scenario: 'The cache fails', impact: 'Every redirect reaches the database, and the read load jumps a hundredfold.', mitigation: 'Reads fall back to the database with a short rebuild window, and the cache warms from the hottest links first.' },
      { scenario: 'A link goes viral', impact: 'One short code receives a flood of redirects.', mitigation: 'The cache absorbs the flood, since the hot link lives in memory and the database sees only misses.' },
    ],
    scalingStrategies: [
      { trigger: 'Redirects double', approach: 'Add cache capacity, since the redirect path is a cache lookup; the database load barely moves.' },
      { trigger: 'New links double', approach: 'Add counter capacity and app servers; creation is a small share of the traffic, so it scales cheaply.' },
      { trigger: 'Click analytics grow', approach: 'Add queue consumers, since counting is asynchronous and can lag behind the redirect.' },
    ],
    costConsiderations: [
      { driver: 'Cache', tradeoff: 'A larger cache holds more hot links and protects the database, but every cached link costs memory whether it is clicked or not.' },
      { driver: 'Storage', tradeoff: 'Keeping every link forever costs storage every day; deleting expired links saves storage but loses their history.' },
      { driver: 'Click counting', tradeoff: 'Counting every click costs queue and storage work that grows with reads; sampling clicks would cost less but lose accuracy.' },
    ],
  },
  {
    id: 'chat-application',
    title: 'Design a Chat Application',
    difficulty: 'Advanced',
    estMin: 20,
    problem:
      'Design a real-time chat service: a message sent from one phone should appear on another in well under a second. It must support one-to-one and group chats, show who is online, keep a full history, and deliver messages to people who are offline when they return. This is an educational design exercise, not a description of any real company’s architecture. The interesting parts are not sending a message: they are ordering, never losing a message, holding a million open connections, and fanning one message out to a hundred thousand group members. All numbers below are assumptions chosen for this exercise, not measurements from a real system.',
    requirements: [
      'Send a message from one user and deliver it to another in well under a second',
      'Support one-to-one chats and group chats',
      'Show who is online (presence) and read receipts and typing indicators',
      'Keep a full message history that can be read back in order',
      'Deliver messages to people who are offline when they return',
      'Messages in a conversation must appear in the order they were sent',
      'Never lose a message, even when a phone drops off the network mid-send',
      'Media (photos and files) must be shareable without bloating the message store',
    ],
    estimates: [
      {
        label: 'Daily users',
        value: '5M',
        note: 'Assumption for this exercise: the working size of the service.',
      },
      {
        label: 'Messages per day',
        value: '100M',
        note: 'Assumption: 5M daily users sending 20 messages each on average.',
      },
      {
        label: 'Average messages per second',
        value: '~1,160/sec',
        note: '100M messages divided by 86,400 seconds in a day.',
      },
      {
        label: 'Peak messages per second',
        value: '~3,500/sec',
        note: 'Assumption: evening peaks run about three times the daily average.',
      },
      {
        label: 'Concurrent connections',
        value: '1M',
        note: 'Assumption: around a million users hold an open connection at once, so the system tracks a million live sockets, not just a million requests.',
      },
      {
        label: 'Stored message size',
        value: '~250 bytes',
        note: 'Assumption: the stored row for one short text message.',
      },
      {
        label: 'History storage per day',
        value: '25 GB',
        note: '100M messages a day at about 250 bytes each is 25 GB a day.',
      },
      {
        label: 'History storage per year',
        value: '~9 TB',
        note: '25 GB a day over 365 days is about 9 TB of history a year.',
      },
    ],
    apis: [
      {
        method: 'WS',
        path: '/ws',
        desc: 'One persistent WebSocket per user. Send frames travel over the open connection, and the server answers with the stored sequence number for each message.',
      },
      {
        method: 'GET',
        path: '/conversations/{id}/messages',
        desc: 'Pages through a conversation’s history by sequence number, so a client catching up reads messages in order.',
      },
      {
        method: 'GET',
        path: '/users/{id}/presence',
        desc: 'Returns whether a user is online, from the presence service. A user counts as online only while their gateway keeps reporting heartbeats.',
      },
    ],
    dataModel: [
      'One row per message: conversation id, sequence number, sender, text, and timestamp.',
      'Messages are partitioned by conversation, so one conversation’s history sits together and can be read in order.',
      'The sequence number is the ordering truth: clients sort by it, not by timestamps, which can disagree across phones.',
      'One writer per conversation hands out sequence numbers, which is what makes ordering simple: two writers would need to agree on the order first.',
      'Read receipts are separate lightweight events, not messages, so marking a chat read never disturbs the ordering of the conversation itself.',
      'Media is never stored in the message table: photos and files go to object storage, and the message carries only a reference.',
      'Offline messages wait in an inbox queue per user and are pushed when they reconnect, then the client pages back through history by sequence number.',
    ],
    architecture: [
      'Gateway servers hold one long-lived WebSocket connection per user and keep a table of who is connected where.',
      'Consistent hashing decides which gateway owns each user, so a message for one user always lands on the same gateway and reconnects find the same place.',
      'Store-then-forward: a message is stored before it is delivered, so nothing is lost if the recipient is offline or a gateway fails.',
      'When a message arrives, the gateway publishes it to a message queue, and the services that own the recipients’ connections pick it up and push it down their sockets.',
      'Presence is a separate service: gateways report heartbeats, and a user counts as online only while their gateway keeps reporting.',
      'Large groups are fanned out in chunks by worker services, not by the sender’s gateway, so one message to 100,000 members does not stall the sender.',
      'Connection state lives in a shared store, not in gateway memory alone, so a failed gateway’s users can reconnect elsewhere.',
    ],
    tradeoffs: [
      {
        choice: 'Store-then-forward vs deliver first, store later',
        pro: 'Storing first means a message is never lost, and offline users catch up from the same store.',
        con: 'Delivery waits on the write, so a slow store delays every message.',
      },
      {
        choice: 'Consistent hashing vs any gateway can serve any user',
        pro: 'A message for one user always lands on the gateway holding their socket, with no lookup across gateways.',
        con: 'Adding or removing gateways moves some users, and those users must reconnect.',
      },
      {
        choice: 'Presence in memory, slightly stale vs exact presence',
        pro: 'A million heartbeats every 30 seconds stay cheap when presence is kept in memory and allowed to be slightly stale.',
        con: 'Presence can show someone online a minute after they left.',
      },
      {
        choice: 'Chunked fan-out by workers vs the sender’s gateway fans out',
        pro: 'A group of 100,000 members does not stall the sender’s gateway or the sender’s own delivery.',
        con: 'Delivery to the last members lags behind the first, and workers add a moving part.',
      },
    ],
    bottlenecks: [
      'Group fan-out: a message to a group of 100,000 members must be delivered 100,000 times.',
      'Presence writes: a million heartbeats every 30 seconds is a steady drumbeat of writes.',
      'Gateway failure: a million open connections must reconnect elsewhere when a gateway goes down.',
      'Hot conversations: one very active conversation concentrates writes on one partition.',
    ],
    nonFunctionalRequirements: [
      { category: 'Latency', items: ['A message reaches an online recipient in well under a second', 'History pages load in order without gaps'] },
      { category: 'Reliability', items: ['No message is lost, even when the recipient is offline', 'A message is never delivered twice'] },
      { category: 'Availability', items: ['Sending keeps working when presence is down', 'Reading history keeps working when fan-out lags'] },
    ],
    failureScenarios: [
      { scenario: 'A gateway fails', impact: 'A million open connections drop at once.', mitigation: 'Users reconnect to another gateway, and missed messages arrive from the stored history by sequence number.' },
      { scenario: 'The message store is slow', impact: 'Store-then-forward makes every send wait on the write.', mitigation: 'Sends queue up behind the write instead of being dropped, and delivery catches up when the store recovers.' },
      { scenario: 'A group suddenly grows to 100,000 members', impact: 'Fan-out for each message grows a hundredfold.', mitigation: 'Chunked fan-out by workers absorbs the growth, so the sender\u2019s gateway never sees the full load.' },
    ],
    scalingStrategies: [
      { trigger: 'Messages per day double', approach: 'Add gateway and worker capacity; conversations are independent, so the work splits by conversation.' },
      { trigger: 'Concurrent connections double', approach: 'Add gateways and shard connection state, so no gateway tracks everyone.' },
      { trigger: 'History storage doubles', approach: 'Partition history by conversation and archive old conversations to colder storage.' },
    ],
    costConsiderations: [
      { driver: 'Connections', tradeoff: 'Holding a socket per user costs memory on the gateways; the alternative, polling, would cost far more requests.' },
      { driver: 'History storage', tradeoff: 'Keeping full history forever costs storage every day; trimming old history saves storage but loses the record.' },
      { driver: 'Fan-out work', tradeoff: 'Delivering one message to 100,000 members costs far more than delivering it once; chunking spreads the work but does not remove it.' },
    ],
  },
  ...newCaseStudies,
];

/*
 * One architecture diagram per case study, drawn with the same
 * renderer as the lesson simulations. Each config is data only:
 * nodes, edges, and a caption that also works as the diagram’s
 * text alternative. The numbers in sublabels are the study’s own
 * exercise assumptions, not measurements.
 */
export const caseStudyDiagrams: Record<string, DiagramConfig> = {
  ...newCaseStudyDiagrams,
  'url-shortener': {
    nodes: [
      { id: 'user', kind: 'user', label: 'Users', x: 20, y: 150, status: 'healthy' },
      { id: 'lb', kind: 'lb', label: 'Load Balancer', x: 190, y: 150, status: 'healthy' },
      { id: 'server', kind: 'server', label: 'App Servers', sublabel: 'Stateless', x: 360, y: 150, status: 'healthy' },
      { id: 'cache', kind: 'cache', label: 'Cache', sublabel: 'Hot links', x: 530, y: 40, status: 'healthy' },
      { id: 'db', kind: 'db', label: 'Database', sublabel: 'All short links', x: 530, y: 250, status: 'healthy' },
    ],
    edges: [
      { from: 'user', to: 'lb', label: 'GET /{code}' },
      { from: 'lb', to: 'server' },
      { from: 'server', to: 'cache', label: 'Lookup' },
      { from: 'server', to: 'db', label: 'On a miss' },
    ],
    activeNodeIds: ['user', 'lb', 'server', 'cache', 'db'],
    activeEdgeIds: ['user->lb', 'lb->server', 'server->cache', 'server->db'],
    caption:
      'A redirect travels from a user through the load balancer and app servers, hitting the cache first and the database on a miss.',
  },
  'chat-application': {
    nodes: [
      { id: 'user', kind: 'user', label: 'Users', sublabel: '1M connected', x: 20, y: 150, status: 'healthy' },
      { id: 'gateway', kind: 'gateway', label: 'Gateways', sublabel: 'WebSockets', x: 190, y: 150, status: 'healthy' },
      { id: 'queue', kind: 'queue', label: 'Message Queue', x: 360, y: 60, status: 'healthy' },
      { id: 'db', kind: 'db', label: 'Messages', sublabel: 'By conversation', x: 360, y: 240, status: 'healthy' },
      { id: 'presence', kind: 'service', label: 'Presence', sublabel: 'Heartbeats', x: 530, y: 60, status: 'healthy' },
      { id: 'workers', kind: 'service', label: 'Fan-out Workers', sublabel: 'Chunked delivery', x: 530, y: 240, status: 'healthy' },
    ],
    edges: [
      { from: 'user', to: 'gateway', label: 'WebSocket' },
      { from: 'gateway', to: 'queue', label: 'Publish' },
      { from: 'gateway', to: 'db', label: 'Store first' },
      { from: 'gateway', to: 'presence', label: 'Heartbeats' },
      { from: 'queue', to: 'workers', label: 'Deliver' },
    ],
    activeNodeIds: ['user', 'gateway', 'queue', 'db', 'presence', 'workers'],
    activeEdgeIds: ['user->gateway', 'gateway->queue', 'gateway->db', 'gateway->presence', 'queue->workers'],
    caption:
      'Gateways hold one WebSocket per user; messages are stored first, then a queue carries them to the fan-out workers that push them to recipients.',
  },
};
