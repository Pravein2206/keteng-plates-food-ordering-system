// Shown while the kitchen totals load (e.g. after picking another day).
export default function KitchenLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
      <p role="status" className="text-[#627269]">
        Loading kitchen totals…
      </p>
      <div className="mt-5 grid gap-5 md:grid-cols-2" aria-hidden="true">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-40 animate-pulse rounded-3xl bg-[#f3efe7]" />
        ))}
      </div>
    </main>
  );
}
