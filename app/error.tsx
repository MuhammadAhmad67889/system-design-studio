"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

/*
 * Route-level error boundary: catches a render failure anywhere
 * below the root layout and offers a way back instead of a blank
 * page. The reset button retries the route.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Logged for the developer, never shown to the learner.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-20 sm:px-6">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-muted">
        This page failed to load. Your progress is saved in the browser,
        so trying again will not lose it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={reset}>Try again</Button>
        <Button href="/" variant="secondary">
          Back to home
        </Button>
      </div>
    </div>
  );
}
