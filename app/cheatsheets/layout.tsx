import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Cheatsheets — System Design Studio",
  description: "Short, scannable summaries of the ideas each lesson teaches.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
