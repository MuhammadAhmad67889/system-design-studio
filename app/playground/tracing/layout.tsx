import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Request Tracing — Simulation Playground — System Design Studio",
  description:
    "Sampled end-to-end request traces from the live Playground simulation, with per-hop latencies and filters.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
