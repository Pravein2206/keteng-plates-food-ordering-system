// Shown while the sales report loads.
export default function SalesLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <p role="status" className="text-text-muted">
        Loading sales…
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
        ))}
      </div>
    </main>
  );
}
