/*
 * Interview Arena problems (Phase 7).
 *
 * The ten problems are the ones the 2.0 brief names. Two exist as
 * case studies already (URL shortener, chat application) and link
 * to them; the other eight are authored here as interview problems
 * in their own right, with requirements, exercise scale
 * assumptions, and hints — all written from the lessons and case
 * studies in this app, never from a real company's design.
 *
 * Nothing here is a real interview: the Arena page says so, and
 * the rubric scores a design against visible criteria only.
 */

import type { Difficulty } from "@/lib/types";

export interface InterviewProblem {
  id: string;
  title: string;
  difficulty: Difficulty;
  estMin: number;
  problem: string;
  requirements: string[];
  /** Exercise scale assumptions, with the arithmetic shown where it matters. */
  estimates: { label: string; value: string; note: string }[];
  hints: string[];
  /** Case study the problem builds on, when one exists. */
  caseStudyId?: string;
  /** Lesson to re-read before starting. */
  lessonId?: string;
  /** Built-in Design Lab template that opens as the workspace starter. */
  starterTemplateId: string;
}

export const INTERVIEW_PROBLEMS: InterviewProblem[] = [
  {
    id: "url-shortener",
    title: "Design a URL Shortener",
    difficulty: "Intermediate",
    estMin: 45,
    problem:
      "Design a service that turns long URLs into short links and redirects visitors to the original. This is an educational design exercise, not a description of any real company's architecture. The interesting parts are unique short codes, far more reads than writes, and keeping redirects fast at scale.",
    requirements: [
      "Shorten a long URL into a short link",
      "Redirect a short link to its original URL quickly",
      "Short codes must be unique",
      "Support custom aliases",
      "Show link owners basic click statistics",
      "Links can expire or be deleted",
      "Stay available and fast under far more reads than writes",
    ],
    estimates: [
      { label: "New short URLs per day", value: "5M", note: "Assumption for this exercise." },
      { label: "Redirects per day", value: "500M", note: "Assumption: each link is opened many times." },
      { label: "Read-to-write ratio", value: "~100:1", note: "500M redirects a day against 5M new URLs a day." },
      { label: "Peak redirects per second", value: "~11,600/sec", note: "500M / 86,400 is about 5,800/sec on average; peak runs about twice the average." },
    ],
    hints: [
      "Decide how codes are made: a counter never collides, a hash needs a collision check.",
      "The read path should avoid the database for hot links.",
      "Click counting does not belong on the redirect path.",
    ],
    caseStudyId: "url-shortener",
    lessonId: "l11",
    starterTemplateId: "url-shortener",
  },
  {
    id: "chat-application",
    title: "Design a Chat Application",
    difficulty: "Advanced",
    estMin: 60,
    problem:
      "Design a chat service where people send messages in one-to-one and group conversations, see who is online, and receive messages sent while they were away. This is an educational design exercise, not a description of any real company's architecture. The interesting parts are ordering, delivery guarantees, and fan-out to many readers.",
    requirements: [
      "Send and receive messages in one-to-one and group chats",
      "Show who is online",
      "Deliver messages sent while a user was offline",
      "Keep message order within a conversation",
      "Support media messages as well as text",
      "Search message history",
      "Stay available when one server fails",
    ],
    estimates: [
      { label: "Messages per day", value: "100M", note: "Assumption for this exercise." },
      { label: "Peak messages per second", value: "~3,500/sec", note: "Assumption: peak runs about three times the daily average." },
      { label: "Concurrent connections", value: "1M", note: "Assumption: evening peaks." },
    ],
    hints: [
      "Store before forwarding: a message that is only in memory is lost on a crash.",
      "Sequence numbers per conversation give order without a global lock.",
      "Group fan-out is the scaling problem, not sending one message.",
    ],
    caseStudyId: "chat-application",
    lessonId: "l39",
    starterTemplateId: "chat",
  },
  {
    id: "social-media-feed",
    title: "Design a Social Media Feed",
    difficulty: "Advanced",
    estMin: 60,
    problem:
      "Design the feed of a social network: people follow creators, post updates, and open the app to a ranked list of recent posts from people they follow. This is an educational design exercise. The interesting parts are fan-out, ranking, and keeping the feed fast when a popular creator posts.",
    requirements: [
      "Follow and unfollow creators",
      "Post text, images, and short video",
      "Show a ranked feed of posts from followed creators",
      "Like, comment, and share posts",
      "Load the feed quickly even for users who follow thousands of accounts",
      "Keep the feed fresh: new posts appear within seconds",
    ],
    estimates: [
      { label: "Posts per day", value: "50M", note: "Assumption for this exercise." },
      { label: "Feed reads per day", value: "2B", note: "Assumption: reads dominate writes by about 40 to 1." },
      { label: "Followers of the largest creators", value: "10M", note: "Assumption: fan-out on write breaks at this size." },
    ],
    hints: [
      "Fan-out on write is fast to read and expensive to write; fan-out on read is the opposite. Most feeds mix the two.",
      "A celebrity post needs a different path from an ordinary one.",
      "Ranking needs candidate generation before ranking: you cannot score every post.",
    ],
    caseStudyId: "social-feed",
    lessonId: "l38",
    starterTemplateId: "social-feed",
  },
  {
    id: "video-streaming",
    title: "Design a Video Streaming Platform",
    difficulty: "Expert",
    estMin: 60,
    problem:
      "Design an on-demand video service: creators upload videos, viewers watch on any device, and popular videos are watched millions of times. This is an educational design exercise. The interesting parts are turning one upload into many watchable versions, delivering video from near the viewer, and keeping playback smooth.",
    requirements: [
      "Upload videos up to 2 hours, resumable if the connection drops",
      "Watch on phones, tablets, and desktops, on fast and slow connections",
      "Playback starts quickly and rarely stalls",
      "Popular videos are watched millions of times without overloading the origin",
      "Show creators view counts and watch statistics",
      "Search videos by title and description",
    ],
    estimates: [
      { label: "Videos uploaded per day", value: "500K", note: "Assumption for this exercise." },
      { label: "Views per day", value: "1B", note: "Assumption: viewers watch far more than creators upload." },
      { label: "Peak concurrent viewers", value: "10M", note: "Assumption: evening peaks." },
      { label: "Egress at peak", value: "~25 Tbps", note: "10M viewers at an average of 2.5 Mbps each." },
    ],
    hints: [
      "One upload becomes several renditions; the original is never served.",
      "A queue between upload and transcoding absorbs bursts.",
      "The CDN carries the view load, not the origin.",
    ],
    caseStudyId: "video-sharing",
    lessonId: "l35",
    starterTemplateId: "video-streaming",
  },
  {
    id: "ride-sharing",
    title: "Design a Ride-Sharing Service",
    difficulty: "Advanced",
    estMin: 60,
    problem:
      "Design a service that matches riders with nearby drivers, tracks the trip live, and charges at the end. This is an educational design exercise. The interesting parts are location updates at scale, matching, and keeping the trip state consistent when phones lose signal.",
    requirements: [
      "Find nearby drivers for a rider's request",
      "Match a rider to one driver fairly and quickly",
      "Track the trip live on a map",
      "Handle surge pricing when demand outruns supply",
      "Charge the rider and pay the driver at trip end",
      "Show trip history for riders and drivers",
    ],
    estimates: [
      { label: "Trips per day", value: "10M", note: "Assumption for this exercise." },
      { label: "Location updates per second", value: "1M", note: "Assumption: 100K active drivers updating every few seconds at peak." },
      { label: "Peak ride requests per second", value: "~2,000/sec", note: "Assumption: evening peaks." },
    ],
    hints: [
      "Location is a spatial problem: divide the map into cells, not one global list.",
      "Matching is a queue with a timeout, not a single lookup.",
      "The trip state machine must survive a phone going offline mid-trip.",
    ],
    caseStudyId: "ride-sharing",
    lessonId: "l22",
    starterTemplateId: "ride-sharing",
  },
  {
    id: "ecommerce",
    title: "Design an E-Commerce Platform",
    difficulty: "Intermediate",
    estMin: 60,
    problem:
      "Design an online store: people browse products, add items to a cart, check out, and track orders. This is an educational design exercise. The interesting parts are inventory that must not oversell, a checkout that must not charge twice, and surviving a sale-day traffic spike.",
    requirements: [
      "Browse and search products",
      "Add items to a cart and check out",
      "Never sell more items than are in stock",
      "Never charge a customer twice for one order",
      "Show order status from placed to delivered",
      "Recommend products based on browsing",
      "Survive a sale-day traffic spike",
    ],
    estimates: [
      { label: "Orders per day", value: "1M", note: "Assumption for this exercise." },
      { label: "Peak orders per second", value: "~100/sec", note: "Assumption: sale peaks run about eight times the average." },
      { label: "Product catalogue", value: "10M items", note: "Assumption for this exercise." },
    ],
    hints: [
      "Inventory needs a reservation step between cart and payment, or overselling follows.",
      "Checkout must be idempotent: the same request twice is one order, one charge.",
      "The catalogue read path and the order write path scale differently — design them separately.",
    ],
    caseStudyId: "e-commerce",
    lessonId: "l29",
    starterTemplateId: "ecommerce",
  },
  {
    id: "notification-system",
    title: "Design a Notification System",
    difficulty: "Intermediate",
    estMin: 45,
    problem:
      "Design a service that sends notifications — email, push, and SMS — for many products, without spamming users or losing a notification that matters. This is an educational design exercise, drawn from the messaging and queue lessons. The interesting parts are delivery guarantees, user preferences, and rate limits per channel.",
    requirements: [
      "Send email, push, and SMS notifications from many products",
      "Respect each user's channel preferences and quiet hours",
      "Never send the same notification twice",
      "Retry a failed send, then give up cleanly",
      "Let users see a history of what was sent",
      "Stay within each channel's rate limits",
    ],
    estimates: [
      { label: "Notifications per day", value: "500M", note: "Assumption for this exercise." },
      { label: "Peak per second", value: "~20,000/sec", note: "Assumption: morning peaks." },
      { label: "Channels", value: "3", note: "Email, push, and SMS, each with its own limits." },
    ],
    hints: [
      "A queue between the products and the senders absorbs bursts and gives retries a home.",
      "Deduplication needs a notification id that survives a retry.",
      "Preferences are read on the send path, not baked into the queue.",
    ],
    lessonId: "l22",
    starterTemplateId: "event-driven",
  },
  {
    id: "distributed-file-storage",
    title: "Design a Distributed File Storage System",
    difficulty: "Expert",
    estMin: 60,
    problem:
      "Design a service that stores files across many machines, keeps them safe when machines fail, and serves them fast. This is an educational design exercise. The interesting parts are how files are split and placed, what happens when a machine dies, and how the system grows without downtime.",
    requirements: [
      "Store files of any size, from kilobytes to gigabytes",
      "Keep files safe when a machine fails",
      "Serve files quickly to readers near and far",
      "Support versioning: an old version stays readable",
      "Add machines without downtime or data loss",
      "Deduplicate identical files when possible",
    ],
    estimates: [
      { label: "Files stored", value: "10B", note: "Assumption for this exercise." },
      { label: "Total data", value: "10 PB", note: "Assumption: an average file of about 1 MB." },
      { label: "Reads per day", value: "5B", note: "Assumption: reads dominate writes." },
    ],
    hints: [
      "Split large files into chunks; a chunk is the unit of storage, replication, and repair.",
      "A file's chunks live on different machines, chosen by a hash, so one failure loses nothing.",
      "Metadata is a separate problem from the bytes: design the index before the storage.",
    ],
    caseStudyId: "file-storage",
    lessonId: "l12",
    starterTemplateId: "distributed-file-storage",
  },
  {
    id: "search-engine",
    title: "Design a Search Engine",
    difficulty: "Expert",
    estMin: 60,
    problem:
      "Design a search service over a large document collection: users type a few words and get ranked results in well under a second. This is an educational design exercise, drawn from the indexing and scaling lessons. The interesting parts are the index itself, ranking, and keeping results fresh as documents change.",
    requirements: [
      "Search a large collection of documents by keywords",
      "Return ranked results in under a second",
      "Support phrase search and simple filters",
      "Keep results fresh as documents are added and changed",
      "Handle spelling mistakes gracefully",
      "Show why a result ranked where it did, in general terms",
    ],
    estimates: [
      { label: "Documents indexed", value: "1B", note: "Assumption for this exercise." },
      { label: "Searches per day", value: "1B", note: "Assumption: the working size of the service." },
      { label: "Peak searches per second", value: "~30,000/sec", note: "Assumption: daytime peaks." },
    ],
    hints: [
      "An inverted index maps words to documents; the query walks the index, not the documents.",
      "Shard the index by term, and replicate each shard for reads.",
      "Ranking happens in two passes: gather candidates cheaply, then score the few that matter.",
    ],
    lessonId: "l17",
    starterTemplateId: "microservices",
  },
  {
    id: "rate-limiter",
    title: "Design a Rate Limiter",
    difficulty: "Beginner",
    estMin: 30,
    problem:
      "Design a rate limiter that protects a service from too many requests: each user gets a fair share, and anyone over the limit is told so plainly. This is an educational design exercise, drawn from the rate-limiting lesson. The interesting parts are where the limit is checked, how the count is stored, and what happens when the limiter itself fails.",
    requirements: [
      "Limit each user to a set number of requests per minute",
      "Refuse over-limit requests with a clear error",
      "Work correctly when the service runs on many servers",
      "Let different users have different limits",
      "Keep working (safely) if the limiter's own storage is slow",
    ],
    estimates: [
      { label: "Requests per day", value: "1B", note: "Assumption for this exercise." },
      { label: "Limit per user", value: "100/min", note: "Assumption: the default tier." },
      { label: "Users", value: "1M", note: "Assumption for this exercise." },
    ],
    hints: [
      "A token bucket and a fixed window behave differently at the edges of a minute — pick one and say why.",
      "The count must live somewhere every server can see, or each server enforces its own smaller limit.",
      "Fail open or fail closed? Decide, and say what breaks either way.",
    ],
    lessonId: "l20",
    starterTemplateId: "three-tier",
  },
];

export function findInterviewProblem(id: string): InterviewProblem | undefined {
  return INTERVIEW_PROBLEMS.find((problem) => problem.id === id);
}
