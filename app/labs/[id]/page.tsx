import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReactFlowProvider } from "@xyflow/react";
import { allLabs, getLab } from "@/lib/labs";
import LabRunner from "@/components/lab/LabRunner";

export function generateStaticParams() {
  return allLabs.map((lab) => ({ id: lab.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const lab = getLab(id);
  if (!lab) return { title: "Lab not found | System Design Studio" };
  return {
    title: `Lab ${lab.number}: ${lab.title} | System Design Studio`,
    description: lab.goal,
  };
}

export default async function LabPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lab = getLab(id);
  if (!lab) notFound();

  return (
    <ReactFlowProvider>
      <LabRunner lab={lab} />
    </ReactFlowProvider>
  );
}
