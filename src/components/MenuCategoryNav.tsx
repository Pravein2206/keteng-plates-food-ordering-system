"use client";

import { useSyncExternalStore } from "react";

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getHash() {
  return window.location.hash;
}

function getServerHash() {
  return "";
}

export function MenuCategoryNav({ links }: { links: readonly { href: string; label: string }[] }) {
  const currentHash = useSyncExternalStore(subscribeToHash, getHash, getServerHash);

  return (
    <nav
      aria-label="Menu categories"
      className="sticky top-16 z-20 -mx-4 mb-7 flex gap-2 overflow-x-auto border-b border-border bg-background/95 px-4 py-2 backdrop-blur [scrollbar-color:#bacac0_transparent] [scrollbar-width:thin] sm:mx-0 sm:px-1"
    >
      {links.map(({ href, label }) => (
        <a
          key={href}
          href={href}
          aria-current={href === currentHash ? "location" : undefined}
          className="touch-feedback inline-flex min-h-11 shrink-0 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-brand-green hover:border-brand-green hover:bg-surface-muted aria-[current=location]:border-brand-green aria-[current=location]:bg-brand-green aria-[current=location]:text-white"
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
