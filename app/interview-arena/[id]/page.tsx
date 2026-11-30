/*
 * One Interview Arena problem. Unknown ids 404.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { INTERVIEW_PROBLEMS, findInterviewProblem } from "@/data/interview-problems";
import ProblemPage from "./ProblemPage";

export function generateStaticParams() {
  return INTERVIEW_PROBLEMS.map((problem) => ({ id: problem.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const problem = findInterviewProblem(id);
  if (!problem) return { title: "Interview problem not found | System Design Studio" };
  return {
    title: `${problem.title} | Interview Arena`,
    description: problem.problem,
  };
}

export default async function InterviewProblemRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!findInterviewProblem(id)) notFound();
  return <ProblemPage problemId={id} />;
}
