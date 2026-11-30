import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "The curriculum — System Design Studio",
  description: "Nine chapters, forty lessons, each with an animated simulation.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
