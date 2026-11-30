"use client";

/*
 * One Interview Arena problem.
 *
 * The workspace is the Design Lab: "Open the starter" saves the
 * problem's template as a project (or reuses the one already
 * saved) and opens it on the canvas. The simulation run is the
 * Playground. Evaluation reads the saved project the candidate
 * picks, scores it against the ten-criterion rubric, and saves
 * the session locally. Trade-off notes are the candidate's own
 * words, and the rubric scores them as written.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findInterviewProblem } from "@/data/interview-problems";
import { findTemplate, templateToProject } from "@/data/lab-templates";
import { parseSavedProjects } from "@/lib/lab-flow";
import { scoreArchitecture, RUBRIC_CRITERIA, type RubricResult } from "@/lib/arena-rubric";
import {
  ARENA_SESSIONS_KEY,
  newArenaSession,
  parseArenaSessions,
  serializeArenaSessions,
  upsertArenaSession,
  type ArenaSession,
} from "@/lib/interview-sessions";
import type { DesignProject } from "@/lib/types";
import { Badge, difficultyTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select, Textarea } from "@/components/ui/FormControls";

const PROJECTS_KEY = "sds-lab-projects";

export default function InterviewProblemPage({ problemId }: { problemId: string }) {
  const problem = findInterviewProblem(problemId);
  const [projects, setProjects] = useState<DesignProject[]>([]);
  const [projectId, setProjectId] = useState("");
  const [starterId, setStarterId] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [evaluation, setEvaluation] = useState<RubricResult | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    // One-time load after mount: localStorage does not exist during
    // the server render, so reading it here keeps the first client
    // render identical to the server HTML (no hydration mismatch).
    if (!problem) return;
    const saved = parseSavedProjects(window.localStorage.getItem(PROJECTS_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjects(saved);
    const starter = saved.find((entry) => entry.id === `template-${problem.starterTemplateId}`);
    if (starter) {
      setStarterId(starter.id);
      setProjectId(starter.id);
    }
    const sessions = parseArenaSessions(window.localStorage.getItem(ARENA_SESSIONS_KEY));
    const session = sessions.find((entry) => entry.problemId === problem.id);
    if (session) {
      setNotes(session.tradeoffNotes);
      setEvaluation(session.evaluation);
      if (session.projectId) setProjectId(session.projectId);
    }
  }, [problem]);

  if (!problem) notFound();

  function saveSession(patch: Partial<ArenaSession>) {
    try {
      const sessions = parseArenaSessions(window.localStorage.getItem(ARENA_SESSIONS_KEY));
      const existing = sessions.find((entry) => entry.problemId === problem!.id) ?? newArenaSession(problem!.id);
      const next: ArenaSession = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      window.localStorage.setItem(ARENA_SESSIONS_KEY, serializeArenaSessions(upsertArenaSession(sessions, next)));
    } catch {
      setMessage("Could not save the session: this browser's storage refused the write.");
    }
  }

  function openStarter() {
    const template = findTemplate(problem!.starterTemplateId);
    if (!template) return;
    const project = templateToProject(template);
    try {
      const saved = parseSavedProjects(window.localStorage.getItem(PROJECTS_KEY));
      if (!saved.some((entry) => entry.id === project.id)) {
        saved.push(project);
        window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(saved));
        setProjects(saved);
      }
      setStarterId(project.id);
      setProjectId(project.id);
      setMessage(`Starter “${template.name}” is ready in the Design Lab.`);
    } catch {
      setMessage("Could not save the starter: this browser's storage is full.");
    }
  }

  function addNote() {
    if (noteDraft.trim() === "") return;
    const next = [...notes, noteDraft.trim()];
    setNotes(next);
    setNoteDraft("");
    saveSession({ tradeoffNotes: next });
  }

  function runEvaluation() {
    const project = projects.find((entry) => entry.id === projectId);
    if (!project) {
      setMessage("Choose a saved Design Lab project to evaluate.");
      return;
    }
    const result = scoreArchitecture(project, notes);
    setEvaluation(result);
    saveSession({ projectId: project.id, tradeoffNotes: notes, evaluation: result });
    setMessage(`Evaluated “${project.name}”: ${result.total} of ${result.max} points (${result.percent}%).`);
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-sm"><Link className="underline" href="/interview-arena">← All problems</Link></p>
      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={difficultyTone(problem.difficulty)}>{problem.difficulty}</Badge>
          <span className="text-sm text-muted">About {problem.estMin} minutes</span>
        </div>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{problem.title}</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted">{problem.problem}</p>
      </header>

      <section aria-label="Requirements" className="mt-8">
        <h2 className="text-xl font-bold">Requirements</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed sm:text-base">
          {problem.requirements.map((requirement) => (
            <li key={requirement}>{requirement}</li>
          ))}
        </ul>
      </section>

      <section aria-label="Scale assumptions" className="mt-8">
        <h2 className="text-xl font-bold">Scale assumptions</h2>
        <p className="mt-1 text-sm text-muted">Assumptions chosen for this exercise, not measurements from a real system.</p>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {problem.estimates.map((estimate) => (
            <Card key={estimate.label} className="p-4">
              <dt className="text-sm font-bold">{estimate.label}</dt>
              <dd className="mt-1 text-lg font-bold">{estimate.value}</dd>
              <dd className="mt-1 text-sm text-muted">{estimate.note}</dd>
            </Card>
          ))}
        </dl>
      </section>

      <section aria-label="Hints" className="mt-8">
        <h2 className="text-xl font-bold">Hints</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed">
          {problem.hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
        {problem.caseStudyId && (
          <p className="mt-3 text-sm">Worked design: <Link className="font-bold underline" href={`/case-studies/${problem.caseStudyId}`}>read the case study</Link></p>
        )}
        {problem.lessonId && (
          <p className="mt-1 text-sm">Re-read first: <Link className="font-bold underline" href={`/learn/${problem.lessonId}`}>lesson {problem.lessonId}</Link></p>
        )}
      </section>

      <section aria-label="Design workspace" className="mt-8">
        <h2 className="text-xl font-bold">Design workspace</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Design in the Design Lab — the same editor you already know. The starter opens as a real project you can edit, save, and evaluate.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={openStarter}>Open the starter in the Design Lab</Button>
          {starterId !== "" && (
            <Button variant="secondary" href={`/design-lab?project=${starterId}`}>Go to the starter on the canvas</Button>
          )}
          <Button variant="secondary" href="/playground">Run a simulation in the Playground</Button>
        </div>
      </section>

      <section aria-label="Trade-offs" className="mt-8">
        <h2 className="text-xl font-bold">Your trade-offs</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">Write down the real trade-offs in your design, both sides each. The rubric scores these notes as written — a graph cannot show what you were thinking.</p>
        <div className="mt-4 flex flex-col gap-3">
          <Textarea value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} rows={3} placeholder="Example: A cache in front of the database trades freshness for speed — a deleted link can linger until it expires." aria-label="Write a trade-off" />
          <div><Button variant="secondary" onClick={addNote} disabled={noteDraft.trim() === ""}>Add this trade-off</Button></div>
        </div>
        {notes.length > 0 && (
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed">
            {notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Evaluation" className="mt-8">
        <h2 className="text-xl font-bold">Evaluation</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Scored against the ten-criterion rubric, from the saved design you pick. Each criterion shows the evidence it was scored from. This is practice, not a real interview.
        </p>
        {projects.length === 0 ? (
          <p className="mt-4 text-sm">No saved Design Lab projects yet — open the starter above first.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label className="block flex-1 text-sm font-bold">Design to evaluate
              <Select className="mt-1 font-normal" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name} ({project.nodes.length} components)</option>
                ))}
              </Select>
            </label>
            <div className="flex items-end"><Button onClick={runEvaluation}>Evaluate this design</Button></div>
          </div>
        )}
        {message && <p className="mt-3 text-sm font-bold" role="status">{message}</p>}
        {evaluation && (
          <Card className="mt-6 p-5 sm:p-6">
            <h3 className="text-lg font-bold">Result: {evaluation.total} of {evaluation.max} points ({evaluation.percent}%)</h3>
            <p className="mt-1 text-sm text-muted">Computed from your design and your trade-off notes. A real interviewer would also judge how you explain and adapt — this score cannot do that.</p>
            <ol className="mt-4 space-y-3">
              {evaluation.scores.map((entry) => (
                <li key={entry.criterionId} className="text-sm leading-relaxed">
                  <span className="font-bold">{entry.title}: {entry.score} / {entry.max}</span> — {entry.evidence}
                </li>
              ))}
            </ol>
            <p className="mt-4 text-sm"><Link className="font-bold underline" href="/interview-arena">Back to all problems</Link></p>
          </Card>
        )}
      </section>

      <section aria-label="Rubric reminder" className="mt-8">
        <h2 className="text-xl font-bold">Rubric reminder</h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-muted">
          {RUBRIC_CRITERIA.map((criterion) => (
            <li key={criterion.id}><span className="font-bold text-ink">{criterion.title}:</span> {criterion.full}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
