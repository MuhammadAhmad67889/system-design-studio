/*
 * Route-level loading state: shown while a route's content loads.
 * A plain spinner with a status role, so screen readers announce it.
 */
export default function Loading() {
  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 py-20 sm:px-6"
      role="status"
    >
      <div
        className="h-10 w-10 animate-spin rounded-full border-[3px] border-line border-t-accent"
        aria-hidden
      />
      <p className="mt-4 font-display text-sm font-bold text-muted">
        Loading…
      </p>
    </div>
  );
}
