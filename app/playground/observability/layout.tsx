import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Observability — Simulation Playground — System Design Studio",
  description:
    "Health, latency distribution, and full-run throughput and error-rate series for the live Playground simulation.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
