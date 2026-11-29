/*
 * Practice quiz bank: 42 questions across the curriculum.
 * All content is original teaching material written for this app.
 *
 * Note on coverage: the original 10 questions asked three of them
 * about lesson l2, so 42 questions cover all 40 lessons: l2 has
 * three questions and every other lesson has exactly one.
 */

import type { QuizQuestion } from '@/lib/types';

export const quizQuestions: QuizQuestion[] = [
  {
    id: 'q1',
    topic: 'Latency & Throughput',
    difficulty: 'Beginner',
    question:
      'A server takes 100 ms to handle each request. What is the highest throughput it can reach?',
    options: [
      '100 requests per second',
      '10 requests per second',
      '1,000 requests per second',
      'It has no limit if requests arrive slowly',
    ],
    answerIndex: 1,
    explanation:
      'Throughput is capped by service time: 1 second divided by 0.1 seconds per request gives 10 requests per second. The common wrong answer, 100 per second, confuses the 100 ms service time with a rate: 100 ms is a duration, not a count.',
    hint: 'Ask how many 100 ms slices fit into one second.',
    lessonId: 'l2',
  },
  {
    id: 'q2',
    topic: 'Latency & Throughput',
    difficulty: 'Intermediate',
    question:
      'Little’s Law says L = λW. If 20 requests arrive per second and each spends an average of 0.5 seconds in the system, how many requests are in the system on average?',
    options: ['10 requests', '40 requests', '20 requests', '0.5 requests'],
    answerIndex: 0,
    explanation:
      'L = λW = 20 × 0.5 = 10 requests in the system on average. The tempting wrong answer, 40, comes from dividing 20 by 0.5 instead of multiplying, but Little’s Law multiplies the arrival rate by the time spent.',
    hint: 'Multiply the arrival rate by the time each request spends inside.',
    lessonId: 'l2',
  },
  {
    id: 'q3',
    topic: 'Scaling',
    difficulty: 'Beginner',
    question:
      'Traffic to a single server has grown past what it can handle. Which statement best describes vertical scaling?',
    options: [
      'Adding more servers behind a load balancer',
      'Replacing the server with a bigger machine',
      'Adding a cache in front of the database',
      'Splitting the database into shards',
    ],
    answerIndex: 1,
    explanation:
      'Vertical scaling means scaling up: a bigger machine with more CPU and memory. Adding more servers is horizontal scaling, which is the common wrong answer here: it solves the same problem, but it is the other approach.',
    hint: 'Think “up” versus “out”: which one changes the size of the machine itself?',
    lessonId: 'l5',
  },
  {
    id: 'q4',
    topic: 'Load Balancing',
    difficulty: 'Intermediate',
    question:
      'A load balancer uses the least-connections algorithm. Which server receives the next request?',
    options: [
      'The server that answered the most requests so far',
      'The server with the fewest requests currently in progress',
      'The server with the lowest CPU usage last hour',
      'The server chosen at random',
    ],
    answerIndex: 1,
    explanation:
      'Least-connections sends each new request to the server with the fewest active connections right now, which adapts to uneven request costs. The common wrong answer, the server that answered the most requests so far, describes history, not current load, and would keep piling work onto the busiest server.',
    hint: 'The algorithm looks at what is happening right now, not at totals from the past.',
    lessonId: 'l6',
  },
  {
    id: 'q5',
    topic: 'Caching',
    difficulty: 'Intermediate',
    question:
      'In cache-aside (lazy loading), what happens on a cache miss?',
    options: [
      'The request fails and the client retries later',
      'The application reads the database, stores the result in the cache, and returns it',
      'The cache is cleared so the next request starts fresh',
      'The database writes the result to the cache before answering',
    ],
    answerIndex: 1,
    explanation:
      'On a miss, the application falls back to the database, then fills the cache with the result before returning it, that is what makes the pattern “lazy”. The common wrong answer, the database writing to the cache, describes write-through caching, where the database side owns the fill.',
    hint: 'The application owns both the read and the fill: what does it do when the cache has nothing?',
    lessonId: 'l14',
  },
  {
    id: 'q6',
    topic: 'Replication',
    difficulty: 'Intermediate',
    question:
      'A database has one primary and two read replicas with asynchronous replication. A user updates their profile and immediately reloads the page. What can happen?',
    options: [
      'The reload always shows the update, because replicas are instant copies',
      'The reload may show the old profile, because the replica can lag behind the primary',
      'The update is lost, because writes only go to the replicas',
      'The page fails to load until the replicas catch up',
    ],
    answerIndex: 1,
    explanation:
      'With asynchronous replication, replicas trail the primary by a small lag, so a read right after a write can land on a replica that has not received the update yet. The common wrong answer, that replicas are instant copies, ignores replication lag, which is the whole trade-off of asynchronous copying.',
    hint: 'Copies take time to catch up: what does a read see in that window?',
    lessonId: 'l11',
  },
  {
    id: 'q7',
    topic: 'Queues',
    difficulty: 'Intermediate',
    question:
      'Why put a message queue between a web server and an image-processing worker?',
    options: [
      'So the web server can reply immediately while the slow work happens later',
      'So images are stored in the queue instead of a database',
      'So the worker can skip images that are too large',
      'So the web server and the worker share one database connection',
    ],
    answerIndex: 0,
    explanation:
      'The queue decouples the two sides: the web server accepts the upload, enqueues a job, and replies at once, while the worker processes jobs at its own pace, even if it is temporarily down, the jobs wait safely. The common wrong answer, storing images in the queue, mistakes the queue for storage; a queue holds jobs, not files.',
    hint: 'Think about who waits: should the user wait for the slow work to finish?',
    lessonId: 'l22',
  },
  {
    id: 'q8',
    topic: 'Stateless Services',
    difficulty: 'Intermediate',
    question:
      'Why do horizontally scaled services need to be stateless?',
    options: [
      'So any server can handle any request, and servers can be added or removed freely',
      'So the servers use less memory than stateful ones',
      'So the load balancer can cache responses for them',
      'So the database no longer needs to store user data',
    ],
    answerIndex: 0,
    explanation:
      'If a server keeps user state in its own memory, a later request from the same user must return to that same server, which breaks load balancing and makes removing a server lose data. Stateless services keep shared state in a database or cache instead, so any server can serve any request. The common wrong answer, using less memory, is not the point: statelessness is about where state lives, not how much there is.',
    hint: 'What breaks if the next request lands on a different server than the last one?',
    lessonId: 'l7',
  },
  {
    id: 'q9',
    topic: 'Consistent Hashing',
    difficulty: 'Advanced',
    question:
      'A cache cluster uses consistent hashing with 4 nodes. A fifth node is added. What happens to the cached keys?',
    options: [
      'Every key is reshuffled across all 5 nodes',
      'Only the keys that now belong to the new node move; the rest stay put',
      'All keys move to the new node until it fills up',
      'Nothing moves, because the hash ring is fixed at 4 nodes',
    ],
    answerIndex: 1,
    explanation:
      'Consistent hashing places nodes on a ring, so adding a node only takes over the slice of the ring next to it: roughly one fifth of the keys move, and the rest stay where they are. The common wrong answer, that every key is reshuffled, describes plain modulo hashing, which is exactly the problem consistent hashing was invented to fix.',
    hint: 'The point of the ring is to limit the damage of adding a node: how much should move?',
    lessonId: 'l17',
  },
  {
    id: 'q10',
    topic: 'Latency & Throughput',
    difficulty: 'Beginner',
    question:
      'A server’s utilization is 1.2 (120%). What does that mean for the queue?',
    options: [
      'The queue stays empty because the server is fast enough',
      'The queue grows without bound, because more work arrives than the server can finish',
      'The queue shrinks, because utilization above 100% means extra capacity',
      'The queue stays the same size no matter what arrives',
    ],
    answerIndex: 1,
    explanation:
      'Utilization above 1 means arrivals outpace service: if 12 requests arrive per second and the server finishes 10, the queue gains 2 every second and never drains. The common wrong answer, that utilization above 100% means extra capacity, reads the number backwards: 100% is the ceiling, and anything above it is overload, not headroom.',
    hint: 'If more arrives each second than leaves, what happens to the pile in the middle?',
    lessonId: 'l2',
  },
  {
    id: 'q11',
    topic: 'Foundations',
    difficulty: 'Beginner',
    question:
      'A browser wants to open example.com for the first time. What does DNS do before the browser can connect?',
    options: [
      'It turns the name example.com into an IP address the network understands',
      'It encrypts the connection so nobody in the middle can read it',
      'It checks the browser cache for a saved copy of the page',
      'It builds the HTML page from the database',
    ],
    answerIndex: 0,
    explanation:
      'DNS is the phone book of the internet: the browser knows the name example.com, but the network only understands IP addresses, so the resolver answers with an address such as 203.0.113.10. The common wrong answer, encryption, is the job of TLS, which runs after DNS has answered.',
    hint: 'Names in, addresses out: what does the network need that a name cannot give it?',
    lessonId: 'l1',
  },
  {
    id: 'q12',
    topic: 'Foundations',
    difficulty: 'Beginner',
    question:
      'A product has 1 million daily active users, and each one makes about 10 requests a day. About how many requests per second must the servers carry on average?',
    options: [
      'About 116 requests per second',
      'About 10 requests per second',
      'About 1,000 requests per second',
      'About 86,400 requests per second',
    ],
    answerIndex: 0,
    explanation:
      'Multiply people by usage, then divide by the seconds in a day: 1 million users times 10 requests is 10 million requests a day, and 10 million divided by 86,400 seconds is about 116 requests per second. The common wrong answer, 10 per second, is the usage per user, not the load across all users.',
    hint: 'People times usage per person, divided by the seconds in a day.',
    lessonId: 'l3',
  },
  {
    id: 'q13',
    topic: 'Scaling',
    difficulty: 'Beginner',
    question:
      'Traffic grows by 10% every month. By the rule of 70, about how long does it take for traffic to double?',
    options: [
      'About 7 months',
      'About 70 months',
      'About 10 months',
      'About 1 month',
    ],
    answerIndex: 0,
    explanation:
      'The rule of 70 says the doubling time is about 70 divided by the monthly growth rate, so 70 divided by 10 is about 7 months. At that rate the load goes from 100 requests per second to about 314 in a year. The common wrong answer, 70 months, uses the 70 without dividing by the growth rate.',
    hint: 'Divide 70 by the growth rate, not by the starting load.',
    lessonId: 'l4',
  },
  {
    id: 'q14',
    topic: 'Scaling',
    difficulty: 'Intermediate',
    question:
      'An autoscaler adds two servers when CPU crosses 80%. Why does it then wait five to ten minutes before making another scaling decision?',
    options: [
      'To stop flapping: new servers need time to start and pass health checks before the next decision',
      'To let the load balancer forget the old servers',
      'To give users time to log out before servers are removed',
      'To wait for the daily traffic report before acting again',
    ],
    answerIndex: 0,
    explanation:
      'The waiting period is a cooldown. Without it the system flaps: it adds servers, sees CPU drop, removes them, sees CPU spike, and adds them again in an endless loop. New servers also need a couple of minutes to start and pass health checks, so deciding again too soon would count servers that are not ready yet.',
    hint: 'What happens if the autoscaler reacts to the CPU drop its own new servers just caused?',
    lessonId: 'l8',
  },
  {
    id: 'q15',
    topic: 'Data & Storage',
    difficulty: 'Beginner',
    question:
      'An online shop stores orders and payments. An order and its payment must either both land or neither does. Which data model fits best, and why?',
    options: [
      'SQL, because transactions keep related writes together',
      'A document store, because the whole order fits in one document',
      'A key-value store, because lookups by key take about a millisecond',
      'Either one, because the choice is mostly fashion',
    ],
    answerIndex: 0,
    explanation:
      'SQL shines when data is related and correctness matters: a transaction guarantees the order and the payment both land or neither does. A document store reads a whole record fast, but it does not give that same guarantee across related writes. The lesson rule is to pick by access pattern, not by fashion.',
    hint: 'Which model guarantees that two related writes land together?',
    lessonId: 'l9',
  },
  {
    id: 'q16',
    topic: 'Data & Storage',
    difficulty: 'Intermediate',
    question:
      'A table has five indexes on it. How many writes does one new row cause?',
    options: [
      'Six: one for the table and one for each index',
      'One: the indexes update themselves later in the background',
      'Two: one for the table and one shared by all the indexes',
      'Five: the table itself is not written, only the indexes',
    ],
    answerIndex: 0,
    explanation:
      'Every index taxes every write: each insert must update the table and every index on it, so a table with five indexes does six writes for one new row. In the lesson, writes take 4 ms with no indexes and 12 ms with five. That is the price of fast reads, and on a write-heavy table it can be too high.',
    hint: 'Count the table plus each index that must learn about the new row.',
    lessonId: 'l10',
  },
  {
    id: 'q17',
    topic: 'Data & Storage',
    difficulty: 'Advanced',
    question:
      'A users table is sharded into four shards by hash(user_id) mod 4. A request asks for user 482,110, whose hash lands on shard 2. Which shards does the query touch?',
    options: [
      'Only shard 2, because the shard key decides where the row lives',
      'All four shards, because the application cannot know where a user lives',
      'The shard with the most free space at that moment',
      'The primary shard first, then the replicas if it is slow',
    ],
    answerIndex: 0,
    explanation:
      'Routing by shard key is the whole payoff of sharding: the application hashes the id, computes the shard, and sends the query to that shard only. The shard holds 200 million rows instead of 800 million, so the lookup takes about 6 ms. A query without the shard key is the expensive one, because it must visit every shard.',
    hint: 'The same user always lands on the same shard: what does the query need to know?',
    lessonId: 'l12',
  },
  {
    id: 'q18',
    topic: 'Data & Storage',
    difficulty: 'Advanced',
    question:
      'Orders are range partitioned by month: January in one partition, February in the next, and so on. A query asks for March orders only. What does the database read?',
    options: [
      'Only the March partition, about 80 million rows instead of a billion',
      'Every partition, because the database cannot tell months apart',
      'Only the January partition, because range partitioning starts at the first range',
      'A hash of every partition, because range partitions are found by hashing',
    ],
    answerIndex: 0,
    explanation:
      'The win of partitioning is pruning: the database skips partitions the query cannot need, so a March query never touches January and finishes in about 8 ms. The common wrong answer, reading every partition, describes a query that does not carry the partition key, such as a query by customer id on a month-partitioned table.',
    hint: 'The database routes by the partition key: which partitions can a March query possibly need?',
    lessonId: 'l13',
  },
  {
    id: 'q19',
    topic: 'Data & Storage',
    difficulty: 'Intermediate',
    question:
      'A product price changes from 49 to 59 in the database. The cached entry has a TTL of 5 minutes. What do readers see until the entry expires?',
    options: [
      'The old price, 49, for up to five minutes',
      'The new price, 59, at once, because the cache learns about the write',
      'No price at all, because the cache clears itself on any write',
      'A random mix of 49 and 59, because the cache picks one per request',
    ],
    answerIndex: 0,
    explanation:
      'A cache is a copy, and copies do not update themselves: nobody told the cache about the price change, so it keeps serving 49 until the entry expires or is removed. A TTL trades a known staleness window for simplicity. For a product price five minutes of staleness is usually acceptable; for a bank balance it is not.',
    hint: 'Who tells the cache that the database changed?',
    lessonId: 'l15',
  },
  {
    id: 'q20',
    topic: 'Data & Storage',
    difficulty: 'Advanced',
    question:
      'A hot cache key expires, and a thousand requests for it arrive at once. With request coalescing (locking), what happens?',
    options: [
      'One request goes to the database and rebuilds the entry, while the others wait and share the result',
      'Every request goes to the database, because each one needs its own fresh copy',
      'The database refuses all of them until the cache warms up again',
      'The cache serves the expired entry forever, so no request reaches the database',
    ],
    answerIndex: 0,
    explanation:
      'The standard fix is a lock: the first request to miss takes a short lock and goes to the database, while every other request waits for the result instead of making its own query. One query rebuilds the entry, the cache is refilled, and the waiting requests are answered from the fresh cache. The common wrong answer, every request querying the database, is the stampede itself.',
    hint: 'How many database queries does one expired key really need?',
    lessonId: 'l16',
  },
  {
    id: 'q21',
    topic: 'Data & Storage',
    difficulty: 'Beginner',
    question:
      'User photos are stored in object storage. What should the database keep for each photo?',
    options: [
      'Only the object key, so the database stays small and fast',
      'The full photo bytes, so the photo is never lost',
      'A copy of the photo in every availability zone',
      'The photo folder path, because object storage uses folders',
    ],
    answerIndex: 0,
    explanation:
      'An object is bytes plus a unique key plus metadata, stored in a flat bucket with no folders. The common pattern is to keep only the key in the database and let the object store hold the bytes, so the database stays small and fast while the heavy files live where they belong.',
    hint: 'The key is the address: what does the database need to find the bytes later?',
    lessonId: 'l18',
  },
  {
    id: 'q22',
    topic: 'Data & Storage',
    difficulty: 'Intermediate',
    question:
      'An inverted index says the word “wireless” appears in documents 3, 17, and 42, and “headphones” appears in documents 17, 42, and 90. Which documents contain both words?',
    options: [
      'Documents 17 and 42',
      'Documents 3, 17, 42, and 90',
      'Document 42 only',
      'Documents 3 and 90',
    ],
    answerIndex: 0,
    explanation:
      'An inverted index lists words and the documents that contain them, so answering a query is a lookup, not a scan: find the two word lists and intersect them, and documents 17 and 42 contain both words. The common wrong answer, all four documents, is the union of the lists, which would match a document containing either word instead of both.',
    hint: 'Both words, not either word: what do the two lists share?',
    lessonId: 'l19',
  },
  {
    id: 'q23',
    topic: 'Communication',
    difficulty: 'Beginner',
    question:
      'A client retries a request because the first attempt timed out. Which verb is NOT safe to retry by default, because the retry can repeat the action?',
    options: [
      'POST, because retrying it can create the same order twice',
      'GET, because reading twice returns different data',
      'PUT, because replacing a resource twice deletes it',
      'DELETE, because deleting twice restores the resource',
    ],
    answerIndex: 0,
    explanation:
      'GET, PUT, and DELETE are idempotent: sending the same request twice has the same effect as sending it once, which makes them safe to retry. POST is not idempotent by default, so retrying a POST can create the same order twice unless the API guards against it, for example with an idempotency key.',
    hint: 'Which verb creates something new each time it runs?',
    lessonId: 'l20',
  },
  {
    id: 'q24',
    topic: 'Communication',
    difficulty: 'Intermediate',
    question:
      'A client wants to open a WebSocket. What does the server answer when it agrees to upgrade the HTTP connection?',
    options: [
      '101 Switching Protocols',
      '200 OK',
      '404 Not Found',
      '503 Service Unavailable',
    ],
    answerIndex: 0,
    explanation:
      'A WebSocket starts as an ordinary HTTP request carrying the Upgrade header. If the server agrees, it answers 101 Switching Protocols, and from that moment the connection stops being HTTP and becomes a single long-lived connection both sides can write to at any time. 200 OK is the answer for an ordinary successful request, not an upgrade.',
    hint: 'The server is not just saying the request worked: it is saying the protocol is changing.',
    lessonId: 'l21',
  },
  {
    id: 'q25',
    topic: 'Communication',
    difficulty: 'Advanced',
    question:
      'An event carries the full order data with it, so subscribers rarely need to call back for details. What is this kind of event called?',
    options: [
      'Event-carried state transfer',
      'Event notification',
      'Event sourcing',
      'Request-response',
    ],
    answerIndex: 0,
    explanation:
      'An event notification says only that something happened, such as “order 4821 changed”, and subscribers fetch the details themselves. Event-carried state transfer includes the data itself, so subscribers rarely need to call back. Event sourcing goes further: the log of events is the source of truth, and current state is rebuilt by replaying them.',
    hint: 'The more an event carries, the less subscribers need to ask for.',
    lessonId: 'l23',
  },
  {
    id: 'q26',
    topic: 'Reliability',
    difficulty: 'Intermediate',
    question:
      'Clients retry a struggling service with exponential backoff: they wait 100 ms, then 200 ms, then 400 ms. Why add jitter, a random amount, to each wait?',
    options: [
      'So retries from thousands of clients land at different moments instead of in lockstep',
      'So each retry waits longer than the one before it',
      'So the server can tell a retry apart from a new request',
      'So retries skip the queue and reach the server first',
    ],
    answerIndex: 0,
    explanation:
      'Backoff spaces retries out, but without jitter every client still retries on the same doubling schedule and the retries land together in a wave. Jitter adds randomness to each wait, so retries from thousands of clients land at different moments instead of in lockstep. The combination turns a hammering crowd into a gentle trickle.',
    hint: 'Backoff alone still leaves every client on the same clock: what breaks the synchrony?',
    lessonId: 'l24',
  },
  {
    id: 'q27',
    topic: 'Reliability',
    difficulty: 'Intermediate',
    question:
      'A circuit breaker has opened because half of the last 20 calls failed. After its sleep window it moves to half-open. What happens next?',
    options: [
      'It lets one trial call through: success closes it, failure opens it again',
      'It lets all queued calls through at once to clear the backlog',
      'It stays open forever until someone restarts the service',
      'It starts retrying every failed call until one succeeds',
    ],
    answerIndex: 0,
    explanation:
      'Half-open is a question, asked with one call: are you back yet? If the trial succeeds, the breaker closes and normal traffic resumes. If it fails, the breaker opens again for another sleep window. The probe is deliberately small: one call tests the water instead of flooding a service that may only just be recovering.',
    hint: 'The breaker wants to test the water, not flood the service: how many calls does that take?',
    lessonId: 'l25',
  },
  {
    id: 'q28',
    topic: 'Reliability',
    difficulty: 'Intermediate',
    question:
      'A token bucket holds at most 100 tokens and refills at 10 tokens per second. It is empty, then sits idle for 5 seconds. How many requests can arrive in a burst right after that?',
    options: [
      '50 requests, then the 51st waits or is refused',
      '100 requests, because the bucket always refills to full',
      '10 requests, because only the refill rate matters',
      '600 requests, because the refill rate is 10 per second for a minute',
    ],
    answerIndex: 0,
    explanation:
      'Tokens refill over time: after 5 idle seconds from empty the bucket holds min(100, 0 + 10 times 5) = 50 tokens, so a burst of 50 requests is allowed and the 51st waits or is refused. The refill rate sets the average, 600 requests a minute, and the bucket size sets the largest burst, 100.',
    hint: 'Refill rate times idle seconds, capped by the bucket size.',
    lessonId: 'l26',
  },
  {
    id: 'q29',
    topic: 'Reliability',
    difficulty: 'Advanced',
    question:
      'A service promises 99.999% uptime, known as five nines. About how much downtime does that allow in a year?',
    options: [
      'About 5.3 minutes',
      'About 8.8 hours',
      'About 43 minutes',
      'About 52 minutes',
    ],
    answerIndex: 0,
    explanation:
      'Downtime per year is (1 minus availability) times 525,600 minutes: 0.00001 times 525,600 is 5.26 minutes. The common wrong answer, 8.8 hours, is the allowance for three nines, 99.9% uptime. Each extra nine costs more than the last, and most products do not need five nines.',
    hint: 'A year holds 525,600 minutes: what fraction of them is 0.001%?',
    lessonId: 'l27',
  },
  {
    id: 'q30',
    topic: 'Architecture',
    difficulty: 'Intermediate',
    question:
      'A team splits its code into strict modules with clear boundaries, orders cannot reach into payments tables, but everything still deploys as one unit. What is this called?',
    options: [
      'A modular monolith',
      'A set of microservices',
      'A stateless service',
      'A service mesh',
    ],
    answerIndex: 0,
    explanation:
      'A modular monolith keeps one deployable and draws the split lines early: the code is split into strict modules with clear boundaries, but there is no network between them and no separate databases. If one module later needs to scale or ship alone, its boundary is already drawn, and extracting it is a real job instead of a rewrite.',
    hint: 'One deployable, but the split lines are already drawn: which middle path is that?',
    lessonId: 'l28',
  },
  {
    id: 'q31',
    topic: 'Architecture',
    difficulty: 'Advanced',
    question:
      'Service discovery keeps a registry of which service instances are running. How does the registry know an instance has died?',
    options: [
      'Each service sends regular heartbeats, and the registry removes any instance whose heartbeat stops',
      'The gateway pings every instance before each request',
      'Clients report dead instances when a request fails',
      'The registry checks the instance logs once a day',
    ],
    answerIndex: 0,
    explanation:
      'Each service registers itself when it starts and sends regular heartbeats; the registry removes any instance whose heartbeat stops. The gateway then asks the registry where the orders service lives right now, instead of trusting an address written down months ago. The common wrong answer, clients reporting failures, would leave dead instances in traffic until a user happens to hit one.',
    hint: 'The registry needs to hear from each instance on its own, without waiting for a user to complain.',
    lessonId: 'l29',
  },
  {
    id: 'q32',
    topic: 'Architecture',
    difficulty: 'Advanced',
    question:
      'In a saga, the order service creates an order, the payment service charges the card, and then inventory fails to reserve the item. What happens next?',
    options: [
      'The saga runs compensations in reverse: refund the payment, then cancel the order',
      'The order, payment, and inventory are all rolled back together in one database transaction',
      'The payment stays charged and the order ships without the item',
      'The saga waits forever until inventory succeeds',
    ],
    answerIndex: 0,
    explanation:
      'A saga breaks the work into a chain of small local transactions, one per service, each with a compensating action that undoes it. If inventory fails, the saga runs the compensations in reverse: refund the payment, then cancel the order. The system is consistent in the end, but there is a window where the order exists and the payment has not yet been refunded. There is no shared transaction to roll back, because each service owns its own database.',
    hint: 'No shared transaction means no shared rollback: what undoes each step?',
    lessonId: 'l30',
  },
  {
    id: 'q33',
    topic: 'Architecture',
    difficulty: 'Advanced',
    question:
      'The network link between two data centers goes down, and each side can still serve its own users. What does the CAP theorem say about that moment?',
    options: [
      'The system cannot guarantee both consistency and availability: it must pick one',
      'The system can guarantee both, because the data centers are identical',
      'The system must stop serving reads until the link returns',
      'The system must accept writes on both sides and never converge',
    ],
    answerIndex: 0,
    explanation:
      'During a partition a system must either refuse writes until the link returns, staying consistent but unavailable, or accept writes on both sides, staying available but letting the copies diverge. The theorem is about partitions, not everyday operation: when the network is healthy, a system can be both consistent and available.',
    hint: 'Two sides that cannot talk cannot both stay in sync and keep serving: which promise gives way?',
    lessonId: 'l31',
  },
  {
    id: 'q34',
    topic: 'Security',
    difficulty: 'Intermediate',
    question:
      'Why is a server-side session easy to revoke when a user logs out?',
    options: [
      'The server holds the session record and deletes it, which ends the session everywhere at once',
      'The browser deletes its own cookie, and no server record exists',
      'The session token expires the moment the user closes the tab',
      'The server changes its signing key on every logout',
    ],
    answerIndex: 0,
    explanation:
      'With a session, the server creates a record, a random id tied to that user, stores it in its database, and hands the id back in a cookie. Logging out deletes the record, which ends the session everywhere at once. Signed tokens flip the model: the client carries the proof, so a token stays valid until it expires, which is why tokens are kept short-lived.',
    hint: 'Who holds the record that says this login is still good?',
    lessonId: 'l32',
  },
  {
    id: 'q35',
    topic: 'Security',
    difficulty: 'Intermediate',
    question:
      'A server stores user passwords. Why does it hash them instead of encrypting them?',
    options: [
      'Hashing is one-way, so a stolen hash cannot be turned back into the password',
      'Encryption is too slow for passwords, while hashing takes no time at all',
      'Hashed passwords can be decrypted by the user if they forget theirs',
      'Encryption needs a public key, and passwords have no public key',
    ],
    answerIndex: 0,
    explanation:
      'Encryption is reversible with the key; hashing is one-way by design. To check a login, the server hashes the password the user typed and compares the two hashes. A slow, salted hash such as bcrypt or Argon2 makes guessing expensive, and a unique salt per user means the same password produces a different hash for every account. Encryption protects data you need back; hashing protects data you never need to see again.',
    hint: 'Does the server ever need to read the original password back?',
    lessonId: 'l33',
  },
  {
    id: 'q36',
    topic: 'Security',
    difficulty: 'Advanced',
    question:
      'A login form builds its database query by pasting the typed username straight into the SQL string. What stops an attacker from changing the query itself with a crafted input?',
    options: [
      'Parameterized queries, which send the code and the data separately',
      'Checking that the username looks like a real name',
      'Hiding the SQL error messages from the user',
      'Limiting logins to three attempts per minute',
    ],
    answerIndex: 0,
    explanation:
      'An injection attack happens when user input is treated as code: a crafted input changes the query itself, logging in without a password or dumping a whole table. Parameterized queries send the code and the data separately, so the database treats the input as a value no matter what it contains. Validation helps, but it is a second layer, not the fix.',
    hint: 'The fix is in how the query is built, not in what the input looks like.',
    lessonId: 'l34',
  },
  {
    id: 'q37',
    topic: 'Shipping',
    difficulty: 'Beginner',
    question:
      'A team releases a new version to 5% of users first, watches the error rate, and only then grows the share to 25%, then 50%, then all users. What is this called?',
    options: [
      'A canary release',
      'A blue-green deployment',
      'A feature flag',
      'A rollback',
    ],
    answerIndex: 0,
    explanation:
      'A canary release sends the new version to a small slice of users while the rest stay on the old version. If the new version misbehaves, only that small group is affected, and the rollout stops before it reaches everyone. Blue-green is different: two full environments, with traffic flipped from one to the other in a single step.',
    hint: 'The name comes from the canary in a coal mine: a small, sensitive test that warns you first.',
    lessonId: 'l35',
  },
  {
    id: 'q38',
    topic: 'Shipping',
    difficulty: 'Intermediate',
    question:
      'A service promises an SLO of 99.9% of requests succeeding over 30 days. What is its error budget?',
    options: [
      '0.1% of requests, about 43 minutes of downtime in a month',
      '99.9% of requests, about 43 minutes of downtime in a month',
      '0.1% of requests, about 43 minutes of downtime in a year',
      '10% of requests, to spend on risky changes',
    ],
    answerIndex: 0,
    explanation:
      'The error budget is what is left: 100% minus the SLO, so a 99.9% SLO leaves a 0.1% budget, about 43 minutes of downtime per 30-day month. While budget remains, the team can ship risky changes; when it runs out, shipping stops until reliability recovers.',
    hint: 'The budget is what is left after the promise: 100% minus the SLO.',
    lessonId: 'l36',
  },
  {
    id: 'q39',
    topic: 'Whole Systems',
    difficulty: 'Intermediate',
    question:
      'A URL shortener uses base62 codes, digits plus lowercase and uppercase letters, 62 characters in all. How many different 7-character codes are possible?',
    options: [
      'About 3.5 trillion',
      '434, because 62 times 7 is 434',
      'About 7 million',
      'About 5 million, one per new URL a day',
    ],
    answerIndex: 0,
    explanation:
      'Each of the 7 positions can hold any of 62 characters, so the count is 62 to the power of 7, about 3.5 trillion possible values, far more than 5 million new URLs a day. The common wrong answer, 434, multiplies 62 by 7 instead of raising 62 to the power of 7.',
    hint: 'Each character multiplies the choices, it does not add to them.',
    lessonId: 'l37',
  },
  {
    id: 'q40',
    topic: 'Whole Systems',
    difficulty: 'Advanced',
    question:
      'In a chat app, messages in a conversation must appear in the order they were sent, even when phones retry and reconnect. What decides the order?',
    options: [
      'A per-conversation sequence number, assigned by one writer',
      'The timestamp on the sender phone',
      'The time the message arrives at the gateway',
      'The order the messages were stored on disk',
    ],
    answerIndex: 0,
    explanation:
      'Each message carries a conversation id and a sequence number, and the sequence number is the ordering truth: clients sort by it, not by timestamps, which can disagree across phones. Because every message in a conversation has a sequence number from one writer, ordering survives retries and reconnects, and a duplicate arrives with the same number and is ignored.',
    hint: 'Two phones can disagree about the time: what can only ever go up by one?',
    lessonId: 'l39',
  },
  {
    id: 'q41',
    topic: 'Whole Systems',
    difficulty: 'Advanced',
    question:
      'A notification system handles 100 million notifications a day. Evening peaks run about three times the daily average. What is the peak delivery rate?',
    options: [
      'About 3,500 deliveries a second',
      'About 1,160 deliveries a second',
      '100 million deliveries a second',
      'About 500 deliveries a second',
    ],
    answerIndex: 0,
    explanation:
      '100 million a day divided by 86,400 seconds is about 1,160 deliveries a second on average. Evening peaks run about three times the average, near 3,500 a second. The common wrong answer, 1,160, is the average, and the peak is what the system must be sized for.',
    hint: 'Work out the average first, then apply the peak multiplier.',
    lessonId: 'l38',
  },
  {
    id: 'q42',
    topic: 'Whole Systems',
    difficulty: 'Advanced',
    question:
      'At peak, two million viewers watch a video platform at 5 Mbps each. About how much bandwidth leaves the system?',
    options: ['About 10 Tbps', 'About 1 Tbps', 'About 10 Gbps', 'About 2 Tbps'],
    answerIndex: 0,
    explanation:
      'Two million viewers at 5 megabits a second each is 10 million megabits a second, about 10 terabits a second of egress. The tempting wrong answer, 2 Tbps, confuses the viewer count with the rate: each viewer needs the full 5 Mbps.',
    hint: 'Multiply the viewers by the bitrate each one needs.',
    lessonId: 'l40',
  },
];
