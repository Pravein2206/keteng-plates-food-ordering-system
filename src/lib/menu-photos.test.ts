import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { CategoryKind } from "@/types/menu";
import { getMenuPhoto } from "./menu-photos";

const seed = readFileSync("supabase/migrations/0002_seed_menu.sql", "utf8");
const photos = readdirSync("public/menu-images");
const menuItems = Array.from(seed.matchAll(/\('([^']+)', '([A-Z0-9]+)', '([^']+)', \d+, \d+\)/g), ([, category, code, name]) => {
  const categoryKind: CategoryKind = category.startsWith("Add On") ? "add_on" : category === "Minuman" ? "drink" : "main";
  return { code, name, categoryKind };
});

test("links only the verified owner photographs to the corresponding seeded dishes", () => {
  const matches = menuItems.flatMap((item) => {
    const path = getMenuPhoto(item);
    if (!path) return [];
    const filename = path.replace("/menu-images/", "");
    expect(photos).toContain(filename);
    return [[item.code, filename]];
  });
  expect(matches).toEqual([
    ["M1", "AyamKoreanSpicy.png"],
    ["M2", "AyamCheesy.png"],
    ["M3", "AyamKoreanCheese.png"],
    ["M4", "NasiAyamKorea.jpeg"],
    ["M5", "NasiAyamCheesy.jpeg"],
    ["M6", "NasiAyamKoreaCheesy.jpeg"],
    ["M7", "NasiAyamButtermilk.jpeg"],
    ["M8", "NasiGrepek.jpeg"],
    ["M14", "NasiAyamSambalHijo.jpeg"],
    ["M9", "ChickenChopBesoPelempang.jpeg"],
    ["M17", "NasiAyamPenyetCrispy.jpeg"],
    ["A1", "TehOIce.png"],
    ["A2", "SirapOAis.png"],
  ]);
});

test("declines a photo if a code has been repurposed or moved to another category", () => {
  expect(getMenuPhoto({ code: "M4", name: "Ayam Korean Spicy", categoryKind: "main" })).toBeUndefined();
  expect(getMenuPhoto({ code: "M4", name: "Nasi Ayam Korean", categoryKind: "add_on" })).toBeUndefined();
  expect(getMenuPhoto({ code: "MY2", name: "Ayam Cheesy", categoryKind: "add_on" })).toBeUndefined();
  expect(getMenuPhoto({ code: "M18", name: "Nasi Ayam Penyet Crispy", categoryKind: "main" })).toBeUndefined();
});

test.each([
  ["M13", "Nasi Ayam Kicap", "NasiAyamKicapGulaApongSarawak.jpeg"],
  ["M15", "Nasi Lemak Ayam Crispy", "NasiLemakAyam.jpeg"],
  ["M16", "Nasi lemak telogoreng", "NasiLemakTelorGoreng.jpeg"],
  ["M16", "Nasi Lemak Telur Goreng", "NasiLemakTelorGoreng.jpeg"],
  ["M18", "Nasi Ayam Penyet Kremes", "NasiAyamPenyetKremes(ayam potong4).jpeg"],
  ["M18", "Nasi Ayam Penyet Kremes (ayam potong 4)", "NasiAyamPenyetKremes(ayam potong4).jpeg"],
  ["M19", "Nasi Ayam Katok Brunei", "NasiKatokBrunei.jpeg"],
  ["M20", "Nasi Lele Penyet Kremes", "NasiLelePenyetKremes.jpeg"],
])("resolves the reviewed photo for %s %s", (code, name, filename) => {
  expect(photos).toContain(filename);
  expect(getMenuPhoto({ code, name, categoryKind: "main" })).toBe(`/menu-images/${encodeURIComponent(filename)}`);
});
