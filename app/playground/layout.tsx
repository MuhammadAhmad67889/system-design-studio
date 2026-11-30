import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PlaygroundLoop } from "@/components/playground/PlaygroundLoop";

export const metadata: Metadata = {
  title: "Simulation Playground — System Design Studio",
  description: "A live, hands-on model of a small system under load.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <PlaygroundLoop />
      {children}
    </>
  );
}
