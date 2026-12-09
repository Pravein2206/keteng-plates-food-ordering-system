import { connection } from "next/server";
import { Suspense } from "react";
import { UiIcon } from "@/components/UiIcon";
import { CartBar } from "@/components/CartBar";
import { HeroFoodPhotos } from "@/components/HeroFoodPhotos";
import { MenuList } from "@/components/MenuList";
import { MenuSkeleton } from "@/components/MenuSkeleton";
import { SavedOrderNotice } from "@/components/SavedOrderNotice";
import { allMenuItems, getMenu } from "@/lib/menu";
import { createClient } from "@/lib/supabase/server";

// Start the Supabase menu lookup after the request so availability is current.
async function Menu() {
  await connection();
  const supabase = await createClient();
  const categories = await getMenu(supabase);
  return (
    <>
      <MenuList categories={categories} />
      <CartBar menuItems={allMenuItems(categories)} />
    </>
  );
}

export default function Home() {
  return (
    <main className="flex-1 pb-32">
      <section className="mx-auto w-full max-w-6xl px-4 pt-5 pb-9 sm:px-6 sm:pt-8 sm:pb-14 lg:px-8">
        <SavedOrderNotice />
        <div className="home-hero relative isolate grid min-h-[29rem] overflow-hidden rounded-[1.75rem] shadow-panel md:min-h-[27rem] lg:min-h-[29rem]">
          <div className="hero-reveal relative z-10 mb-40 flex flex-col items-start self-start px-6 pt-8 text-white sm:px-9 sm:pt-11 md:mb-0 md:max-w-[60%] md:self-center md:py-12 lg:px-12">
            <p className="text-xs font-bold tracking-[0.14em] text-[#ffc39e] uppercase">Bonda Keteng Enterprise</p>
            <h1 className="mt-3 text-[clamp(2.25rem,4.7vw,3.65rem)] leading-[1.05] font-bold tracking-[-0.04em]">
              Local favourites,
              <span className="block text-[#ffc39e]">delivered.</span>
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#e1eee5] sm:text-base">
              Choose a meal from Keteng Plates and pick a delivery batch that works for you.
            </p>
            <a href="#menu" className="hero-menu-link touch-feedback mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-orange-soft px-5 font-bold text-brand-green-dark hover:bg-white">
              Browse menu <UiIcon name="arrow-up-right" size={18} />
            </a>
          </div>
          <HeroFoodPhotos />
        </div>
      </section>

      <section id="menu" aria-labelledby="menu-heading" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 sm:px-6 lg:px-8">
        <h2 id="menu-heading" className="mb-2 text-3xl font-bold tracking-tight text-brand-green-dark sm:text-4xl">Menu</h2>
        <Suspense fallback={<MenuSkeleton />}>
          <Menu />
        </Suspense>
      </section>
    </main>
  );
}
