import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Cloud cost calculator | System Design Studio",
  description: "Price an architecture on three providers from a hand-maintained, dated, illustrative dataset, and compare two architectures.",
};

export default function CostCalculatorLayout({ children }: { children: ReactNode }) {
  return children;
}
