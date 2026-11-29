"use client";

/*
 * CopyButton: copies a short piece of text to the clipboard and says
 * so out loud for screen readers. The async clipboard API is tried
 * first; older browsers fall back to a hidden textarea and execCommand.
 * The label stays "Copy" until a copy succeeds or fails, then returns
 * to "Copy" after a short pause.
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

/** Copy text, using the async clipboard API with a textarea fallback. */
async function copyText(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the textarea method below.
    }
  }
  // Browsers without the async clipboard API, or pages without
  // clipboard permission, can still copy from a selected textarea.
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  document.body.removeChild(area);
  return copied;
}

interface CopyButtonProps {
  /** The exact text placed on the clipboard. */
  text: string;
  /** Accessible name, e.g. "Copy formula: L = λW". */
  label: string;
}

export function CopyButton({ text, label }: CopyButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear the reset timer if the button unmounts mid-countdown.
  useEffect(() => {
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);

  async function handleCopy() {
    const ok = await copyText(text);
    setStatus(ok ? "copied" : "failed");
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus("idle"), 1500);
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={handleCopy}
        aria-label={label}
        className="shrink-0"
      >
        {status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : "Copy"}
      </Button>
      <span aria-live="polite" className="sr-only">
        {status === "copied"
          ? "Copied to clipboard"
          : status === "failed"
            ? "Copy failed. Select the text and copy it manually."
            : ""}
      </span>
    </>
  );
}
