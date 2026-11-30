import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Case Studies — System Design Studio",
  description: "Real systems, broken down the way an interviewer would.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
