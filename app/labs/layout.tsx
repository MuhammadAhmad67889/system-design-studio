import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Hands-on labs — System Design Studio",
  description: "Nine guided exercises: build each system on the canvas.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
