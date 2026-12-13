"use client";
import * as React from "react";
import Link from "next/link";
import { Loader2, X, AlertTriangle, CheckCircle2, Info, Inbox } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success" | "outline";
const variants: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800 shadow-sm",
  secondary: "bg-slate-100 text-slate-800 hover:bg-slate-200",
  outline: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 shadow-sm",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-red-600 text-white hover:bg-red-700 shadow-sm",
  success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  href?: string;
}

export function Button({ variant = "primary", size = "md", loading, className, children, href, disabled, ...p }: ButtonProps) {
  const cls = cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap",
    size === "sm" ? "h-8 px-3 text-xs" : size === "lg" ? "h-12 px-6 text-base" : "h-10 px-4 text-sm",
    variants[variant],
    className,
  );
  // API endpoints (PDF/Excel downloads) must be plain links: next/link would prefetch them.
  if (href && (href.startsWith("/api/") || /^https?:/.test(href))) return <a href={href} className={cls} rel="noopener">{children}</a>;
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return (
    <button className={cls} disabled={disabled || loading} {...p}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card", className)} {...p} />;
}

export function CardHeader({ title, description, actions, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4", className)}>
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const badgeTones = {
  gray: "bg-slate-100 text-slate-700 ring-slate-200",
  blue: "bg-brand-50 text-brand-700 ring-brand-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  purple: "bg-violet-50 text-violet-700 ring-violet-200",
} as const;
export type Tone = keyof typeof badgeTones;

export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap", badgeTones[tone], className)}>{children}</span>;
}

const STATUS_TONES: Record<string, Tone> = {
  PAID: "green", CAPTURED: "green", PUBLISHED: "green", APPROVED: "green", ENROLLED: "green", SENT: "blue", DELIVERED: "green", READ: "green", PRESENT: "green",
  VERIFIED: "green", PROCESSED: "green", ACTIVE: "green", COMPLETED: "green", REVIEWED: "blue", PASS: "green", CONTACTED: "blue",
  PARTIAL: "amber", PENDING: "amber", UNDER_REVIEW: "amber", DOCUMENTS_REQUESTED: "amber", SCHEDULED: "purple", PENDING_APPROVAL: "amber", MARKS_ENTRY: "blue",
  LATE: "amber", LEAVE: "purple", SUBMITTED: "blue", QUEUED: "purple", SENDING: "purple", NEW: "blue", PARTIALLY_REFUNDED: "amber", CREATED: "gray",
  UNPAID: "red", FAILED: "red", REJECTED: "red", ABSENT: "red", CANCELLED: "gray", NOT_CONFIGURED: "amber", SKIPPED: "gray", REFUNDED: "gray", FAIL: "red", DRAFT: "gray", CLOSED: "gray", INACTIVE: "gray",
};
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const text = label ?? (status === "NOT_CONFIGURED" ? "Not configured" : status.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));
  return <Badge tone={STATUS_TONES[status] ?? "gray"}>{text}</Badge>;
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn("input", className)} {...p} />;
});
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...p }, ref) {
  return <select ref={ref} className={cn("input pr-8", className)} {...p} />;
});
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn("input min-h-24", className)} {...p} />;
});

/** Label + control + error/hint, wired for accessibility. */
export function Field({ label, error, hint, required, children, className, htmlFor }: { label: string; error?: string; hint?: string; required?: boolean; children: React.ReactElement<{ id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>; className?: string; htmlFor?: string }) {
  const auto = React.useId();
  const id = htmlFor ?? children.props.id ?? auto;
  const msgId = `${id}-msg`;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label} {required && <span className="text-red-600" aria-hidden>*</span>}
      </label>
      {React.cloneElement(children, { id, "aria-invalid": !!error || undefined, "aria-describedby": error || hint ? msgId : undefined })}
      {error ? <p id={msgId} className="mt-1 text-xs text-red-600" role="alert">{error}</p> : hint ? <p id={msgId} className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Alert({ tone = "info", title, children, className }: { tone?: "info" | "success" | "warning" | "error"; title?: string; children?: React.ReactNode; className?: string }) {
  const s = {
    info: ["bg-brand-50 border-brand-200 text-brand-800", Info],
    success: ["bg-emerald-50 border-emerald-200 text-emerald-800", CheckCircle2],
    warning: ["bg-amber-50 border-amber-200 text-amber-900", AlertTriangle],
    error: ["bg-red-50 border-red-200 text-red-800", AlertTriangle],
  } as const;
  const [cls, Icon] = s[tone];
  return (
    <div className={cn("flex gap-3 rounded-lg border p-3 text-sm", cls, className)} role={tone === "error" ? "alert" : "status"}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
      </div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-5 animate-spin text-brand-600", className)} aria-label="Loading" />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
      <Spinner /> {label}
    </div>
  );
}

export function Empty({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <Inbox className="mb-3 size-10 text-slate-300" aria-hidden />
      <p className="font-medium text-slate-700">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="p-5">
      <Alert tone="error" title="Could not load data">
        {(error as Error)?.message ?? "Unknown error"}
        {retry && <button onClick={retry} className="ml-2 font-medium underline">Retry</button>}
      </Alert>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn("m-auto w-[calc(100%-2rem)] rounded-2xl p-0 shadow-2xl backdrop:bg-slate-900/50", { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size])}
      aria-labelledby="modal-title"
    >
      {open && (
        <div className="flex max-h-[88vh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 id="modal-title" className="text-lg font-semibold">{title}</h2>
            <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close"><X className="size-5" /></button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: React.ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors", value === t.value ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-700")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="tbl min-w-full">{children}</table>
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
      <span>{total === 0 ? "No records" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

export function Stat({ label, value, sub, icon: Icon, tone = "blue" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; tone?: "blue" | "green" | "amber" | "red" | "purple" }) {
  const t = { blue: "bg-brand-50 text-brand-700", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-700", purple: "bg-violet-50 text-violet-700" }[tone];
  return (
    <div className="card flex items-start gap-4 p-4">
      {Icon && <div className={cn("rounded-lg p-2.5", t)}><Icon className="size-5" /></div>}
      <div className="min-w-0">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

// ── Toasts ──
type ToastT = { id: number; tone: "success" | "error" | "info"; message: string };
const ToastCtx = React.createContext<(tone: ToastT["tone"], message: string) => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastT[]>([]);
  const push = React.useCallback((tone: ToastT["tone"], message: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tone, message }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed right-4 bottom-4 z-[100] flex w-80 flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cn("rounded-lg px-4 py-3 text-sm text-white shadow-lg animate-fade-up", t.tone === "success" ? "bg-emerald-600" : t.tone === "error" ? "bg-red-600" : "bg-slate-800")}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => {
  const push = React.useContext(ToastCtx);
  return React.useMemo(() => ({ success: (m: string) => push("success", m), error: (m: unknown) => push("error", (m as Error)?.message ?? String(m)), info: (m: string) => push("info", m) }), [push]);
};

/** Wraps an async action with loading state and toast feedback. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>, opts: { success?: string | ((r: R) => string); onDone?: (r: R) => void } = {}) {
  const toast = useToast();
  const [loading, setLoading] = React.useState(false);
  const run = async (...a: A) => {
    setLoading(true);
    try {
      const r = await fn(...a);
      if (opts.success) toast.success(typeof opts.success === "function" ? opts.success(r) : opts.success);
      opts.onDone?.(r);
      return r;
    } catch (e) {
      toast.error(e);
      return undefined;
    } finally {
      setLoading(false);
    }
  };
  return { run, loading };
}
