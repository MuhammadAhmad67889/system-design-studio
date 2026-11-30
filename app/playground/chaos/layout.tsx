import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Chaos Lab — Simulation Playground — System Design Studio",
  description:
    "Inject failures into the live Playground simulation, compare before and after, and read an experiment report computed from the recorded run.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
