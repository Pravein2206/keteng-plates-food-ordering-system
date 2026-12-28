import Link from "next/link";
import { StaffLogoutButton } from "./StaffLogoutButton";

export function RiderHeader({ pathname }: { pathname: string }) {
  const signingIn = pathname === "/rider/login";
  return (
    <header className="sticky top-0 z-30 border-b border-border/90 bg-background/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-16 max-w-2xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <Link href={signingIn ? "/rider/login" : "/rider"} className="flex min-h-11 items-center gap-2">
          <span className="font-black tracking-[0.08em] text-brand-green">
            Keteng <span className="text-brand-orange">Plates</span>
          </span>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold text-brand-green">Rider</span>
        </Link>
        {signingIn ? null : <StaffLogoutButton role="rider" />}
      </div>
    </header>
  );
}
