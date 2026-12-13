"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { GraduationCap, ShieldCheck, Users, UserCog } from "lucide-react";
import { loginSchema } from "@/lib/schemas";
import { post } from "@/lib/api";
import { Alert, Button, Field, Input } from "@/components/ui";
import { cn } from "@/lib/cn";

const ROLES = { parent: ["Parent", Users, "Use your registered mobile number or username"], student: ["Student", GraduationCap, "Use your admission number"], staff: ["Staff", UserCog, "Use your staff username or email"] } as const;

export function LoginForm({ as, next }: { as?: string; next?: string }) {
  const router = useRouter();
  const [role, setRole] = useState<keyof typeof ROLES>((as as keyof typeof ROLES) in ROLES ? (as as keyof typeof ROLES) : "parent");
  const [err, setErr] = useState<string | null>(null);
  const [mfa, setMfa] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ identifier: string; password: string }>({ resolver: zodResolver(loginSchema) });
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;

  const onSubmit = async (v: { identifier: string; password: string }) => {
    setErr(null);
    try {
      const r = await post<{ mfaRequired: boolean; home: string }>("/api/auth/login", v);
      if (r.mfaRequired) return setMfa(true);
      router.replace(safeNext ?? r.home);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ home: string }>("/api/auth/mfa/verify", { code });
      router.replace(safeNext ?? r.home);
      router.refresh();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-brand-900 to-brand-700 p-12 text-white lg:flex">
        <Link href="/" className="text-lg font-bold">← Green Valley Public School</Link>
        <div>
          <h1 className="text-4xl font-bold">Everything about school, in one place.</h1>
          <p className="mt-4 max-w-md text-brand-100">Attendance, fees, results, homework and announcements — for parents, students and staff.</p>
        </div>
        <p className="flex items-center gap-2 text-sm text-brand-200"><ShieldCheck className="size-4" /> Your data is protected and only visible to authorised users.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-8 block text-sm text-brand-700 lg:hidden">← Back to website</Link>
          <h2 className="text-2xl font-bold">Sign in</h2>
          {!mfa ? (
            <>
              <div className="mt-6 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Sign in as">
                {(Object.keys(ROLES) as (keyof typeof ROLES)[]).map((k) => {
                  const [label, Icon] = ROLES[k];
                  return (
                    <button key={k} type="button" role="radio" aria-checked={role === k} onClick={() => setRole(k)} className={cn("flex flex-col items-center gap-1 rounded-xl border p-3 text-sm font-medium", role === k ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>
                      <Icon className="size-5" /> {label}
                    </button>
                  );
                })}
              </div>
              <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
                <Field label="Username" error={errors.identifier?.message} hint={ROLES[role][2]}><Input {...register("identifier")} autoComplete="username" autoFocus /></Field>
                <Field label="Password" error={errors.password?.message}><Input type="password" {...register("password")} autoComplete="current-password" /></Field>
                {err && <Alert tone="error">{err}</Alert>}
                <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
              </form>
              <p className="mt-4 text-center text-sm"><Link href="/forgot-password" className="text-brand-700 hover:underline">Forgot password?</Link></p>
              <p className="mt-6 text-center text-xs text-slate-500">New parent? Use the activation link sent by the school after enrolment.</p>
            </>
          ) : (
            <form onSubmit={verify} className="mt-6 space-y-4">
              <Alert tone="info">Enter the 6-digit code from your authenticator app.</Alert>
              <Field label="Authentication code"><Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus /></Field>
              {err && <Alert tone="error">{err}</Alert>}
              <Button type="submit" className="w-full" loading={busy} disabled={code.length !== 6}>Verify</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
