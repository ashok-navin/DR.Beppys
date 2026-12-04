"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Single source for the wishlist (product ids in localStorage "drbeepys_wishlist").
 * Every heart on the page stays in sync through the "wishlistUpdated" event (also fired across tabs via "storage").
 */
const KEY = "drbeepys_wishlist";
const EVENT = "wishlistUpdated";

export function readWishlist(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function writeWishlist(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(Array.from(new Set(ids))));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // storage unavailable (private mode): the heart still toggles for this page view
  }
}

export function useWishlist() {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setIds(readWishlist());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const has = useCallback((id: string) => ids.includes(id), [ids]);

  /** Toggles a product and returns the new state (true = now saved). */
  const toggle = useCallback((id: string): boolean => {
    const current = readWishlist();
    const saved = !current.includes(id);
    writeWishlist(saved ? [...current, id] : current.filter((x) => x !== id));
    return saved;
  }, []);

  const remove = useCallback((id: string) => writeWishlist(readWishlist().filter((x) => x !== id)), []);
  const clear = useCallback(() => writeWishlist([]), []);

  return { ids, has, toggle, remove, clear, count: ids.length };
}
