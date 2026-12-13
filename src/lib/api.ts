"use client";
import useSWR, { type SWRConfiguration } from "swr";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: { fieldErrors?: Record<string, string[]>; formErrors?: string[] } | unknown) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth") && !url.startsWith("/api/public")) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    }
    throw new ApiError(res.status, data?.error?.code ?? "ERROR", data?.error?.message ?? "Request failed", data?.error?.details);
  }
  return data as T;
}

export const post = <T = unknown>(url: string, json?: unknown) => api<T>(url, { method: "POST", json: json ?? {} });
export const put = <T = unknown>(url: string, json: unknown) => api<T>(url, { method: "PUT", json });
export const patch = <T = unknown>(url: string, json: unknown) => api<T>(url, { method: "PATCH", json });
export const del = <T = unknown>(url: string) => api<T>(url, { method: "DELETE" });

export async function upload(file: File, opts: { publicImage?: boolean; anonymous?: boolean } = {}) {
  const fd = new FormData();
  fd.append("file", file);
  if (opts.publicImage) fd.append("public", "1");
  return api<{ id: string; name: string; size: number; mimeType: string }>(opts.anonymous ? "/api/public/uploads" : "/api/files", { method: "POST", body: fd });
}

/** Opens a private file through a freshly-minted signed URL. */
export async function openFile(fileId: string) {
  const { url } = await api<{ url: string }>(`/api/files/${fileId}/url`);
  window.open(url, "_blank", "noopener");
}

export function useApi<T>(url: string | null, cfg?: SWRConfiguration) {
  return useSWR<T>(url, (u: string) => api<T>(u), { revalidateOnFocus: false, ...cfg });
}

export const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
