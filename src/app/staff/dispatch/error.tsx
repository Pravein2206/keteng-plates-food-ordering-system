"use client";

export default function DispatchError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
      <div role="alert" className="rounded-3xl bg-brand-orange-soft p-6 text-center text-[#8b3f22]">
        <p className="font-semibold">Could not load dispatch orders.</p>
        <button onClick={retry} className="mt-4 min-h-12 rounded-xl bg-brand-green px-5 font-bold text-white">
          Try again
        </button>
      </div>
    </main>
  );
}
