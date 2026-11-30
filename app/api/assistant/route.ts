/*
 * AI assistant API route (Phase 7).
 *
 * POST { mode, question?, prompt?, project?, snapshotText? }.
 * Without a key in the environment the route answers in demo mode
 * from the built-in guide. With GROQ_API_KEY (or LLM_API_KEY) set
 * it tries the live provider once; a failure, a bad response, or a
 * generate answer that fails spec validation falls back to demo
 * mode and says so. The key never reaches the client, and nothing
 * the provider returns is executed.
 */

import { NextResponse } from "next/server";
import { demoAnswer, liveAnswer, type AssistantRequest, type AssistantResponse } from "@/lib/assistant-provider";
import { validateGeneratedSpec } from "@/lib/assistant-spec";

const MODES = ["explain", "review", "generate", "simulation"] as const;

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "The request body must be a JSON object." }, { status: 400 });
  }
  const record = body as Record<string, unknown>;
  if (typeof record.mode !== "string" || !MODES.includes(record.mode as (typeof MODES)[number])) {
    return NextResponse.json({ error: "mode must be one of: explain, review, generate, simulation." }, { status: 400 });
  }
  const assistantRequest: AssistantRequest = {
    mode: record.mode as AssistantRequest["mode"],
    question: typeof record.question === "string" ? record.question : undefined,
    prompt: typeof record.prompt === "string" ? record.prompt : undefined,
    project: (record.project as AssistantRequest["project"]) ?? undefined,
    snapshotText: typeof record.snapshotText === "string" ? record.snapshotText : undefined,
  };
  const live = await liveAnswer(assistantRequest);
  if (live !== null) {
    if (assistantRequest.mode === "generate") {
      const parsed = JSON.parse(live) as unknown;
      const check = validateGeneratedSpec(parsed);
      if (check.valid) {
        const spec = parsed as AssistantResponse["spec"];
        return NextResponse.json({
          mode: "generate",
          provider: "live",
          text: spec ? `${spec.summary}\n\n${spec.nodes.length} components, ${spec.edges.length} connections.` : live,
          note: "Live model answer. Review the spec below before importing.",
          spec,
        } satisfies AssistantResponse);
      }
    } else {
      return NextResponse.json({
        mode: assistantRequest.mode,
        provider: "live",
        text: live,
        note: "Live model answer.",
      } satisfies AssistantResponse);
    }
  }
  return NextResponse.json(demoAnswer(assistantRequest) satisfies AssistantResponse);
}
