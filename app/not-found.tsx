import { Button } from "@/components/ui/Button";

/*
 * Branded 404. Unknown lesson, cheatsheet, case-study and lab ids all
 * land here through notFound(), so the copy stays generic on purpose.
 */
export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
      <div className="border-2 border-ink bg-plate px-6 py-10 text-center text-on-plate sm:px-10">
        <p className="font-display text-6xl font-bold tabular-nums text-amber">
          404
        </p>
        <h1 className="mt-4 font-display text-2xl font-bold">
          This page is not on the map
        </h1>
        <p className="mx-auto mt-3 max-w-md leading-relaxed text-on-plate/80">
          The lesson, cheatsheet, case study or lab you asked for does not
          exist, or it moved. Pick up where you left off instead.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button href="/learn" variant="primary">
            Back to Learn
          </Button>
          <Button href="/" variant="secondary">
            Go home
          </Button>
        </div>
      </div>
    </div>
  );
}
