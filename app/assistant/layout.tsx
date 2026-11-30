import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "AI Assistant | System Design Studio",
  description: "Explain components, review a design, generate an architecture, and ask about a Playground run. Demo mode answers from the built-in guide.",
};

export default function AssistantLayout({ children }: { children: ReactNode }) {
  return children;
}
