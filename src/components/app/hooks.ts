"use client";
import { useCallback, useState } from "react";

/** Debounced-ish filter state with page reset. */
export function useFilters<T extends Record<string, string | number | undefined>>(init: T) {
  const [f, setF] = useState<T & { page: number }>({ ...init, page: 1 });
  const set = useCallback((patch: Partial<T & { page: number }>) => setF((o) => ({ ...o, ...patch, page: "page" in patch ? (patch.page as number) : 1 })), []);
  return [f, set] as const;
}
