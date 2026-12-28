"use client"; // Next.js error pages must run in the browser.

// Shown when a staff page (orders, kitchen, sales or menu) cannot load its data,
// instead of the customer "couldn't load the menu" message.
export default function StaffError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
      <div
        role="alert"
        className="rounded-3xl border border-[#efc8b7] bg-[#fff0e5] px-5 py-8 text-center"
      >
        <p className="font-semibold text-[#8b3f22]">We couldn&apos;t load this staff page.</p>
        <p className="mt-1 text-sm text-[#a94816]">Please check your internet connection and try again.</p>
        <button
          type="button"
          onClick={retry}
          className="mt-5 min-h-12 rounded-full bg-[#1d5b45] px-6 font-semibold text-white hover:bg-[#143f31]"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
