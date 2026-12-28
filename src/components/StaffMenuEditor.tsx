"use client";

// Staff menu editor (US09). Each item saves on its own:
// - "Available / Sold out" saves with one tap
// - a new price is typed, then saved with the Save button
// The screen only shows a new value once the database has confirmed it.
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { INVALID_PRICE_MESSAGE } from "@/lib/menu-edit";
import { formatRinggit, parseRinggit } from "@/lib/money";
import type { MenuCategory, MenuItem } from "@/types/menu";

type Message = { kind: "saved" | "error"; text: string; signIn?: boolean };

const toPriceText = (sen: number) => formatRinggit(sen).slice(2);

function MenuItemEditor({ item }: { item: MenuItem }) {
  // The last values confirmed by the database.
  const [saved, setSaved] = useState({ priceSen: item.priceSen, isAvailable: item.isAvailable });
  const [priceText, setPriceText] = useState(toPriceText(item.priceSen));
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const priceId = `price-${item.id}`;
  const messageId = `message-${item.id}`;
  const hasNewPrice = parseRinggit(priceText) !== saved.priceSen;

  const save = async (body: object, describe: (next: typeof saved) => string) => {
    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/staff/menu/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => null)) as {
        error?: string;
        item?: Partial<typeof saved> | null;
      } | null;

      if (response.ok && result?.item) {
        const next = { ...saved, ...result.item };
        setSaved(next);
        if (result.item.priceSen !== undefined) setPriceText(toPriceText(result.item.priceSen));
        setMessage({ kind: "saved", text: describe(next) });
        return;
      }
      if (response.status === 409 && result?.item) {
        const latest = { ...saved, ...result.item };
        setSaved(latest);
        setPriceText(toPriceText(latest.priceSen));
      }
      setMessage({
        kind: "error",
        text: `${item.name}: ${result?.error ?? "Could not save the change. Please try again."}`,
        signIn: response.status === 401,
      });
    } catch {
      setMessage({ kind: "error", text: `${item.name}: Could not save. Check your connection and try again.` });
    } finally {
      setIsSaving(false);
    }
  };

  const savePrice = (event: FormEvent) => {
    event.preventDefault();
    if (parseRinggit(priceText) === null) {
      setMessage({ kind: "error", text: `${item.name}: ${INVALID_PRICE_MESSAGE}` });
      return;
    }
    void save(
      { price: priceText.trim(), expectedPriceSen: saved.priceSen },
      (next) => `Saved. ${item.name} is now ${formatRinggit(next.priceSen)}.`,
    );
  };

  const toggleAvailability = () =>
    void save(
      { isAvailable: !saved.isAvailable, expectedIsAvailable: saved.isAvailable },
      (next) => `Saved. ${item.name} is now ${next.isAvailable ? "available" : "sold out"}.`,
    );

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p className="min-w-0 flex-1 basis-52 font-semibold wrap-anywhere text-brand-green-dark">
          <span className="mr-2 text-sm font-normal text-text-muted">{item.code}</span>
          {item.name}
        </p>
        <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:w-auto">
          <form onSubmit={savePrice} noValidate className="flex items-center gap-2">
            <label htmlFor={priceId} className="text-sm font-semibold text-text-muted">
              RM<span className="sr-only"> price for {item.name}</span>
            </label>
            <input
              id={priceId}
              inputMode="decimal"
              autoComplete="off"
              value={priceText}
              disabled={isSaving}
              onChange={(event) => {
                setPriceText(event.target.value);
                setMessage(null);
              }}
              aria-invalid={message?.kind === "error" && parseRinggit(priceText) === null}
              aria-describedby={message ? messageId : undefined}
              className="min-h-11 w-24 rounded-xl border border-border bg-white px-3 text-base tabular-nums aria-invalid:border-brand-rust"
            />
            {hasNewPrice ? (
              <button
                type="submit"
                disabled={isSaving}
                className="touch-feedback min-h-11 rounded-xl bg-brand-green px-4 text-sm font-bold text-white hover:bg-brand-green-dark disabled:cursor-wait disabled:opacity-60"
              >
                Save<span className="sr-only"> price for {item.name}</span>
              </button>
            ) : null}
          </form>
          <button
            type="button"
            role="switch"
            aria-checked={saved.isAvailable}
            aria-label={`${item.name} available`}
            disabled={isSaving}
            onClick={toggleAvailability}
            className="touch-feedback ml-auto flex min-h-11 items-center gap-2 text-sm font-semibold disabled:cursor-wait disabled:opacity-60"
          >
            <span className={`w-16 text-right ${saved.isAvailable ? "text-brand-green" : "text-brand-rust"}`}>
              {saved.isAvailable ? "Available" : "Sold out"}
            </span>
            <span
              aria-hidden="true"
              className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${
                saved.isAvailable ? "justify-end bg-brand-green" : "justify-start bg-[#b9b3a8]"
              }`}
            >
              <span className="size-5 rounded-full bg-white" />
            </span>
          </button>
        </div>
      </div>
      {message ? (
        <p
          id={messageId}
          role={message.kind === "error" ? "alert" : "status"}
          className={`state-enter mt-2 text-sm font-medium ${
            message.kind === "error" ? "text-brand-rust" : "text-brand-green"
          }`}
        >
          {message.text}{" "}
          {message.signIn ? (
            <Link href="/staff/login" className="font-bold underline underline-offset-4">
              Sign in
            </Link>
          ) : null}
        </p>
      ) : null}
    </li>
  );
}

export function StaffMenuEditor({ categories }: { categories: MenuCategory[] }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
      <h1 className="text-3xl font-bold tracking-tight text-brand-green-dark">Edit menu</h1>
      <p className="mt-1 text-text-muted">Customers see your changes the next time they open the menu.</p>
      {categories.length === 0 ? (
        <p className="mt-5 rounded-2xl border border-dashed border-border bg-surface px-4 py-10 text-center text-text-muted">
          There are no menu items yet.
        </p>
      ) : (
        categories.map((category) => (
          <section
            key={category.id}
            aria-labelledby={`category-${category.id}`}
            className="mt-5 rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6"
          >
            <h2 id={`category-${category.id}`} className="text-lg font-bold text-brand-green-dark">
              {category.name}
            </h2>
            <ul className="mt-1 divide-y divide-border">
              {category.items.map((item) => (
                <MenuItemEditor key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
