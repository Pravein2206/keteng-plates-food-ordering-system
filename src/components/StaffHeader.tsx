"use client";

// Header for staff pages: links staff actually need, instead of the customer
// Home / Menu / Cart / Order now. The sign-in page shows the logo only.
import Link from "next/link";
import { StaffLogoutButton } from "./StaffLogoutButton";

const STAFF_LINKS = [
  { href: "/staff/orders", label: "Orders" },
  { href: "/staff/kitchen", label: "Kitchen" },
  { href: "/staff/dispatch", label: "Dispatch" },
  { href: "/staff/sales", label: "Sales" },
  { href: "/staff/menu", label: "Menu" },
];

export function StaffHeader({ pathname }: { pathname: string }) {
  const isSignInPage = pathname === "/staff/login";

  return (
    <header className="sticky top-0 z-30 border-b border-border/90 bg-background/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <Link
          href={isSignInPage ? "/staff/login" : "/staff/orders"}
          className="flex min-h-11 shrink-0 items-center gap-2"
          aria-label="Keteng Plates staff home"
        >
          <span className="text-base font-black tracking-[0.08em] text-brand-green">
            Keteng <span className="text-brand-orange">Plates</span>
          </span>
          <span className="rounded-full bg-[#edf5ef] px-2 py-0.5 text-xs font-bold text-[#1d5b45]">Staff</span>
        </Link>

        {/* Phones: logo and Sign out on the first row, the page links on the second. */}
        {isSignInPage ? null : (
          <>
            <nav
              aria-label="Staff navigation"
              className="order-last -mx-3 flex w-full flex-wrap items-center sm:order-none sm:mr-0 sm:ml-auto sm:w-auto sm:gap-1"
            >
              {STAFF_LINKS.map((link) => {
                const isActive = pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold ${
                      isActive ? "bg-surface-muted text-brand-green-dark" : "text-[#496257] hover:bg-[#f3efe7]"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
            <StaffLogoutButton />
          </>
        )}
      </div>
    </header>
  );
}
