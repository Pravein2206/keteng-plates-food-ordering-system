import type { MenuItem } from "@/types/menu";

export type PhotoMenuItem = Pick<MenuItem, "code" | "name" | "categoryKind">;

type MenuPhoto = {
  name: string;
  aliases?: readonly string[];
  categoryKind: PhotoMenuItem["categoryKind"];
  file: string;
};

// Check the menu code, category and dish name against the owner-provided menu
// and photos so a repurposed code never shows a different dish.
const menuPhotos = new Map<string, MenuPhoto>([
  ["M1", { name: "Ayam Korean Spicy", categoryKind: "main", file: "AyamKoreanSpicy.png" }],
  ["M2", { name: "Ayam Cheesy", categoryKind: "main", file: "AyamCheesy.png" }],
  ["M3", { name: "Ayam Korean Cheese", categoryKind: "main", file: "AyamKoreanCheese.png" }],
  ["M4", { name: "Nasi Ayam Korean", categoryKind: "main", file: "NasiAyamKorea.jpeg" }],
  ["M5", { name: "Nasi Ayam Cheesy", categoryKind: "main", file: "NasiAyamCheesy.jpeg" }],
  ["M6", { name: "Nasi Ayam Korean Cheese", categoryKind: "main", file: "NasiAyamKoreaCheesy.jpeg" }],
  ["M7", { name: "Nasi Ayam Buttermilk", categoryKind: "main", file: "NasiAyamButtermilk.jpeg" }],
  ["M8", { name: "Nasi Ayam Grepek Berapi", categoryKind: "main", file: "NasiGrepek.jpeg" }],
  ["M14", { name: "Nasi Ayam Sambal Ijo", categoryKind: "main", file: "NasiAyamSambalHijo.jpeg" }],
  ["M9", { name: "Chicken Chop Beso Pelempang", categoryKind: "main", file: "ChickenChopBesoPelempang.jpeg" }],
  ["M17", { name: "Nasi Ayam Penyet Crispy", categoryKind: "main", file: "NasiAyamPenyetCrispy.jpeg" }],
  ["M13", { name: "Nasi Ayam Kicap", aliases: ["Nasi Ayam Kicap Gula Apong Sarawak"], categoryKind: "main", file: "NasiAyamKicapGulaApongSarawak.jpeg" }],
  ["M15", { name: "Nasi Lemak Ayam Crispy", aliases: ["Nasi Lemak Ayam"], categoryKind: "main", file: "NasiLemakAyam.jpeg" }],
  ["M16", { name: "Nasi Lemak Telo Goreng", aliases: ["Nasi Lemak Telur Goreng", "Nasi Lemak Telor Goreng"], categoryKind: "main", file: "NasiLemakTelorGoreng.jpeg" }],
  ["M18", { name: "Nasi Ayam Penyet Kremes", aliases: ["Nasi Ayam Penyet Kremes (Ayam Potong 4)"], categoryKind: "main", file: "NasiAyamPenyetKremes(ayam potong4).jpeg" }],
  ["M19", { name: "Nasi Ayam Katok Brunei", aliases: ["Nasi Katok Brunei"], categoryKind: "main", file: "NasiKatokBrunei.jpeg" }],
  ["M20", { name: "Nasi Lele Penyet Kremes", categoryKind: "main", file: "NasiLelePenyetKremes.jpeg" }],
  ["A1", { name: "Teh O Ais", categoryKind: "drink", file: "TehOIce.png" }],
  ["A2", { name: "Sirap Ais", categoryKind: "drink", file: "SirapOAis.png" }],
]);

function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[\s()-]+/g, "");
}

export function getMenuPhotoPreviews(): PhotoMenuItem[] {
  const previewCodes = ["M13", "M15", "M16", "M18", "M19", "M20"];

  return previewCodes.flatMap((code) => {
    const photo = menuPhotos.get(code);
    return photo ? [{ code, name: photo.name, categoryKind: photo.categoryKind }] : [];
  });
}

export function getMenuPhoto(item: PhotoMenuItem): string | undefined {
  const photo = menuPhotos.get(item.code);
  if (!photo || photo.categoryKind !== item.categoryKind) return undefined;

  const expectedNames = [photo.name, ...(photo.aliases ?? [])];
  const name = normaliseName(item.name);
  if (!expectedNames.some((expected) => normaliseName(expected) === name)) return undefined;

  return `/menu-images/${encodeURIComponent(photo.file)}`;
}
