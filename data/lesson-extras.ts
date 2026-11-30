/*
 * Phase 6 lesson extras: the second layer of teaching on top of the
 * 40 lessons, written lesson by lesson. Each entry adds, in plain
 * language: what the idea is in simple terms, the same idea in
 * technical terms, its advantages and disadvantages, the mistakes
 * people commonly make with it, one knowledge check, and one
 * practical exercise. Nothing here is boilerplate copied across
 * lessons: every entry is written for its own lesson. A lesson
 * shows only the sections it carries; the merge in lib/content.ts
 * leaves any missing field off the page.
 *
 * No em dashes in rendered copy, following the project convention.
 */

import type { Lesson } from '@/lib/types';

/** Extra teaching content per lesson id. Fields are all optional on Lesson. */
export const lessonExtras: Record<string, Partial<Lesson>> = {
  l1: {
    simpleExplanation:
      'A request is a question your browser sends across the internet, and the answer comes back the same way. Each stop on the trip adds a little time, so a slow page is usually one slow stop, not a slow internet.',
    technicalExplanation:
      'A request traverses DNS resolution, a TCP handshake, a TLS handshake, the HTTP request and response, and rendering. Each hop contributes latency, and the total is the sum of the hops, so the slowest hop dominates the user-visible time.',
    advantages: [
      'Tracing the journey turns a vague "the site is slow" into a named hop to fix.',
      'Each hop can be measured separately, so you optimise with evidence instead of guesses.',
      'The same path applies to every web request, so the mental model transfers to any system.',
    ],
    disadvantages: [
      'The full journey has many hops, and fixing one only helps if it was the slow one.',
      'Some hops, like DNS and TLS, are partly outside your control.',
      'A fast path on your own machine can hide a slow path for users far away.',
    ],
    commonMistakes: [
      'Blaming the database when the slow hop is actually DNS or TLS.',
      'Measuring only from one location and assuming every user sees the same latency.',
      'Adding a cache before knowing which hop the cache would actually shorten.',
    ],
    knowledgeCheck: {
      question: 'A page takes 900 ms to load. DNS takes 20 ms, the TLS handshake 150 ms, the server 600 ms, and rendering 130 ms. Which hop should you fix first?',
      options: [
        'DNS, because it happens first',
        'The server, because it is the largest share of the total',
        'Rendering, because the user sees it last',
        'TLS, because it is the hardest to understand',
      ],
      answerIndex: 1,
      explanation:
        'The server takes 600 ms of the 900 ms total, so it dominates the time. Fixing DNS would save at most 20 ms.',
    },
    practicalExercise: {
      title: 'Trace one real request',
      task: 'Open your browser developer tools, load any page, and write down each hop of one request with its time.',
      steps: [
        'Open the Network tab and reload the page.',
        'Pick the first document request and read its timing breakdown.',
        'List DNS, connection, TLS, waiting, and receiving times, and name the slowest hop.',
      ],
      successCriteria:
        'You have a written list of the hops with times, and you can name the slowest one.',
    },
  },
  l2: {
    simpleExplanation:
      'Latency is how long one request waits. Throughput is how many requests finish each second. When the queue is empty they look independent, but once requests start waiting in line, slow latency drags throughput down with it.',
    technicalExplanation:
      'Little\u2019s Law, L = \u03bbW, ties the three together: the average number in the system equals the arrival rate times the average time in the system. Utilization \u03c1 = \u03bbS rises toward 1 as load approaches capacity, and queueing delay grows steeply near saturation.',
    advantages: [
      'Little\u2019s Law lets you check any three of arrival rate, time in system, and items in flight from the fourth.',
      'Utilization gives one number that predicts when a queue is about to form.',
      'The model works for servers, queues, and whole systems, not just one component.',
    ],
    disadvantages: [
      'Averages hide tails: a good average latency can still mean slow requests for some users.',
      'The law describes steady state, not a sudden spike.',
      'Service time is hard to measure cleanly when one request does many different things.',
    ],
    commonMistakes: [
      'Quoting average latency while ignoring p95 or p99, where the pain actually lives.',
      'Running a server at 100 percent utilization and wondering why the queue never drains.',
      'Adding servers to fix latency when the real problem is a slow database query.',
    ],
    knowledgeCheck: {
      question: 'Requests arrive at 10 per second and each spends 0.5 seconds in the system on average. By Little\u2019s Law, how many requests are in the system on average?',
      options: ['2', '5', '10', '20'],
      answerIndex: 1,
      explanation: 'L = \u03bbW = 10 x 0.5 = 5 requests in the system on average.',
    },
    practicalExercise: {
      title: 'Measure Little\u2019s Law on the Playground',
      task: 'Use the lesson\u2019s Little\u2019s Law widget to check that L = \u03bbW holds for three different arrival rates.',
      steps: [
        'Set the arrival rate to 8 requests per second and time in system to 0.25 seconds.',
        'Read the requests in flight, then double the arrival rate and read it again.',
        'Write down the three pairs of inputs and results and check each against \u03bb x W.',
      ],
      successCriteria:
        'Three input pairs are written down and each result equals arrival rate times time in system.',
    },
  },
  l3: {
    simpleExplanation:
      'Napkin math is sizing a system with round numbers before you build it. You do not need the exact answer, you need to know whether the system handles a thousand requests a second or a million.',
    technicalExplanation:
      'Back-of-the-envelope estimation uses powers of ten and a few anchor numbers (86,400 seconds a day, about 30 days a month, 1 KB roughly 1,000 bytes) to turn daily users and per-user activity into requests per second, bandwidth, and storage.',
    advantages: [
      'A two-minute estimate can rule out an architecture before a week of building does.',
      'Round numbers make the arithmetic easy enough to do in an interview or a design review.',
      'The estimate exposes which input matters most, so you know what to measure first.',
    ],
    disadvantages: [
      'An estimate is only as good as its assumptions, and a wrong assumption scales the error.',
      'Averages hide peaks: a system sized for the average fails at the peak.',
      'Round numbers can give false confidence if nobody checks them against real data.',
    ],
    commonMistakes: [
      'Forgetting the peak multiplier and sizing for average traffic.',
      'Mixing up bits and bytes, or KB and KiB, and landing a factor of 8 or 1,024 out.',
      'Estimating storage for one day and forgetting retention multiplies it.',
    ],
    knowledgeCheck: {
      question: 'A service has 1 million daily users who each make 10 requests a day. About how many requests per second is that on average?',
      options: ['About 10 per second', 'About 116 per second', 'About 1,160 per second', 'About 10,000 per second'],
      answerIndex: 1,
      explanation:
        '10 million requests a day divided by 86,400 seconds is about 116 requests per second.',
    },
    practicalExercise: {
      title: 'Estimate a service you use',
      task: 'Pick a service you use daily and estimate its requests per second and storage per year on a napkin.',
      steps: [
        'Write down your assumptions: daily users, requests per user per day, bytes per request.',
        'Compute requests per day, average requests per second, and storage per year.',
        'Circle the assumption that would change the answer most if it were wrong.',
      ],
      successCriteria:
        'You have written assumptions and three computed numbers, with the riskiest assumption circled.',
    },
  },
  l4: {
    simpleExplanation:
      'Traffic rarely grows in a straight line. It creeps along, then bends upward fast. The systems that survive are the ones planned for the bend, not for the straight line.',
    technicalExplanation:
      'Growth compounds: a steady percentage increase is exponential, so load doubles on a fixed schedule. Capacity planning must project the compounding curve and leave headroom for the doubling points, because linear extrapolation underestimates every future peak.',
    advantages: [
      'Thinking in doublings makes long-term capacity a simple question: how many doublings can we absorb?',
      'A growth model turns "we will scale later" into a dated plan with trigger points.',
      'It forces the question of what breaks first as load doubles, which is the real design question.',
    ],
    disadvantages: [
      'Growth forecasts are guesses, and exponential guesses go wrong fast in either direction.',
      'Planning for growth nobody reaches wastes money on idle capacity.',
      'The bend is easy to see in hindsight and hard to date in advance.',
    ],
    commonMistakes: [
      'Extrapolating the last month in a straight line and being surprised by the bend.',
      'Sizing for today\u2019s traffic with no trigger for when to add capacity.',
      'Assuming growth will slow down just because the plan needs it to.',
    ],
    knowledgeCheck: {
      question: 'Traffic grows 10 percent a month. Roughly how long until it doubles?',
      options: ['About 2 months', 'About 4 months', 'About 7 months', 'About 12 months'],
      answerIndex: 2,
      explanation:
        'At 10 percent a month, doubling takes about 7 months (the rule of 72: 72 / 10 is about 7).',
    },
    practicalExercise: {
      title: 'Plot the bend',
      task: 'Take a starting load of 100 requests per second growing 10 percent a month, and list the load at 0, 7, 14, and 21 months.',
      steps: [
        'Write the load at month 0: 100 requests per second.',
        'Multiply by about 2 for each 7 months of doubling time.',
        'Note which month the load first passes 1,000 requests per second.',
      ],
      successCriteria:
        'You have four dated load figures and the month the load passes 1,000 requests per second.',
    },
  },
  l5: {
    simpleExplanation:
      'When one server is not enough you have two moves: buy a bigger machine, or add more machines. A bigger machine is simple and hits a ceiling. More machines have no ceiling but need a way to share the work.',
    technicalExplanation:
      'Vertical scaling increases one node\u2019s CPU, memory, or disk, bounded by the largest available machine and a single point of failure. Horizontal scaling adds stateless nodes behind a load balancer, which removes the ceiling but requires shared state to live outside the nodes.',
    advantages: [
      'Vertical scaling needs no code changes: the same program runs on a bigger box.',
      'Horizontal scaling removes the single-machine ceiling and survives one node failing.',
      'Horizontal scaling lets capacity grow and shrink with demand instead of in big jumps.',
    ],
    disadvantages: [
      'Vertical scaling stops at the biggest machine you can buy, and that machine is a single point of failure.',
      'Horizontal scaling needs stateless services, shared state, and a load balancer to work.',
      'More machines mean more things to deploy, monitor, and keep consistent.',
    ],
    commonMistakes: [
      'Scaling vertically forever and discovering the ceiling during an outage.',
      'Adding servers to a stateful service and watching users lose their sessions.',
      'Forgetting the database: ten app servers still share one database.',
    ],
    knowledgeCheck: {
      question: 'A stateful service keeps each user\u2019s session in the memory of the server that served them. What breaks first when you add a second server behind a load balancer?',
      options: [
        'The database runs out of disk',
        'Users lose their session when the balancer sends them to the other server',
        'The load balancer runs out of CPU',
        'Nothing breaks, sessions are shared automatically',
      ],
      answerIndex: 1,
      explanation:
        'Session state lives in one server\u2019s memory, so a request routed to the other server finds no session.',
    },
    practicalExercise: {
      title: 'Decide vertical or horizontal',
      task: 'For a service at 80 percent CPU on one server, write a one-paragraph case for each scaling direction and pick one.',
      steps: [
        'Write what vertical scaling buys and what it risks for this service.',
        'Write what horizontal scaling needs first (statelessness, shared state, balancer).',
        'Pick one direction and name the first concrete step.',
      ],
      successCriteria:
        'You have two short cases, a chosen direction, and a named first step.',
    },
  },
  l6: {
    simpleExplanation:
      'A load balancer is the front door: it takes every incoming request and hands it to one of several servers, so no single server carries the whole load.',
    technicalExplanation:
      'A load balancer distributes requests across a pool using a strategy: round robin cycles through servers, least connections picks the least busy, and hash routing sends the same key to the same server. Health checks remove failed servers from the pool, and the balancer itself must be redundant or it becomes the single point of failure.',
    advantages: [
      'Load spreads across servers, so capacity grows by adding machines.',
      'A failed server leaves the pool automatically, so users rarely notice.',
      'The balancer is one place to end TLS, limit rates, and watch traffic.',
    ],
    disadvantages: [
      'The balancer itself can fail, so it needs a redundant pair.',
      'A bad strategy can pile work on one server while others sit idle.',
      'Sticky sessions tie users to one server and weaken the whole point of balancing.',
    ],
    commonMistakes: [
      'Using round robin when servers have very different speeds or request costs.',
      'Forgetting health checks, so dead servers keep receiving requests.',
      'Running one load balancer with no standby and calling the system highly available.',
    ],
    knowledgeCheck: {
      question: 'Three servers handle requests that take very different amounts of time. Which strategy spreads the work most evenly?',
      options: [
        'Round robin, because it is the simplest',
        'Least connections, because it accounts for requests still running',
        'IP hash, because the same user always reaches the same server',
        'Random, because it needs no state at all',
      ],
      answerIndex: 1,
      explanation:
        'Least connections sends new work to the server with the fewest requests still running, which tracks real load when request costs vary.',
    },
    practicalExercise: {
      title: 'Balance a lopsided pool',
      task: 'In the Design Lab, place one load balancer in front of three servers, then work out what happens when one server is twice as slow as the others.',
      steps: [
        'Draw users, a load balancer, and three servers.',
        'Write which strategy you would pick and why round robin would be unfair here.',
        'Note what a health check should do if the slow server stops answering.',
      ],
      successCriteria:
        'You have a diagram, a named strategy with a reason, and a health-check rule.',
    },
    simulationScenario: 'server-overload',
    simulationBlurb:
      'Open the Playground with the Server Overload scenario: offered load stays above capacity, so you can watch the queue grow and see what the balancer cannot fix on its own.',
  },
  l7: {
    simpleExplanation:
      'A stateless service remembers nothing between requests. Anything it needs to remember lives somewhere else, like a database or a cache, so any server can answer any request.',
    technicalExplanation:
      'Statelessness moves session and shared state out of process memory into external stores (databases, caches, object storage). The service becomes interchangeable, which is what makes horizontal scaling and rolling deploys safe; the cost is a store lookup on the request path.',
    advantages: [
      'Any server can handle any request, so scaling and recovery are simple.',
      'A failed server loses nothing: its replacement starts clean.',
      'Deploys can replace servers one at a time without dropping user sessions.',
    ],
    disadvantages: [
      'Every request may need a store lookup, which adds latency.',
      'The external store becomes a shared dependency every server relies on.',
      'Some work, like a long upload or a game session, still needs state somewhere.',
    ],
    commonMistakes: [
      'Keeping sessions in server memory and calling the service stateless.',
      'Moving state to a database but forgetting that the database is now a single point of failure.',
      'Storing large session blobs and paying for them on every request.',
    ],
    knowledgeCheck: {
      question: 'Where should a stateless service keep a user\u2019s login session?',
      options: [
        'In the memory of the server that logged the user in',
        'In a shared store, like a database or cache, that every server can read',
        'In a file on the load balancer',
        'Nowhere: stateless services cannot have logged-in users',
      ],
      answerIndex: 1,
      explanation:
        'State must live in a shared store outside the service, so any server can read the session for any request.',
    },
    practicalExercise: {
      title: 'Find the hidden state',
      task: 'List everything a small web service you know keeps in memory, and decide where each item should live instead.',
      steps: [
        'Write down three things the service remembers between requests.',
        'For each, name the shared store it should live in.',
        'Mark any item that cannot move, and write why.',
      ],
      successCriteria:
        'You have three items, each with a named store, and any unmovable item has a written reason.',
    },
  },
  l8: {
    simpleExplanation:
      'Auto scaling watches the load and adds servers when it rises, then removes them when it falls, so you pay for the capacity you need and not for the capacity you might need.',
    technicalExplanation:
      'An autoscaler measures a signal (CPU, request rate, or queue depth) against thresholds, with a scale-out delay so a brief spike does not trigger a scale, and a cooldown so it does not flap. New instances take time to start and warm up, so scaling reacts to sustained load, not instant load.',
    advantages: [
      'Capacity follows demand, so a spike is absorbed without a human on call.',
      'Idle capacity is released, so the bill follows real use.',
      'The same policy applies day and night, with no manual intervention.',
    ],
    disadvantages: [
      'New servers take time to start, so a sudden spike still hurts before help arrives.',
      'A bad threshold can scale up and down repeatedly, which is called flapping.',
      'Scaling the app servers does nothing if the database is the bottleneck.',
    ],
    commonMistakes: [
      'Scaling on CPU alone when the real limit is database connections.',
      'Setting the cooldown too short, so the system flaps between sizes.',
      'Forgetting the start-up time and expecting new servers to help instantly.',
    ],
    knowledgeCheck: {
      question: 'Load jumps from normal to ten times normal in one minute. Why might auto scaling still leave users waiting?',
      options: [
        'Because the load balancer stops working during a spike',
        'Because new servers take time to start and warm up',
        'Because auto scaling only works at night',
        'Because the database gets faster under load',
      ],
      answerIndex: 1,
      explanation:
        'Starting a server takes time, and a new server needs to warm its caches before it serves at full speed.',
    },
    practicalExercise: {
      title: 'Write a scaling policy',
      task: 'Write a scale-out and scale-in rule for a service that normally runs 2 servers and peaks at 6.',
      steps: [
        'Pick the signal to watch and the threshold that triggers scale-out.',
        'Pick a cooldown that stops the system scaling up and down every minute.',
        'Name the bottleneck that scaling the servers will not fix.',
      ],
      successCriteria:
        'You have a written scale-out rule, a scale-in rule, a cooldown, and a named bottleneck.',
    },
  },
  l9: {
    simpleExplanation:
      'SQL databases store tidy tables with strict rules. NoSQL databases store looser shapes, like documents or key-value pairs, and trade strict rules for flexible growth. The right pick depends on how you will read the data, not on which is fashionable.',
    technicalExplanation:
      'Relational databases enforce a schema, joins, and ACID transactions, which fit data with clear relationships and strong consistency needs. Document, key-value, wide-column, and graph stores relax the schema or the consistency model to gain flexible writes or horizontal scale, and the access pattern decides which trade fits.',
    advantages: [
      'SQL gives strong consistency, joins, and a query language that answers new questions without new code.',
      'NoSQL fits data whose shape changes often, or whose scale outgrows one machine.',
      'Picking by access pattern keeps the data model close to the way the app actually reads it.',
    ],
    disadvantages: [
      'SQL is harder to split across machines than a key-value store.',
      'NoSQL can force the application to do the joining and consistency work the database used to do.',
      'The wrong pick is expensive to reverse once the data is in place.',
    ],
    commonMistakes: [
      'Choosing NoSQL because it is popular, then re-implementing joins in application code.',
      'Choosing SQL for data that is really a cache or a queue.',
      'Designing the schema before listing the queries the app will actually run.',
    ],
    knowledgeCheck: {
      question: 'An app mostly looks up a user profile by user id, and profiles gain new fields often. Which store fits best?',
      options: [
        'A relational database with a fixed table, because joins are useful',
        'A document store keyed by user id, because profiles are read whole and change shape',
        'A graph database, because users are connected',
        'A queue, because reads should be asynchronous',
      ],
      answerIndex: 1,
      explanation:
        'The read pattern is a whole-profile lookup by id, and the shape changes, which is exactly what a document store fits.',
    },
    practicalExercise: {
      title: 'Pick by access pattern',
      task: 'For a simple blog, list the five queries the app runs most, then pick SQL or a document store and justify it.',
      steps: [
        'List the five most common reads and writes.',
        'Note which queries need joins or transactions.',
        'Pick a store and write two sentences of justification.',
      ],
      successCriteria:
        'You have five listed queries, a chosen store, and a written justification tied to the queries.',
    },
  },
  l10: {
    simpleExplanation:
      'An index is a shortcut: instead of reading every row to find one, the database looks it up in a sorted list and jumps straight to it. The price is paid on every write, which must update the list too.',
    technicalExplanation:
      'A B-tree index orders keys so a lookup costs logarithmic time instead of a full scan, and a composite index serves queries that filter on its leading columns. Each index adds write amplification and storage, so indexes are chosen from the real query pattern, not added for every column.',
    advantages: [
      'A good index turns a full-table scan into a fast lookup.',
      'Composite indexes can answer a whole query without touching the table.',
      'Indexes make sorted reads cheap, since the order is already stored.',
    ],
    disadvantages: [
      'Every index slows writes and uses storage.',
      'An index on the wrong columns is never used and still costs writes.',
      'Too many indexes can make the planner choose badly.',
    ],
    commonMistakes: [
      'Adding an index for every column and wondering why writes got slow.',
      'Indexing a low-cardinality column, like a boolean, and expecting a big win.',
      'Forgetting that a composite index only helps queries that use its first column.',
    ],
    knowledgeCheck: {
      question: 'A query filters on (user_id, created_at) and orders by created_at. Which index helps most?',
      options: [
        'An index on created_at alone',
        'A composite index on (user_id, created_at)',
        'An index on user_id alone',
        'No index: the table is small',
      ],
      answerIndex: 1,
      explanation:
        'The composite index matches both the filter columns in order, so the database can find the rows and read them already sorted.',
    },
    practicalExercise: {
      title: 'Index one slow query',
      task: 'Take a query that scans a table and design the smallest index that fixes it.',
      steps: [
        'Write the query and underline the columns it filters and sorts on.',
        'Design one index, in column order, that serves the filter and the sort.',
        'Write what the index costs: which writes now update it.',
      ],
      successCriteria:
        'You have a query, one index in column order, and a written write cost.',
    },
  },
  l11: {
    simpleExplanation:
      'Replication keeps copies of the database: one primary takes all the writes, and read copies answer the reads. Reads get faster and the system survives a database failure, but the copies can lag a little behind.',
    technicalExplanation:
      'A primary applies writes and streams them to replicas, which serve read traffic and can be promoted on primary failure. Asynchronous replication trades a small lag window for speed; synchronous replication trades speed for zero data loss. Reads from a replica may see slightly stale data.',
    advantages: [
      'Read traffic spreads across replicas, so the primary stops being the read bottleneck.',
      'A replica can be promoted if the primary fails, so the system recovers.',
      'Replicas can serve analytics and reporting without disturbing live traffic.',
    ],
    disadvantages: [
      'Replicas lag behind the primary, so a read can return old data.',
      'Failover is a real procedure: promotion, re-pointing writers, and handling the old primary.',
      'Each replica costs a full copy of the data and the writes to keep it current.',
    ],
    commonMistakes: [
      'Reading your own write from a replica and being surprised it is not there yet.',
      'Assuming failover is automatic when nothing is configured to promote a replica.',
      'Sending writes to a replica, which either fails or silently goes nowhere.',
    ],
    knowledgeCheck: {
      question: 'A user updates their profile, then immediately reloads the page and sees the old profile. What is the most likely cause?',
      options: [
        'The update was never saved',
        'The reload read from a replica that had not received the update yet',
        'The load balancer is broken',
        'The user\u2019s browser cache is empty',
      ],
      answerIndex: 1,
      explanation:
        'With asynchronous replication, a replica can lag behind the primary, so a read right after a write can see the old value.',
    },
    practicalExercise: {
      title: 'Sort reads by freshness',
      task: 'List five reads a social app makes, and decide for each whether it can use a replica or must read the primary.',
      steps: [
        'Write five reads, from a news feed to reading your own new post.',
        'Mark each one "replica is fine" or "needs the primary" with a reason.',
        'Write what a user would see if the wrong choice were made for one of them.',
      ],
      successCriteria:
        'Five reads are sorted with reasons, and one wrong-choice consequence is written down.',
    },
  },
  l12: {
    simpleExplanation:
      'Sharding splits one big table across many machines, each holding a slice. It removes the one-machine ceiling, but some queries now have to ask every machine and combine the answers.',
    technicalExplanation:
      'A shard key decides which shard owns each row; range sharding groups nearby keys, hash sharding spreads keys evenly. Cross-shard queries, joins, and transactions become expensive or impossible, and rebalancing shards when one grows hot is a planned operation, not a free one.',
    advantages: [
      'Writes and storage spread across machines, so one table can outgrow one machine.',
      'Each shard is independent, so a failure affects only its slice.',
      'Shard count can grow as the data grows.',
    ],
    disadvantages: [
      'A query without the shard key must scatter across all shards and gather the results.',
      'Joins across shards and multi-shard transactions are hard or unavailable.',
      'A bad shard key creates a hot shard that carries most of the load.',
    ],
    commonMistakes: [
      'Sharding by a timestamp, so all new writes land on the newest shard.',
      'Sharding before the single database is actually full.',
      'Forgetting that a shard key cannot be changed without moving data.',
    ],
    knowledgeCheck: {
      question: 'A table is sharded by user id. Which query stays cheap?',
      options: [
        'List all users created this week, across every shard',
        'Find one user by their id',
        'Count all rows in the table',
        'Join users with orders across shards',
      ],
      answerIndex: 1,
      explanation:
        'A lookup by the shard key goes straight to the one shard that owns that user; the others must visit every shard.',
    },
    practicalExercise: {
      title: 'Pick a shard key',
      task: 'For a chat app storing messages, choose a shard key and argue for it against one alternative.',
      steps: [
        'List the two most common queries on the messages table.',
        'Pick a shard key that keeps both queries on one shard.',
        'Name one query your key makes expensive, and write why that is acceptable.',
      ],
      successCriteria:
        'You have two queries, a chosen shard key tied to them, and one named expensive query.',
    },
    simulationScenario: 'replication-lag',
    simulationBlurb:
      'Open the Playground with the Replication Lag scenario: database reads get 300 ms slower for a window, which is what a read served from a lagging copy feels like.',
  },
  l13: {
    simpleExplanation:
      'Partitioning is choosing how to cut the data into pieces: by ranges of values, by a hash, or by a list of categories. The cut decides whether the pieces stay even or one piece takes all the load.',
    technicalExplanation:
      'Range partitioning keeps nearby keys together, which helps range scans but concentrates sequential writes. Hash partitioning spreads keys evenly but destroys ordering. List partitioning routes by a category value. The choice is judged by evenness, query locality, and how easy it is to add a new partition.',
    advantages: [
      'A good partition key keeps data even and queries local to one partition.',
      'Old partitions can be archived or dropped without touching live data.',
      'Partitioning is the first step toward sharding when one machine fills up.',
    ],
    disadvantages: [
      'A skewed key makes one partition hot while the others idle.',
      'Range scans across partitions are slow, and hash partitions cannot serve them at all.',
      'Changing the partition key means moving data.',
    ],
    commonMistakes: [
      'Partitioning by a timestamp, so every new write hits the latest partition.',
      'Picking a key with only a few distinct values, so partitions stay uneven.',
      'Partitioning for a query pattern the app does not actually have.',
    ],
    knowledgeCheck: {
      question: 'Orders are partitioned by order date in monthly ranges. What happens to write load?',
      options: [
        'Writes spread evenly across all months',
        'Almost all writes land in the current month\u2019s partition',
        'Writes slow down because ranges are expensive',
        'Reads get faster but writes stop working',
      ],
      answerIndex: 1,
      explanation:
        'New orders always carry the current date, so the current month\u2019s partition takes nearly every write.',
    },
    practicalExercise: {
      title: 'Compare three partition keys',
      task: 'For an orders table, compare range by date, hash by order id, and list by region, and pick one.',
      steps: [
        'Write the two most common queries for orders.',
        'Score each key on evenness and on keeping the queries local.',
        'Pick one key and write its main weakness.',
      ],
      successCriteria:
        'Three keys are scored, one is picked, and its weakness is written down.',
    },
  },
  l14: {
    simpleExplanation:
      'A cache keeps copies of the most-used answers in fast memory, so the next request for the same answer never reaches the database. The fastest database call is the one you never make.',
    technicalExplanation:
      'A cache sits on the read path and serves hits from memory; misses fall through to the database and usually populate the cache. Hit rate decides the win: a 95 percent hit rate means the database sees only 5 percent of reads. Placement (client, CDN, application, database) and eviction policy decide what stays cached.',
    advantages: [
      'Reads get much faster, since memory answers in microseconds.',
      'The database is shielded from the hottest reads.',
      'A cache can absorb a traffic spike that would overwhelm the database.',
    ],
    disadvantages: [
      'Cached data can be stale, so readers may see old values.',
      'A cache adds a component that can fail, fill up, or need warming.',
      'A miss costs more than no cache at all, since the request checks the cache and then the database.',
    ],
    commonMistakes: [
      'Caching everything and letting the cache fill with data nobody reads twice.',
      'Forgetting that a cached value can outlive the data it came from.',
      'Measuring the hit rate on average while one hot key carries all the misses.',
    ],
    knowledgeCheck: {
      question: 'A cache has a 90 percent hit rate and the database handles 100 reads per second. How many reads per second reach the database if the hit rate falls to 50 percent?',
      options: ['100 per second', '200 per second', '500 per second', '1,000 per second'],
      answerIndex: 2,
      explanation:
        'At 90 percent hits, 100 reads per second is the 10 percent that miss, so total reads are 1,000 per second. At 50 percent hits, half of 1,000, or 500 per second, reach the database.',
    },
    practicalExercise: {
      title: 'Find what deserves caching',
      task: 'List five reads a news site makes and decide which three are worth caching, with a lifetime for each.',
      steps: [
        'Write five reads with how often each repeats and how fresh it must be.',
        'Pick the three with the best repeat-to-freshness trade.',
        'Give each a cache lifetime in seconds or minutes, with a reason.',
      ],
      successCriteria:
        'Five reads are listed, three are picked with lifetimes, and each lifetime has a reason.',
    },
    simulationScenario: 'cache-miss',
    simulationBlurb:
      'Open the Playground with the Cache Miss Storm scenario: the hit rate drops to about 0.05 for a window, so you can watch database load climb while the cache stops helping.',
  },
  l15: {
    simpleExplanation:
      'Invalidation is deciding when a cached copy stops being true. Get it wrong and users see old data; get it too eager and the cache never helps at all.',
    technicalExplanation:
      'Write-through updates the cache on every write, write-back delays it, and TTL expiry lets entries die on a timer. Explicit invalidation on write keeps data fresh at the cost of write-path work; a TTL bounds staleness by time. The choice is a trade between freshness, write cost, and complexity.',
    advantages: [
      'Invalidation on write keeps reads fresh without waiting for a timer.',
      'A TTL is simple and bounds how stale any entry can get.',
      'Write-through keeps the cache warm, so reads rarely miss after a write.',
    ],
    disadvantages: [
      'Every invalidation path is a place to forget one, and a forgotten path serves stale data.',
      'Write-through adds work to every write.',
      'A short TTL turns the cache into a decoration that rarely helps.',
    ],
    commonMistakes: [
      'Invalidating the item but forgetting the list pages that contain it.',
      'Setting a TTL of a day on data that changes every minute.',
      'Deleting a record without invalidating its cached copy.',
    ],
    knowledgeCheck: {
      question: 'A product price changes, and the product page still shows the old price an hour later. The cache TTL is 24 hours and nothing invalidates on write. What is the fix?',
      options: [
        'Make the TTL longer',
        'Invalidate the product\u2019s cache entry when its price changes, or shorten the TTL',
        'Add more cache servers',
        'Cache the price in the browser instead',
      ],
      answerIndex: 1,
      explanation:
        'Nothing tells the cache the price changed, so the stale entry lives until its TTL expires. Invalidation on write, or a shorter TTL, ends the staleness.',
    },
    practicalExercise: {
      title: 'Map the invalidation paths',
      task: 'For a product page, list every cached copy of a product and what must happen when its price changes.',
      steps: [
        'List the cached copies: product page, search results, category list, recommendations.',
        'For each, write whether it invalidates on write or expires by TTL.',
        'Name the one most likely to be forgotten.',
      ],
      successCriteria:
        'Four or more cached copies are listed with an invalidation rule each, and the riskiest one is named.',
    },
  },
  l16: {
    simpleExplanation:
      'A cache stampede is what happens when a popular cached value expires and a thousand requests all ask the database for it at once. The database, which was happily idle behind the cache, suddenly faces the full crowd.',
    technicalExplanation:
      'When a hot key expires, every concurrent request misses and issues the same expensive query. Request coalescing (only the first request rebuilds the value while the rest wait), probabilistic early expiry, and a stale-while-revalidate window all spread the rebuild load so the database sees one query instead of a thousand.',
    advantages: [
      'Coalescing turns a thousand identical database queries into one.',
      'Early expiry spreads rebuilds over time instead of stacking them on the expiry instant.',
      'Serving a slightly stale value keeps the site fast while the fresh value is rebuilt.',
    ],
    disadvantages: [
      'Coalescing adds waiting: requests queue behind the one rebuild.',
      'Stale-while-revalidate can serve data that is already out of date.',
      'The fixes add moving parts to a path that used to be a simple lookup.',
    ],
    commonMistakes: [
      'Giving every hot key the same TTL, so they all expire at the same instant.',
      'Letting each miss rebuild the value independently.',
      'Fixing the stampede by removing the cache entirely.',
    ],
    knowledgeCheck: {
      question: 'A homepage fragment is cached for 60 seconds and gets 1,000 requests a second. What happens at the expiry instant without any protection?',
      options: [
        'Nothing: the cache rebuilds itself in the background',
        'About 1,000 requests miss at once and each asks the database for the same fragment',
        'The cache serves the old value forever',
        'Requests slow down by exactly 60 seconds',
      ],
      answerIndex: 1,
      explanation:
        'Every request after expiry misses, and each one issues the same expensive query until the first rebuild lands.',
    },
    practicalExercise: {
      title: 'Design a stampede guard',
      task: 'Pick one of the three guards (coalescing, early expiry, stale-while-revalidate) for a hot homepage fragment and write how it works.',
      steps: [
        'Name the guard and write in two sentences how it changes the expiry instant.',
        'Write what a user sees while the fresh value is being rebuilt.',
        'Write one downside of your chosen guard.',
      ],
      successCriteria:
        'You have a named guard, a description of the expiry instant, the user-visible behaviour, and one downside.',
    },
  },
  l17: {
    simpleExplanation:
      'Consistent hashing is a way to decide which cache server owns each key, so that adding or removing a server moves only a few keys instead of reshuffling everything.',
    technicalExplanation:
      'Keys and nodes are placed on the same hash ring, and each key belongs to the next node clockwise. Adding a node takes over only the keys between it and its predecessor. Virtual nodes (many ring positions per real node) even out the load when node counts are small.',
    advantages: [
      'Adding or removing a node moves only a small share of keys.',
      'No central directory is needed: any node can compute where a key lives.',
      'Virtual nodes smooth out uneven splits.',
    ],
    disadvantages: [
      'The split is only roughly even, especially with few nodes.',
      'A node failure still moves its keys, and the new owner must warm up.',
      'The ring is harder to reason about than a simple list of shards.',
    ],
    commonMistakes: [
      'Using plain modulo hashing and rehashing every key when a node is added.',
      'Skipping virtual nodes and getting a badly uneven split.',
      'Assuming consistent hashing also balances load when keys have wildly different popularity.',
    ],
    knowledgeCheck: {
      question: 'A cache has 4 nodes and you add a fifth using consistent hashing. Roughly how many keys move?',
      options: [
        'Almost all of them',
        'About a quarter of them',
        'About a fifth of them',
        'None of them',
      ],
      answerIndex: 2,
      explanation:
        'The new node takes over roughly one fifth of the ring, so about a fifth of the keys move to it.',
    },
    practicalExercise: {
      title: 'Draw the ring',
      task: 'Draw a hash ring with 3 nodes and 6 keys, then add a fourth node and count the keys that move.',
      steps: [
        'Place 3 nodes and 6 keys on a circle, and assign each key to the next node clockwise.',
        'Add a fourth node between two existing nodes.',
        'Count how many keys change owners and write the fraction.',
      ],
      successCriteria:
        'You have a ring drawing, a count of moved keys, and the fraction they represent.',
    },
  },
  l18: {
    simpleExplanation:
      'Object storage is a giant warehouse for files: photos, videos, backups. You give each file a name and get it back by that name, and the warehouse handles the disks, the copies, and the scale.',
    technicalExplanation:
      'Objects are stored by key in a flat namespace, with metadata attached and no directory tree. The store replicates objects across machines and serves them over HTTP, often through a CDN. It fits blobs and static content; it is a poor fit for data that needs transactions or frequent small updates.',
    advantages: [
      'Storage grows without a practical ceiling, and you pay for what you store.',
      'Objects are durable through replication across machines.',
      'Serving files over HTTP through a CDN keeps the app servers out of the file business.',
    ],
    disadvantages: [
      'There are no transactions or joins: it is not a database.',
      'Listing and searching objects is slow compared with a database query.',
      'Small frequent updates mean rewriting whole objects.',
    ],
    commonMistakes: [
      'Storing user files in the database instead of object storage.',
      'Making every object public by default.',
      'Using object storage as a queue or a database and fighting its semantics.',
    ],
    knowledgeCheck: {
      question: 'Where should the originals of user-uploaded photos live?',
      options: [
        'In the app server\u2019s local disk',
        'In a database column, next to the user row',
        'In object storage, with only a reference stored in the database',
        'In the load balancer\u2019s memory',
      ],
      answerIndex: 2,
      explanation:
        'Object storage holds the files durably at scale, while the database keeps only a small reference to find them.',
    },
    practicalExercise: {
      title: 'Design the upload flow',
      task: 'Sketch the path of a photo from a phone to object storage and back to another user\u2019s screen.',
      steps: [
        'Draw the upload: phone, app server, object storage, database reference.',
        'Draw the read: CDN, object storage, and who serves the file.',
        'Note where a thumbnail is made and where it is stored.',
      ],
      successCriteria:
        'You have an upload path, a read path, and a named thumbnail step.',
    },
  },
  l19: {
    simpleExplanation:
      'Search works backwards: instead of reading every document for a word, an inverted index lists, for each word, which documents contain it. A query becomes a few list lookups.',
    technicalExplanation:
      'An inverted index maps terms to sorted posting lists of document ids, with positions and scores. Tokenization, stemming, and stop-word removal shape what is indexed; ranking (term frequency, field weight, recency) orders the matches. Sharding the index by term or by document spreads the work.',
    advantages: [
      'Keyword search becomes a few list lookups instead of a scan of every document.',
      'Ranking can weigh titles over body text, so the best match surfaces first.',
      'The index updates incrementally as documents change.',
    ],
    disadvantages: [
      'The index is extra storage, often larger than the documents themselves.',
      'Freshness lags: a new document is searchable only after indexing.',
      'Ranking is a judgment call, and a bad one buries good results.',
    ],
    commonMistakes: [
      'Searching with a database LIKE query and calling it search.',
      'Indexing every word, including noise words that bloat the index.',
      'Ranking by date alone and burying the most relevant result.',
    ],
    knowledgeCheck: {
      question: 'Why is an inverted index faster than scanning documents for a word?',
      options: [
        'Because it stores the documents compressed',
        'Because it lists, for each word, exactly which documents contain it',
        'Because it keeps the documents in memory',
        'Because it searches in parallel across disks',
      ],
      answerIndex: 1,
      explanation:
        'The index answers "which documents contain this word" directly, instead of reading every document to check.',
    },
    practicalExercise: {
      title: 'Build a tiny inverted index',
      task: 'Index three short sentences by hand and answer two queries from the index alone.',
      steps: [
        'Write three sentences and list each word with the sentences it appears in.',
        'Answer the query "fast cache" using only your lists.',
        'Answer a query for a word that appears in none of the sentences.',
      ],
      successCriteria:
        'You have a word-to-sentence index and two query answers found from it.',
    },
  },
  l20: {
    simpleExplanation:
      'HTTP and REST are the shared language of web APIs: resources have addresses, verbs say what to do, and status codes say what happened. A consistent API is one a stranger can use without asking you.',
    technicalExplanation:
      'Resources are named by URLs, verbs carry meaning (GET is safe and idempotent, POST creates, PUT replaces, PATCH updates, DELETE removes), and status codes report the outcome (2xx success, 4xx client error, 5xx server error). Versioning, pagination, and idempotency keys make an API safe to evolve and retry.',
    advantages: [
      'A consistent shape means every endpoint works the way the last one did.',
      'Idempotent verbs make retries safe, which is what unreliable networks need.',
      'Status codes let clients react correctly without parsing error text.',
    ],
    disadvantages: [
      'REST fits resource-shaped problems best; some operations strain the shape.',
      'Over-fetching and under-fetching are common when one shape serves many clients.',
      'Versioning is a promise that is easy to make and hard to keep.',
    ],
    commonMistakes: [
      'Using GET for an action that changes data.',
      'Returning 200 with an error hidden in the body.',
      'Breaking an existing field instead of versioning the API.',
    ],
    knowledgeCheck: {
      question: 'A client retries a payment request after a network timeout. What makes the retry safe?',
      options: [
        'Returning 200 for every response',
        'An idempotency key, so the server recognises the retry as the same payment',
        'Using GET instead of POST',
        'Making the client wait longer before retrying',
      ],
      answerIndex: 1,
      explanation:
        'The idempotency key lets the server return the original result instead of charging twice.',
    },
    practicalExercise: {
      title: 'Design three endpoints',
      task: 'Design the API for a small todo list: create, list, and complete a todo, with status codes for each outcome.',
      steps: [
        'Write the method and path for each of the three operations.',
        'Write the status code for success and for a missing todo.',
        'Write how a client safely retries a create after a timeout.',
      ],
      successCriteria:
        'You have three endpoints with methods, paths, status codes, and a retry rule.',
    },
  },
  l21: {
    simpleExplanation:
      'A WebSocket is one open phone line between a browser and a server. Either side can speak at any time, so live updates arrive the moment they happen instead of waiting for the next question.',
    technicalExplanation:
      'A WebSocket starts as an HTTP upgrade, then stays open as a full-duplex channel with small frames in both directions. The server tracks which connections belong to which users, sends heartbeats to detect dead sockets, and must handle reconnects, because connections drop.',
    advantages: [
      'Updates arrive immediately, with no polling delay.',
      'One connection replaces many repeated requests, so overhead stays low.',
      'The server can push, which request-response HTTP cannot do on its own.',
    ],
    disadvantages: [
      'A million open connections is a million sockets to track and keep alive.',
      'Connections drop, so reconnect and missed-message handling is mandatory.',
      'Load balancing gets harder: a user\u2019s socket lives on one server.',
    ],
    commonMistakes: [
      'Polling every second and calling it real time.',
      'Forgetting heartbeats, so dead connections pile up unnoticed.',
      'Assuming a message sent is a message received.',
    ],
    knowledgeCheck: {
      question: 'A chat message is sent over a WebSocket, but the recipient\u2019s phone was offline for a minute. What must the system do for the message to arrive?',
      options: [
        'Nothing: the WebSocket delivers it when the phone returns',
        'Store the message and deliver it on reconnect, since the socket was gone',
        'Send the message again every second until it arrives',
        'Keep the socket open on the dead phone',
      ],
      answerIndex: 1,
      explanation:
        'A closed socket delivers nothing. The message must be stored and pushed when the user reconnects.',
    },
    practicalExercise: {
      title: 'Polling versus sockets',
      task: 'For a live sports score page, compare polling every 5 seconds with a WebSocket, and pick one.',
      steps: [
        'Count the requests polling makes per user per minute.',
        'Write what the WebSocket sends in the same minute when nothing changes.',
        'Pick one and name the case where your pick would be wrong.',
      ],
      successCriteria:
        'You have a request count, a WebSocket comparison, a pick, and a named wrong case.',
    },
  },
  l22: {
    simpleExplanation:
      'A message queue is a waiting line between two parts of a system. One side drops work in, the other picks it up when it is ready, so a slow or busy side never blocks the other.',
    technicalExplanation:
      'Producers enqueue durable messages and consumers process them, usually with at-least-once delivery, acknowledgements, retries, and a dead-letter queue for messages that keep failing. The queue absorbs bursts, decouples deploy schedules, and lets workers scale independently of producers.',
    advantages: [
      'Producers never wait for consumers, so a slow worker cannot stall the front door.',
      'Bursts are absorbed by the queue instead of dropping requests.',
      'Consumers scale on their own, and can be deployed separately.',
    ],
    disadvantages: [
      'Delivery is asynchronous, so results are not immediate.',
      'At-least-once delivery means consumers must handle duplicates.',
      'A queue that grows without bound eventually fills up or falls hopelessly behind.',
    ],
    commonMistakes: [
      'Treating a queue as a database and expecting to query it.',
      'Forgetting idempotency and processing the same message twice with real effects.',
      'Letting a poison message retry forever and block the queue behind it.',
    ],
    knowledgeCheck: {
      question: 'A consumer crashes halfway through handling a payment message, and the queue redelivers it. What must the handler do to stay correct?',
      options: [
        'Process it again, since duplicate payments are fine',
        'Check whether the payment already happened, and skip it if so',
        'Delete the message so it is never retried',
        'Ask the producer to send a different message',
      ],
      answerIndex: 1,
      explanation:
        'At-least-once delivery means duplicates happen. The handler must be idempotent, so a second delivery changes nothing.',
    },
    practicalExercise: {
      title: 'Queue one slow job',
      task: 'Pick a slow job in a web app (sending email, resizing an image) and move it behind a queue on paper.',
      steps: [
        'Write what the request does now, and how long the slow step takes.',
        'Draw producer, queue, and consumer, and name the message contents.',
        'Write what happens when the consumer is down for ten minutes.',
      ],
      successCriteria:
        'You have a before-and-after flow, named message contents, and the down-consumer behaviour.',
    },
    simulationScenario: 'queue-congestion',
    simulationBlurb:
      'Open the Playground with the Queue Congestion scenario: load stays above capacity, so you can watch the queue fill to its cap and requests start dropping.',
  },
  l23: {
    simpleExplanation:
      'In an event-driven system, parts do not ask each other for things. One part announces that something happened, and any part that cares reacts. The announcer never knows who is listening.',
    technicalExplanation:
      'Producers publish events to a broker, and consumers subscribe to the event types they care about. The pattern decouples services in time and in knowledge, supports replay and audit from the event log, and trades immediate consistency for eventual consistency across services.',
    advantages: [
      'Services stay independent: adding a listener never changes the producer.',
      'The event log is a record of everything that happened, useful for audit and replay.',
      'Work fans out naturally: many listeners can react to one event.',
    ],
    disadvantages: [
      'The flow of work is harder to trace than a straight request.',
      'Ordering and duplicates become the consumer\u2019s problem.',
      'Debugging means following events across services, not reading one call stack.',
    ],
    commonMistakes: [
      'Publishing an event and assuming every listener handled it.',
      'Changing an event\u2019s shape without versioning it.',
      'Using events for a request that needs an immediate answer.',
    ],
    knowledgeCheck: {
      question: 'An order service publishes OrderPlaced. A billing service, an email service, and a warehouse service all react. What happens when a fourth service needs the same event?',
      options: [
        'The order service must be rewritten to call it',
        'The new service subscribes to OrderPlaced; the order service does not change',
        'The event must be republished in a new format',
        'The other three services must approve the new subscriber',
      ],
      answerIndex: 1,
      explanation:
        'Publishers do not know their subscribers, so a new subscriber just subscribes. The producer is untouched.',
    },
    practicalExercise: {
      title: 'Turn a call into an event',
      task: 'Take a direct call between two services you know and redraw it as an event with a producer, a broker, and a consumer.',
      steps: [
        'Write the direct call and what the caller waits for.',
        'Name the event and what data it carries.',
        'Write what changes for the caller: does it still wait for an answer?',
      ],
      successCriteria:
        'You have the old call, a named event with its data, and the caller\u2019s new behaviour.',
    },
  },
  l24: {
    simpleExplanation:
      'A timeout is how long you wait before giving up. A retry is trying again after a failure. Both are simple, and both can make a bad situation worse if they are set without thinking.',
    technicalExplanation:
      'Timeouts bound how long a caller waits, so a slow dependency cannot hold a thread forever. Retries help only transient failures, and must use backoff with jitter plus a retry budget, or a struggling service receives many times its normal load from retries alone.',
    advantages: [
      'Timeouts keep one slow dependency from freezing the whole request.',
      'Retries smooth over brief blips like a dropped packet.',
      'A retry budget caps how much extra load retries can add.',
    ],
    disadvantages: [
      'A timeout that is too short fails requests that would have succeeded.',
      'Retries multiply load exactly when the system is already struggling.',
      'Retrying a non-idempotent operation can repeat its side effects.',
    ],
    commonMistakes: [
      'Retrying immediately, in a tight loop, with no backoff.',
      'Retrying a payment or any non-idempotent call without a key.',
      'Setting the timeout longer than the caller\u2019s own timeout, so the caller gives up first anyway.',
    ],
    knowledgeCheck: {
      question: 'A service is overloaded and slow. Clients retry every failed request three times, immediately. What happens to the load?',
      options: [
        'It falls, because retries replace the failed requests',
        'It stays the same',
        'It rises: each failing request becomes up to four requests',
        'It rises only for the first minute',
      ],
      answerIndex: 2,
      explanation:
        'Every failure spawns retries, so the overloaded service receives the original load plus up to three retries per request.',
    },
    practicalExercise: {
      title: 'Write a retry policy',
      task: 'Write a retry policy for calling a payment service, with a timeout, a retry count, and backoff.',
      steps: [
        'Pick a timeout shorter than your own caller\u2019s timeout.',
        'Pick a maximum retry count and a backoff that grows between attempts.',
        'Write which failures are retried and which are not.',
      ],
      successCriteria:
        'You have a timeout, a retry count, a backoff rule, and the retryable versus non-retryable split.',
    },
  },
  l25: {
    simpleExplanation:
      'A circuit breaker watches calls to a service that keeps failing, and after enough failures it stops calling it for a while. Failing fast beats waiting on a service that is already down.',
    technicalExplanation:
      'The breaker has three states: closed (calls pass), open (calls fail immediately without trying), and half-open (a probe call tests recovery). It opens on a failure threshold over a window, stays open for a sleep window, then probes. Fallbacks decide what the user sees while the breaker is open.',
    advantages: [
      'A failing dependency stops consuming threads and time.',
      'Failing fast gives the struggling service room to recover.',
      'The half-open probe detects recovery without flooding the service.',
    ],
    disadvantages: [
      'While open, every call fails, even ones that might have succeeded.',
      'Thresholds need tuning: too eager and the breaker trips on a blip.',
      'A fallback can hide a real outage if nobody watches the breaker state.',
    ],
    commonMistakes: [
      'Putting a breaker on every call and tripping on normal errors.',
      'Forgetting the fallback, so an open breaker is just an error page.',
      'Never alerting on the breaker state, so an open breaker goes unnoticed.',
    ],
    knowledgeCheck: {
      question: 'A dependency fails 9 times out of 10 calls. What should the circuit breaker do?',
      options: [
        'Keep calling it, since 1 in 10 calls succeeds',
        'Open, and fail fast without calling it, until a probe shows recovery',
        'Retry each call three times before giving up',
        'Remove the dependency from the system permanently',
      ],
      answerIndex: 1,
      explanation:
        'With a 90 percent failure rate, calling wastes time and threads. Opening the breaker fails fast and lets the service recover.',
    },
    practicalExercise: {
      title: 'Draw the three states',
      task: 'Draw a circuit breaker\u2019s three states and the transitions between them for a recommendation service.',
      steps: [
        'Draw closed, open, and half-open, with the trigger for each move.',
        'Pick the failure threshold that opens the breaker.',
        'Write what the user sees while the breaker is open.',
      ],
      successCriteria:
        'You have three states, named transitions, a threshold, and the user-visible fallback.',
    },
  },
  l26: {
    simpleExplanation:
      'Rate limiting is a bouncer for your API: each user gets a fair share of requests, and anyone asking too fast is told to slow down before they crowd everyone else out.',
    technicalExplanation:
      'A limiter tracks request counts per key (user, IP, or API key) over a window, using a fixed window, a sliding window, or a token bucket that refills at a steady rate and allows short bursts up to the bucket size. Over-limit requests receive a 429 response, ideally with a Retry-After hint.',
    advantages: [
      'One abusive client cannot take the whole service down.',
      'Fair sharing keeps normal users fast during a spike.',
      'Limits make the cost of abuse visible and enforceable.',
    ],
    disadvantages: [
      'A limit set too low blocks legitimate heavy users.',
      'A shared key, like one office IP, can make many innocent users share one limit.',
      'The limiter itself must be fast and shared across servers, or it becomes the bottleneck.',
    ],
    commonMistakes: [
      'Limiting by IP when many users share one address.',
      'Returning a generic error instead of 429 with a Retry-After header.',
      'Setting one global limit instead of per-user limits.',
    ],
    knowledgeCheck: {
      question: 'An API allows 100 requests per minute per user, using a token bucket. A user makes 100 requests in the first second, then waits. What happens to request 101 in that same minute?',
      options: [
        'It is allowed, because the minute is not over',
        'It is rejected with 429 until tokens refill',
        'It is allowed, because the bucket refills instantly',
        'It is queued and answered a minute later',
      ],
      answerIndex: 1,
      explanation:
        'The bucket is empty after 100 requests, and tokens refill over time. Request 101 is over the limit until enough tokens return.',
    },
    practicalExercise: {
      title: 'Set a fair limit',
      task: 'Pick a rate limit for a public API that normal users never notice and a scraper cannot abuse.',
      steps: [
        'Estimate how many requests a normal user makes per minute.',
        'Pick a limit several times that, and a burst allowance.',
        'Write the response an over-limit user receives.',
      ],
      successCriteria:
        'You have a normal-use estimate, a limit with a burst allowance, and the over-limit response.',
    },
  },
  l27: {
    simpleExplanation:
      'Fault tolerance means the system keeps working when a part breaks. The rule is simple: no single part should be able to take the whole system down.',
    technicalExplanation:
      'Redundancy removes single points of failure: replicated data, multiple servers, and multiple network paths, plus health checks and failover to move work to the healthy copies. Availability is measured in nines, and each extra nine costs roughly ten times the effort of the last.',
    advantages: [
      'One failure becomes an incident, not an outage.',
      'Redundancy also helps maintenance: a copy can be taken down while the others serve.',
      'Failover practice makes real failures boring instead of terrifying.',
    ],
    disadvantages: [
      'Every copy costs money, and copies must be kept in sync.',
      'Failover logic is itself a place where bugs hide.',
      'Redundancy without testing is a hope, not a guarantee.',
    ],
    commonMistakes: [
      'Having two servers but one database, and calling it redundant.',
      'Never testing failover until the day it is needed.',
      'Putting both copies in the same rack, room, or region.',
    ],
    knowledgeCheck: {
      question: 'A system has two app servers, one database, and one load balancer. Where is the single point of failure?',
      options: [
        'The app servers, because there are only two',
        'The database and the load balancer, since each has no copy',
        'There is none: two servers is enough',
        'The users, because they share one internet',
      ],
      answerIndex: 1,
      explanation:
        'The servers are redundant, but the single database and the single load balancer can each take the whole system down alone.',
    },
    practicalExercise: {
      title: 'Find the single points of failure',
      task: 'Draw a small system you know and circle every component whose failure stops the whole system.',
      steps: [
        'Draw the components and their connections.',
        'For each component, ask: if this dies, does anything still serve users?',
        'Circle the single points of failure and name the cheapest fix for one of them.',
      ],
      successCriteria:
        'You have a diagram, circled single points of failure, and one named fix.',
    },
  },
  l28: {
    simpleExplanation:
      'A monolith is one big program that does everything. Microservices split it into many small programs that talk to each other. The split buys independence and costs simplicity.',
    technicalExplanation:
      'A monolith deploys as one unit with in-process calls, shared transactions, and one codebase to reason about. Microservices give each service its own deploy, data store, and team, at the cost of network calls, distributed transactions, observability, and operational overhead. A modular monolith sits between: clear module boundaries inside one deployable.',
    advantages: [
      'Microservices let teams deploy and scale independently.',
      'A monolith is simpler to build, test, deploy, and debug.',
      'A modular monolith keeps the simplicity while making a later split possible.',
    ],
    disadvantages: [
      'Microservices turn a function call into a network call, with latency and failure modes.',
      'A monolith can grow into a tangle where every change touches everything.',
      'Microservices need serious operational maturity: tracing, versioning, and deployment pipelines.',
    ],
    commonMistakes: [
      'Splitting into microservices before the module boundaries are clear.',
      'Splitting by team org chart instead of by business capability.',
      'Sharing one database across services and keeping all the coupling.',
    ],
    knowledgeCheck: {
      question: 'A startup with three engineers is choosing between a monolith and ten microservices. What is the honest advice?',
      options: [
        'Ten microservices, because that is what large companies do',
        'A monolith (or modular monolith), because three engineers cannot operate ten services well',
        'Ten microservices, because deploys become easier immediately',
        'A monolith, because microservices are never the right answer',
      ],
      answerIndex: 1,
      explanation:
        'Microservices cost operational effort per service. A small team gets more done with one deployable and clear module boundaries.',
    },
    practicalExercise: {
      title: 'Split or keep whole',
      task: 'Take a monolith with users, orders, and payments, and decide where the module boundaries would go if it ever split.',
      steps: [
        'List what each part owns and what it needs from the others.',
        'Draw the boundaries where the fewest calls cross.',
        'Write the first sign that would tell you the split is actually needed.',
      ],
      successCriteria:
        'You have three modules, a boundary drawing, and a named trigger for splitting.',
    },
  },
  l29: {
    simpleExplanation:
      'An API gateway is the single front door for many services: it routes, checks who you are, and limits how fast you can ask. Service discovery is how services find each other as they come and go.',
    technicalExplanation:
      'The gateway terminates TLS, authenticates, rate limits, and routes by path to services behind it. Service discovery keeps a registry of healthy instances (client-side lookup or server-side routing), so callers do not hardcode addresses that change on every deploy.',
    advantages: [
      'One front door means one place for auth, limits, and routing rules.',
      'Services can move and scale without clients noticing.',
      'Cross-cutting concerns leave the services and live in the gateway.',
    ],
    disadvantages: [
      'The gateway is a choke point: if it fails, everything behind it is unreachable.',
      'Too much logic in the gateway turns it into a monolith of its own.',
      'Service discovery adds a registry that must itself stay accurate and available.',
    ],
    commonMistakes: [
      'Putting business logic in the gateway instead of the services.',
      'Hardcoding service addresses and skipping discovery.',
      'Running one gateway with no standby.',
    ],
    knowledgeCheck: {
      question: 'A service moves to a new address after every deploy. How should its callers find it?',
      options: [
        'By reading a config file that someone updates by hand',
        'Through service discovery: a registry of healthy instances',
        'By guessing the new address from the old one',
        'By calling the load balancer\u2019s address directly',
      ],
      answerIndex: 1,
      explanation:
        'A registry tracks healthy instances as they change, so callers always get a current address.',
    },
    practicalExercise: {
      title: 'Route three services',
      task: 'Design gateway routes for users, orders, and payments services, and write the auth rule for each.',
      steps: [
        'Write the path prefix that routes to each service.',
        'Write which routes need a logged-in user and which need an admin.',
        'Write what the gateway returns for an unknown path.',
      ],
      successCriteria:
        'You have three routes with auth rules and the unknown-path behaviour.',
    },
  },
  l30: {
    simpleExplanation:
      'A saga is a story told in steps: each service does its part and, if a later step fails, earlier steps are undone by compensating actions. There is no single transaction holding everything together.',
    technicalExplanation:
      'A distributed transaction across services is impractical, so a saga coordinates a sequence of local transactions, each with a compensating action that undoes it. Choreography lets services react to events; orchestration puts one coordinator in charge. Compensations must be idempotent, since they may run more than once.',
    advantages: [
      'Each service keeps its own data and its own transactions.',
      'The system keeps moving even when one step is slow.',
      'Compensations give a defined way back when a later step fails.',
    ],
    disadvantages: [
      'There is no atomic all-or-nothing: other readers can see partial progress.',
      'Every step needs a compensating action, and some actions cannot be undone cleanly.',
      'Debugging a saga means following steps across services.',
    ],
    commonMistakes: [
      'Forgetting the compensating action for one step.',
      'Assuming a saga step runs exactly once.',
      'Using a saga where one database transaction would have done.',
    ],
    knowledgeCheck: {
      question: 'In an order saga, payment succeeds but the warehouse step fails. What should happen?',
      options: [
        'Nothing: the payment stands and the order stays half done',
        'A compensating action refunds the payment',
        'The warehouse step retries forever',
        'The order is deleted without refunding',
      ],
      answerIndex: 1,
      explanation:
        'The saga undoes the earlier step with its compensating action, so the payment is refunded and the order ends cleanly.',
    },
    practicalExercise: {
      title: 'Write a saga for booking a trip',
      task: 'Write the steps and compensations for booking a flight, a hotel, and a car.',
      steps: [
        'List the three steps in order.',
        'Write the compensating action for each step.',
        'Write what a user sees if the hotel step fails after the flight is booked.',
      ],
      successCriteria:
        'You have three steps, three compensations, and the user-visible outcome of a mid-saga failure.',
    },
  },
  l31: {
    simpleExplanation:
      'Eventual consistency means a change reaches every copy, but not instantly. For a little while, different readers can see different values, and the system promises they will agree soon.',
    technicalExplanation:
      'When writes propagate asynchronously, replicas converge over time rather than at write time. The window of disagreement is bounded by replication lag. Some data (a like count) tolerates it; some (a bank balance) does not. The design must say, per read, whether stale is acceptable.',
    advantages: [
      'Writes stay fast, since they do not wait for every copy.',
      'The system stays available during a partition, since each side keeps serving.',
      'Most reads tolerate a small delay, so the trade is often invisible.',
    ],
    disadvantages: [
      'Two readers can see different values for the same thing.',
      'A user can read their own write and not see it.',
      'Reasoning about "soon" is harder than reasoning about "now".',
    ],
    commonMistakes: [
      'Treating every read as if it were strongly consistent.',
      'Showing a user their own new post from a replica that has not caught up.',
      'Assuming "eventually" has a deadline when nothing enforces one.',
    ],
    knowledgeCheck: {
      question: 'A user posts a comment and immediately reloads the page, but the comment is missing. The system is eventually consistent. What happened?',
      options: [
        'The comment was lost',
        'The reload read from a copy that had not received the comment yet',
        'The user was logged out',
        'The comment was rejected by a moderator',
      ],
      answerIndex: 1,
      explanation:
        'The write reached the primary but had not yet propagated to the copy that served the reload.',
    },
    practicalExercise: {
      title: 'Sort reads by consistency',
      task: 'List five reads in a shopping app and mark each "stale is fine" or "must be fresh", with a reason.',
      steps: [
        'Write five reads, from a product price to a cart total.',
        'Mark each one and give a one-line reason.',
        'For one "must be fresh" read, write how the design guarantees freshness.',
      ],
      successCriteria:
        'Five reads are sorted with reasons, and one freshness guarantee is written down.',
    },
  },
  l32: {
    simpleExplanation:
      'Authentication proves who you are. Authorization proves what you are allowed to do. They are two different jobs, and mixing them up is how the wrong person gets the right access.',
    technicalExplanation:
      'Authentication verifies identity (passwords, tokens, OAuth flows, sessions), while authorization checks permissions against a policy (roles, or finer-grained rules). Sessions and JWTs carry identity claims; the server must validate them on every request, never trust the client\u2019s word about its own permissions.',
    advantages: [
      'Separating the two jobs makes each one easier to get right and to audit.',
      'Centralised auth means one place to fix a login bug, not one per service.',
      'Least privilege limits the damage when any one account is compromised.',
    ],
    disadvantages: [
      'Every request pays for a permission check.',
      'Roles can grow into a tangle that nobody dares to change.',
      'A stolen token is as good as the password until it expires or is revoked.',
    ],
    commonMistakes: [
      'Checking permission on the client and trusting it on the server.',
      'Using one role for everything and calling it least privilege.',
      'Storing passwords in plain text or with a fast hash.',
    ],
    knowledgeCheck: {
      question: 'A logged-in user edits the URL to open another user\u2019s settings page, and the server shows it. What failed?',
      options: [
        'Authentication: the user was not logged in',
        'Authorization: the server never checked whether this user may see that page',
        'Encryption: the page was not encrypted',
        'Nothing failed: the URL is public',
      ],
      answerIndex: 1,
      explanation:
        'The user proved who they are, but the server never checked whether they are allowed to see another user\u2019s settings.',
    },
    practicalExercise: {
      title: 'Write the permission rules',
      task: 'Write the authorization rules for a blog: reader, author, and admin, over posts and comments.',
      steps: [
        'List what each role can do to a post and to a comment.',
        'Write the rule for editing a post someone else wrote.',
        'Write where the check runs: client, server, or both, and why.',
      ],
      successCriteria:
        'You have three roles with permissions, an edit rule, and the check location with a reason.',
    },
  },
  l33: {
    simpleExplanation:
      'Encryption scrambles data so only someone with the key can read it. Secrets management is keeping those keys, and the passwords and tokens, somewhere safe instead of in the code.',
    technicalExplanation:
      'Data is encrypted in transit with TLS and at rest with a symmetric cipher; keys are held in a secrets manager or KMS, rotated on a schedule, and never committed to a repository. Passwords are stored as slow hashes with a salt. Access to secrets is itself permissioned and logged.',
    advantages: [
      'A stolen disk or database dump is useless without the keys.',
      'TLS protects data from anyone listening on the network.',
      'Centralised secrets make rotation possible without redeploying everything.',
    ],
    disadvantages: [
      'Encryption adds CPU cost and operational complexity.',
      'Key management is a new single point of failure if done badly.',
      'Lost keys can mean lost data, permanently.',
    ],
    commonMistakes: [
      'Committing a secret to a repository, even once, since history keeps it.',
      'Using a fast hash like MD5 for passwords.',
      'Encrypting data and then storing the key next to it.',
    ],
    knowledgeCheck: {
      question: 'A database backup is stolen. The data was encrypted at rest and the keys were kept in a separate secrets manager. What can the thief read?',
      options: [
        'Everything, since they have the backup',
        'Nothing useful, without the keys that live elsewhere',
        'Only the passwords, since those are hashed',
        'Only the data created after the last rotation',
      ],
      answerIndex: 1,
      explanation:
        'Encryption at rest is only as good as key separation. With the keys elsewhere, the stolen ciphertext cannot be read.',
    },
    practicalExercise: {
      title: 'Audit the secrets',
      task: 'List every secret a small app needs, and decide where each one lives and who can read it.',
      steps: [
        'List the secrets: database password, API keys, session signing key, TLS key.',
        'For each, write where it is stored today and where it should be stored.',
        'Write what happens when one secret leaks: what rotates, and what breaks.',
      ],
      successCriteria:
        'You have four or more secrets with a storage decision each, and a leak response for one.',
    },
  },
  l34: {
    simpleExplanation:
      'Application and infrastructure security is the boring checklist that stops the interesting breaches: patch the dependencies, lock the doors, log the attempts, and assume someone is already trying.',
    technicalExplanation:
      'Defense in depth layers controls: input validation and parameterized queries against injection, a WAF and rate limiting at the edge, least-privilege IAM, network segmentation, patched dependencies, and audit logging. No single layer is perfect; the layers overlap so one failure does not open the whole system.',
    advantages: [
      'Layers overlap, so a single missed control is not a breach.',
      'Boring controls (patching, validation, least privilege) stop most real attacks.',
      'Logs turn a breach into something you can detect and reconstruct.',
    ],
    disadvantages: [
      'Every control costs time and can slow legitimate work.',
      'Security work is mostly invisible until it fails.',
      'A checklist can become a ritual that nobody questions.',
    ],
    commonMistakes: [
      'Trusting user input and building queries from strings.',
      'Leaving an admin panel or database port open to the internet.',
      'Patching the app but never the dependencies it runs on.',
    ],
    knowledgeCheck: {
      question: 'A login form builds its query by pasting the username straight into SQL. What attack does this invite?',
      options: [
        'A denial-of-service attack',
        'SQL injection: a crafted username can change what the query does',
        'A phishing attack on the user',
        'A man-in-the-middle attack on the network',
      ],
      answerIndex: 1,
      explanation:
        'Untrusted input pasted into SQL can alter the query itself. Parameterized queries keep input as data, never as code.',
    },
    practicalExercise: {
      title: 'Run a security checklist',
      task: 'Take a small app and check it against five controls: injection, auth, open ports, patching, and logging.',
      steps: [
        'For each control, write whether the app passes, fails, or you cannot tell.',
        'Pick the worst failure and write the fix.',
        'Write how you would know if the control failed again later.',
      ],
      successCriteria:
        'Five controls are checked, the worst failure has a written fix, and a detection method is named.',
    },
  },
  l35: {
    simpleExplanation:
      'CI/CD is a pipeline that tests every change and ships it the same way every time. The goal is boring releases: small, frequent, and reversible.',
    technicalExplanation:
      'Continuous integration runs tests and checks on every commit; continuous delivery packages the result so it can be deployed at any time. Deployments roll out gradually (canary or blue-green), health checks gate the rollout, and a rollback path returns to the last good version when a check fails.',
    advantages: [
      'Small frequent releases are easier to review and easier to roll back.',
      'Automated tests catch regressions before users do.',
      'The same pipeline every time removes "it worked on my machine".',
    ],
    disadvantages: [
      'A pipeline is itself a system to maintain.',
      'Flaky tests teach the team to ignore failures.',
      'Fast deploys can ship a bad change to everyone quickly.',
    ],
    commonMistakes: [
      'Deploying straight to production with no staging or canary step.',
      'Skipping tests when the deadline is tight.',
      'Having no rollback plan, so a bad deploy stays live while someone figures out a fix.',
    ],
    knowledgeCheck: {
      question: 'A deploy ships a bug that breaks checkout. What should the pipeline have made easy?',
      options: [
        'Shipping the next feature faster',
        'Rolling back to the last good version',
        'Deleting the test suite so the deploy passes',
        'Emailing every user about the bug',
      ],
      answerIndex: 1,
      explanation:
        'A fast rollback to the last known-good version limits the damage while the bug is fixed properly.',
    },
    practicalExercise: {
      title: 'Design a deploy pipeline',
      task: 'Draw the pipeline for a small service: commit, test, stage, canary, full rollout, rollback.',
      steps: [
        'List the stages in order and what gates each one.',
        'Write the canary rule: how much traffic, and for how long.',
        'Write the rollback trigger and who can pull it.',
      ],
      successCriteria:
        'You have six stages with gates, a canary rule, and a rollback trigger.',
    },
  },
  l36: {
    simpleExplanation:
      'Monitoring, logging, and observability answer three questions: is something wrong, what happened, and where exactly did it go wrong? Metrics say something is wrong; traces say where.',
    technicalExplanation:
      'Metrics are numbers over time (rates, errors, durations, saturation). Logs are timestamped records of events. Traces follow one request across services as spans. The four golden signals (latency, traffic, errors, saturation) plus alerting on symptoms, not causes, turn raw data into a system you can debug.',
    advantages: [
      'Good metrics catch a problem before users report it.',
      'Traces turn a slow request into a named slow span.',
      'Logs give the detail that numbers cannot.',
    ],
    disadvantages: [
      'Too many metrics and logs cost money and bury the signal.',
      'Alert fatigue makes a real alert easy to ignore.',
      'Tracing adds overhead and sampling decisions to every request.',
    ],
    commonMistakes: [
      'Alerting on CPU instead of on what users experience.',
      'Logging everything at debug level in production.',
      'Having metrics but no trace, so a slow request has no trail to follow.',
    ],
    knowledgeCheck: {
      question: 'Latency rises, but CPU, memory, and error rates all look normal. What should you look at next?',
      options: [
        'The deployment history',
        'A trace of a slow request, to find which span is slow',
        'The total number of requests',
        'The server\u2019s disk size',
      ],
      answerIndex: 1,
      explanation:
        'A trace follows one slow request across services and shows which span took the time, which aggregate metrics cannot.',
    },
    practicalExercise: {
      title: 'Pick the four golden signals',
      task: 'For a checkout service, write one metric for each golden signal: latency, traffic, errors, saturation.',
      steps: [
        'Write the latency metric and its alert threshold.',
        'Write the traffic, errors, and saturation metrics.',
        'Write one alert that pages a human and one that only sends a message.',
      ],
      successCriteria:
        'You have four named metrics with thresholds, plus one paging alert and one message-only alert.',
    },
  },
  l37: {
    simpleExplanation:
      'A URL shortener turns a long link into a short one, and turns the short one back into the long one when someone clicks it. The interesting parts are making short codes that never collide and serving far more clicks than new links.',
    technicalExplanation:
      'Short codes come from a counter encoded in base62 or a hash with a collision check. The read path is a key lookup, usually cached, with a read-to-write ratio near 100:1. Click counting goes through a queue so it never slows the redirect.',
    advantages: [
      'The read path is a single key lookup, which is fast and easy to cache.',
      'A counter guarantees unique codes without a collision check.',
      'Click analytics can lag behind the redirect, so they never slow it down.',
    ],
    disadvantages: [
      'The counter is a shared dependency that must stay available.',
      'A cached redirect can outlive a deleted link.',
      'A short code reveals nothing about the destination, which invites abuse.',
    ],
    commonMistakes: [
      'Counting clicks in the same row as the link, turning every read into a write.',
      'Using a hash without checking for collisions.',
      'Letting a cached 301 redirect survive after the link is deleted.',
    ],
    knowledgeCheck: {
      question: 'A shortener serves 500M redirects a day and creates 5M new links a day. What is the read-to-write ratio?',
      options: ['1:1', '10:1', '100:1', '1,000:1'],
      answerIndex: 2,
      explanation:
        '500M reads against 5M writes is a ratio of about 100 reads for every write.',
    },
    practicalExercise: {
      title: 'Size the shortener\u2019s storage',
      task: 'With 5M new links a day at about 500 bytes each, work out the storage for one year.',
      steps: [
        'Compute the storage added per day.',
        'Multiply by 365 days.',
        'Write whether a cache or the database should hold the hot links, and why.',
      ],
      successCriteria:
        'You have a per-day figure, a per-year figure, and a named home for the hot links.',
    },
  },
  l38: {
    simpleExplanation:
      'A notification system delivers millions of small messages, once, on time, through the channel each user prefers. The hard parts are not sending, but not sending twice and not waking someone at 3 a.m.',
    technicalExplanation:
      'Notifications fan out from events through templates, preferences, and rate limits to push, email, or SMS providers. Deduplication keys stop the same notification arriving twice, quiet hours and batching protect the user, and delivery status is tracked per channel so failures are retried or reported.',
    advantages: [
      'A queue between the event and the send absorbs bursts without dropping notifications.',
      'Preferences and quiet hours keep notifications welcome instead of annoying.',
      'Per-channel delivery tracking shows exactly where a notification got lost.',
    ],
    disadvantages: [
      'Every channel has its own limits, failures, and costs.',
      'At-least-once delivery can double-send unless the design deduplicates.',
      'A template change can break a message for every user at once.',
    ],
    commonMistakes: [
      'Sending the same notification through every channel at once.',
      'Retrying a send without a deduplication key.',
      'Ignoring quiet hours and provider rate limits.',
    ],
    knowledgeCheck: {
      question: 'A notification is retried after a timeout, and the user receives it twice. What was missing?',
      options: [
        'A faster queue',
        'A deduplication key, so the second send is recognised as a repeat',
        'A bigger database',
        'A longer timeout',
      ],
      answerIndex: 1,
      explanation:
        'Without a deduplication key, the retry looks like a new notification. The key lets the system recognise and skip the repeat.',
    },
    practicalExercise: {
      title: 'Design the fan-out',
      task: 'Design the path of one "your order shipped" notification from the order event to the user\u2019s phone.',
      steps: [
        'List the steps: event, template, preference check, channel pick, send.',
        'Write where the deduplication key is checked.',
        'Write what happens if the push provider is down for an hour.',
      ],
      successCriteria:
        'You have five steps, a deduplication point, and the provider-down behaviour.',
    },
  },
  l39: {
    simpleExplanation:
      'A chat app moves a message from one phone to another in well under a second, keeps the history in order, and delivers messages to people who were offline when they return.',
    technicalExplanation:
      'Gateways hold long-lived WebSocket connections and route by consistent hashing. Messages are stored before delivery (store-then-forward), ordered by a per-conversation sequence number handed out by one writer, and fanned out in chunks by workers for large groups. Presence is a separate heartbeat service.',
    advantages: [
      'Store-then-forward means a message is never lost when the recipient is offline.',
      'One writer per conversation makes ordering simple and exact.',
      'Chunked fan-out keeps a huge group from stalling the sender.',
    ],
    disadvantages: [
      'A million open connections is a lot of state to hold and to reconnect after a failure.',
      'Ordering depends on one writer per conversation, which is a hotspot for very active chats.',
      'Presence is always slightly stale, since it is built from heartbeats.',
    ],
    commonMistakes: [
      'Ordering by timestamps, which disagree across phones.',
      'Fanning out a huge group on the sender\u2019s gateway.',
      'Treating a sent message as delivered.',
    ],
    knowledgeCheck: {
      question: 'Why does a chat use a sequence number per conversation instead of the message\u2019s timestamp for ordering?',
      options: [
        'Because timestamps are too precise',
        'Because clocks on different phones disagree, while one writer\u2019s sequence is exact',
        'Because sequence numbers are shorter',
        'Because timestamps cannot be stored',
      ],
      answerIndex: 1,
      explanation:
        'Phone clocks drift, so timestamps can order two messages the wrong way. One writer handing out sequence numbers gives a single true order.',
    },
    practicalExercise: {
      title: 'Deliver to an offline user',
      task: 'Trace a message sent to a user whose phone is off, from send to the moment they open the app again.',
      steps: [
        'Write where the message is stored before delivery is attempted.',
        'Write where the undelivered message waits.',
        'Write what the phone does on reconnect to catch up in order.',
      ],
      successCriteria:
        'You have a store step, a waiting place, and a reconnect catch-up sequence.',
    },
  },
  l40: {
    simpleExplanation:
      'A video platform takes one upload and makes it watchable everywhere: many sizes, many qualities, delivered from a server near the viewer, starting fast and never stalling.',
    technicalExplanation:
      'Uploads are transcoded into multiple resolutions and bitrates, split into small segments for adaptive streaming, stored in object storage, and served through a CDN. The player picks a quality that fits the viewer\u2019s bandwidth and switches as it changes, buffering ahead to absorb variation.',
    advantages: [
      'Adaptive streaming keeps playback smooth as bandwidth changes.',
      'The CDN puts the video near the viewer, so start-up is fast.',
      'One upload serves every device, since transcoding makes every size.',
    ],
    disadvantages: [
      'Transcoding is expensive and slow, so a new upload is not instantly watchable.',
      'Storing many versions of every video multiplies storage.',
      'Live streaming adds real-time constraints that on-demand video does not have.',
    ],
    commonMistakes: [
      'Serving the original upload to every viewer instead of transcoding.',
      'Serving video from the app servers instead of a CDN.',
      'Picking one fixed quality for all viewers.',
    ],
    knowledgeCheck: {
      question: 'A viewer\u2019s connection drops from fast to slow mid-video. What should the player do?',
      options: [
        'Keep playing the high quality and stall',
        'Switch to a lower-quality segment, since adaptive streaming serves small segments',
        'Restart the video from the beginning',
        'Stop and ask the viewer to pick a quality',
      ],
      answerIndex: 1,
      explanation:
        'Adaptive streaming splits the video into segments, so the player can switch to a lower bitrate for the next segment without restarting.',
    },
    practicalExercise: {
      title: 'Plan the renditions',
      task: 'For a 10-minute upload, list the renditions to transcode and work out what the CDN serves to a phone on a slow connection.',
      steps: [
        'List three renditions with a resolution and a rough bitrate each.',
        'Write which rendition a slow phone connection gets.',
        'Write where the segments live and how the player finds the next one.',
      ],
      successCriteria:
        'You have three renditions, a slow-connection choice, and the segment serving path.',
    },
  },
};
