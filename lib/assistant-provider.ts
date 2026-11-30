/*
 * Provider abstraction for the assistant API route (Phase 7).
 *
 * One interface, two implementations: a demo provider that answers
 * from the built-in guide (always available, no key), and a Groq
 * provider that calls the provider's OpenAI-compatible chat API
 * when a key is present in the environment. The key never leaves
 * the server: the route reads it from `process.env`, and the
 * client only ever sees the answer text.
 *
 * The provider's JSON answer is validated the same way a
 * generated spec is — hand-rolled checks, no new dependency —
 * and a bad response falls back to demo mode instead of reaching
 * the user as if it were good.
 */

import { answerExplain, reviewArchitecture, generateSpecFromPrompt } from "@/lib/assistant";
import { answerSimulationQuestion as answerSim, parsePlaygroundSnapshot } from "@/lib/playground-snapshot";
import { validateGeneratedSpec, specToProject } from "@/lib/assistant-spec";
import type { DesignProject } from "@/lib/types";

export type AssistantMode = "explain" | "review" | "generate" | "simulation";

export interface AssistantRequest {
  mode: AssistantMode;
  question?: string;
  prompt?: string;
  project?: DesignProject;
  snapshotText?: string;
}

export interface AssistantResponse {
  mode: AssistantMode;
  provider: "demo" | "live";
  text: string;
  note: string;
  /** A generated spec, only for the generate mode when one was produced. */
  spec?: ReturnType<typeof generateSpecFromPrompt>["spec"];
  sources?: { title: string; href: string }[];
}

export function demoAnswer(request: AssistantRequest): AssistantResponse {
  if (request.mode === "explain") {
    const answer = answerExplain(request.question ?? "");
    return { mode: "explain", provider: "demo", text: answer.text, note: "Demo mode: answered from the built-in guide, not a live model.", sources: answer.sources };
  }
  if (request.mode === "review") {
    if (!request.project) {
      return { mode: "review", provider: "demo", text: "No architecture was sent to review. Open a saved Design Lab project first.", note: "Demo mode." };
    }
    const summary = reviewArchitecture(request.project);
    return { mode: "review", provider: "demo", text: summary.text, note: "Demo mode: reviewed by the validation engine, not a live model." };
  }
  if (request.mode === "generate") {
    const result = generateSpecFromPrompt(request.prompt ?? "");
    return {
      mode: "generate",
      provider: "demo",
      text: result.spec ? `${result.spec.summary}\n\n${result.spec.nodes.length} components, ${result.spec.edges.length} connections.` : result.note,
      note: result.spec ? "Demo mode: built from a built-in template. Review it below before importing." : "Demo mode.",
      spec: result.spec ?? undefined,
    };
  }
  const parsed = parsePlaygroundSnapshot(request.snapshotText ?? "");
  if (!parsed.snapshot) {
    return { mode: "simulation", provider: "demo", text: "No Playground snapshot was sent. Run the Playground first, then load the current run.", note: "Demo mode." };
  }
  return {
    mode: "simulation",
    provider: "demo",
    text: answerSim(request.question ?? "", parsed.snapshot),
    note: "Demo mode: answered from the snapshot's own numbers, not a live model.",
  };
}

/** Minimal shape of a chat-completion answer, checked by hand before use. */
function parseProviderText(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const choices = (body as Record<string, unknown>).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0] as Record<string, unknown>;
  const message = first.message as Record<string, unknown> | undefined;
  const content = message?.content;
  return typeof content === "string" && content.trim() !== "" ? content : null;
}

/**
 * Ask the live provider one question. Returns null when there is
 * no key, the call fails, or the answer does not parse — the
 * caller then falls back to demo mode and says so.
 */
export async function liveAnswer(request: AssistantRequest): Promise<string | null> {
  const key = process.env.GROQ_API_KEY ?? process.env.LLM_API_KEY;
  if (!key) return null;
  const model = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";
  const systemPrompt =
    "You are a system design tutor. Answer briefly, in plain words, from first principles. Never invent a price, a benchmark, or a fact about a real company. If you do not know, say so.";
  const userPrompt =
    request.mode === "explain"
      ? `Explain: ${request.question ?? ""}`
      : request.mode === "review"
        ? `Review this architecture (JSON): ${JSON.stringify(request.project ?? {})}`
        : request.mode === "generate"
          ? `Return a JSON architecture spec with name, summary, nodes (id, kind, label, x, y) and edges (id, source, target, kind) for: ${request.prompt ?? ""}`
          : `Answer this question about a simulation run: ${request.question ?? ""}`;
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }] }),
    });
    if (!response.ok) return null;
    const text = parseProviderText(await response.json());
    if (!text) return null;
    if (request.mode === "generate") {
      // A live answer in generate mode must be a valid spec, or it
      // is not used at all — the demo spec is the fallback.
      const parsed = JSON.parse(text) as unknown;
      const check = validateGeneratedSpec(parsed);
      if (!check.valid) return null;
      return JSON.stringify(parsed);
    }
    return text;
  } catch {
    return null;
  }
}

export { specToProject };
