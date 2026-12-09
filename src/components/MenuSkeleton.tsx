// Grey placeholder rows shown while the menu loads.
export function MenuSkeleton() {
  return (
    <div role="status" aria-live="polite" className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
      <span className="sr-only">Loading menu…</span>
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="h-32 animate-pulse rounded-2xl bg-surface-muted sm:h-72 sm:rounded-3xl"
        />
      ))}
    </div>
  );
}
