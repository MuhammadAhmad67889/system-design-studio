import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveAnswer, type AssistantRequest } from "@/lib/assistant-provider";

const explainRequest: AssistantRequest = {
  mode: "explain",
  question: "What is a load balancer?",
};

/** A fetch stub that answers with the given parsed JSON body. */
function stubFetch(body: unknown, ok = true) {
  return vi.fn().mockResolvedValue({
    ok,
    json: () => Promise.resolve(body),
  });
}

function validChoice(content: string) {
  return { choices: [{ message: { content } }] };
}

describe("liveAnswer falls back when the provider answer is bad", () => {
  const originalKey = process.env.GROQ_API_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.GROQ_API_KEY = "test-key";
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalKey;
    }
    delete process.env.LLM_API_KEY;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns null with no key, without calling the provider", async () => {
    delete process.env.GROQ_API_KEY;
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns null when the provider returns no choices", async () => {
    globalThis.fetch = stubFetch({ choices: [] }) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns null when choices is not an array", async () => {
    globalThis.fetch = stubFetch({ choices: "nope" }) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns null when the message content is not a string", async () => {
    globalThis.fetch = stubFetch({
      choices: [{ message: { content: 42 } }],
    }) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns null when the content is blank", async () => {
    globalThis.fetch = stubFetch(validChoice("   ")) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns null when the body is not an object at all", async () => {
    globalThis.fetch = stubFetch("just a string") as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns null on a failed HTTP status", async () => {
    globalThis.fetch = stubFetch({ error: "bad key" }, false) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns null when the network call itself throws", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("down")) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBeNull();
  });

  it("returns the text when the provider answer parses", async () => {
    globalThis.fetch = stubFetch(
      validChoice("A load balancer spreads requests across servers."),
    ) as unknown as typeof fetch;
    expect(await liveAnswer(explainRequest)).toBe(
      "A load balancer spreads requests across servers.",
    );
  });

  it("returns null when a generate answer is not JSON at all", async () => {
    globalThis.fetch = stubFetch(
      validChoice("Here is a design in plain words, no JSON."),
    ) as unknown as typeof fetch;
    expect(
      await liveAnswer({ mode: "generate", prompt: "a chat app" }),
    ).toBeNull();
  });

  it("returns null when a generate answer is JSON but not a valid spec", async () => {
    globalThis.fetch = stubFetch(
      validChoice(JSON.stringify({ name: "x", nodes: [{ id: "n1", kind: "nope" }] })),
    ) as unknown as typeof fetch;
    expect(
      await liveAnswer({ mode: "generate", prompt: "a chat app" }),
    ).toBeNull();
  });

  it("returns the spec JSON when a generate answer is a valid spec", async () => {
    const spec = {
      name: "Chat",
      summary: "A small chat design.",
      nodes: [
        { id: "n1", kind: "client", label: "Users", x: 0, y: 0 },
        { id: "n2", kind: "server", label: "App Server", x: 240, y: 0 },
      ],
      edges: [{ id: "e1", source: "n1", target: "n2", kind: "request" }],
    };
    globalThis.fetch = stubFetch(
      validChoice(JSON.stringify(spec)),
    ) as unknown as typeof fetch;
    const answer = await liveAnswer({ mode: "generate", prompt: "a chat app" });
    expect(answer).not.toBeNull();
    expect(JSON.parse(answer as string)).toEqual(spec);
  });
});
