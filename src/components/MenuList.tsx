import type { MenuCategory } from "@/types/menu";
import { getMenuPhotoPreviews } from "@/lib/menu-photos";
import { MenuCategoryNav } from "./MenuCategoryNav";
import { MenuItemCard } from "./MenuItemCard";

const riceMealsCategory = "Set Nasi Berbukit + Ayam Beso";

const categoryLabels = new Map([
  ["Set Ayam 3Ketol Beso", "Chicken sets"],
  [riceMealsCategory, "Rice meals"],
  ["Add On Ayam Crispy Beso (1 pc)", "Chicken add-ons"],
  ["Add On", "Extras"],
  ["Minuman", "Drinks"],
]);

// The whole menu, grouped by section, or a message when there is nothing to show.
export function MenuList({ categories }: { categories: MenuCategory[] }) {
  if (categories.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-[#d8d0c3] bg-white px-4 py-10 text-center text-[#627269]">
        No items on the menu right now. Please check back later.
      </p>
    );
  }

  // Show the owner’s other rice dishes for the presentation. Only live menu
  // rows go to the cart, and a live row always takes precedence over a preview.
  const liveCodes = new Set(categories.flatMap(({ items }) => items.map(({ code }) => code)));
  const photoPreviews = getMenuPhotoPreviews().filter(({ code }) => !liveCodes.has(code));

  return (
    <div>
      <MenuCategoryNav links={categories.map(({ id, name }) => ({
        href: `#category-${id}`,
        label: categoryLabels.get(name) ?? name,
      }))} />

      <div className="flex flex-col gap-10 sm:gap-14">
        {categories.map((category) => (
          <section key={category.id} id={`category-${category.id}`} aria-labelledby={`category-${category.id}-heading`} className="scroll-mt-36">
            <h2 id={`category-${category.id}-heading`} className="mb-4 text-xl font-bold tracking-tight text-brand-green-dark sm:text-2xl">
              {category.name}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {category.items.map((item) => (
                <MenuItemCard key={item.id} item={item} />
              ))}
              {category.name === riceMealsCategory && photoPreviews.map((item) => (
                <MenuItemCard key={item.code} item={item} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
