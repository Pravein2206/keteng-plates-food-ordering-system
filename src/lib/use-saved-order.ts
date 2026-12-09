import { useEffect, useMemo, useSyncExternalStore } from "react";
import { getBrowserStorage } from "@/lib/cart-storage";
import { loadSavedOrder, parseSavedOrder, PENDING_ORDER_STORAGE_KEY } from "@/lib/pending-order";

const subscribe = () => () => {};
const getServerSnapshot = () => undefined;

function getSavedOrderSnapshot(): string | null {
  try {
    return getBrowserStorage()?.getItem(PENDING_ORDER_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function useSavedOrder() {
  const savedText = useSyncExternalStore(subscribe, getSavedOrderSnapshot, getServerSnapshot);
  const order = useMemo(() => (savedText === undefined ? undefined : parseSavedOrder(savedText)), [savedText]);
  useEffect(() => {
    if (savedText && order === null) loadSavedOrder(getBrowserStorage());
  }, [order, savedText]);
  return order;
}
