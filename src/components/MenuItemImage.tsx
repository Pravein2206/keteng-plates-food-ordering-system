import Image from "next/image";
import { getMenuPhoto, type PhotoMenuItem } from "@/lib/menu-photos";
import { FoodPlaceholder } from "./FoodPlaceholder";

export function MenuItemImage({ item, compact = false }: { item: PhotoMenuItem; compact?: boolean }) {
  const photo = getMenuPhoto(item);

  return (
    <div
      className={`relative isolate overflow-hidden rounded-xl bg-surface-muted ${
        compact ? "size-16 shrink-0 sm:size-20" : "min-h-24 w-24 sm:aspect-[4/3] sm:min-h-0 sm:w-full"
      }`}
    >
      {photo ? (
        <Image
          src={photo}
          alt={compact ? "" : `Photo of ${item.name}`}
          fill
          sizes={compact ? "(max-width: 639px) 64px, 80px" : "(max-width: 639px) 96px, (max-width: 1023px) 50vw, 350px"}
          className={item.categoryKind === "drink" ? "menu-photo bg-white object-contain" : "menu-photo object-cover"}
        />
      ) : (
        <FoodPlaceholder categoryKind={item.categoryKind} compact={compact} />
      )}
    </div>
  );
}
