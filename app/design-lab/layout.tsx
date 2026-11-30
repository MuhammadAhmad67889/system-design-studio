import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Design Lab — System Design Studio",
  description: "Drag components onto a canvas, connect them, and run a small traffic simulation.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
