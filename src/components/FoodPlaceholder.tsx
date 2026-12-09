import type { CategoryKind } from "@/types/menu";

type FoodPlaceholderProps = {
  categoryKind: CategoryKind;
  compact?: boolean;
};

const kindLabel: Record<CategoryKind, string> = {
  main: "Main dish",
  add_on: "Add-on",
  drink: "Drink",
};

export function FoodPlaceholder({ categoryKind, compact = false }: FoodPlaceholderProps) {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 isolate overflow-hidden bg-[#edf5ef]"
    >
      <div className="absolute -right-7 -top-8 size-32 rounded-full bg-[#f7c9a9]/70" />
      <div className="absolute -bottom-10 -left-7 size-32 rounded-full bg-[#c5d5cb]/70" />
      <div
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-white/80 bg-[#fff8e9] shadow-[0_12px_25px_rgba(20,63,49,0.12)] ${
          compact ? "size-12 border-[5px]" : "size-16 border-[6px] sm:size-28 sm:border-[10px]"
        }`}
      >
        <div className="absolute left-1/2 top-1/2 size-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#e87932]/40" />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-[0.55rem] font-bold uppercase tracking-[0.16em] text-[#1d5b45]">
          {kindLabel[categoryKind]}
        </span>
      </div>
      {!compact ? (
        <>
          <span className="absolute left-2 top-2 size-2 rounded-full bg-[#e87932] sm:left-7 sm:top-7 sm:size-3" />
          <span className="absolute right-2 bottom-2 size-2 rounded-full bg-[#1d5b45] sm:right-10 sm:bottom-8" />
        </>
      ) : null}
    </div>
  );
}
