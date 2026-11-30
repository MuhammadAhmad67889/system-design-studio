import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Capacity calculator — System Design Studio",
  description: "Plug in rough numbers for a system and see the scale it implies.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
