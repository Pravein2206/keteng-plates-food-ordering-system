export default function StaffMenuLoading() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
      <p role="status" className="text-text-muted">
        Loading the menu…
      </p>
      <div className="mt-5 h-96 animate-pulse rounded-3xl bg-surface-muted" aria-hidden="true" />
    </main>
  );
}
