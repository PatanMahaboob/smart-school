"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useApi } from "@/lib/api";

export type Child = { id: string; firstName: string; lastName: string; admissionNo: string; className: string; rollNo: number | null; photoFileId: string | null };
type Ctx = { children: Child[] | undefined; child: Child | null; setChildId: (id: string) => void; error: unknown };
const C = createContext<Ctx | null>(null);
export const useChild = () => useContext(C)!;

/** Parent multi-child switching. The selection is only a UI preference: every API re-checks guardianship server-side. */
export function ChildProvider({ children: kids }: { children: React.ReactNode }) {
  const { data, error } = useApi<Child[]>("/api/portal/students");
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!data?.length) return;
    const saved = typeof window !== "undefined" ? localStorage.getItem("portal.child") : null;
    setId(data.some((c) => c.id === saved) ? saved : data[0].id);
  }, [data]);
  const setChildId = (v: string) => { setId(v); localStorage.setItem("portal.child", v); };
  return <C.Provider value={{ children: data, child: data?.find((c) => c.id === id) ?? null, setChildId, error }}>{kids}</C.Provider>;
}

export function ChildSwitcher() {
  const { children, child, setChildId } = useChild();
  if (!children || children.length === 0) return null;
  if (children.length === 1) return <p className="truncate text-sm"><span className="font-semibold">{child?.firstName} {child?.lastName}</span> <span className="text-slate-500">· {child?.className}</span></p>;
  return (
    <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Select child">
      {children.map((c) => (
        <button key={c.id} role="tab" aria-selected={c.id === child?.id} onClick={() => setChildId(c.id)}
          className={`rounded-full px-3 py-1 text-sm whitespace-nowrap ${c.id === child?.id ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
          {c.firstName} <span className="opacity-75">· {c.className}</span>
        </button>
      ))}
    </div>
  );
}
