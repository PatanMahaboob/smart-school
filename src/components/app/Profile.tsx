"use client";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Loading, PageHeader, useAction } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/permissions";

type Me = { user: { name: string; username: string; email: string | null; mfaEnabled: boolean; mustChangePassword: boolean }; roles: string[] };

export function Profile() {
  const { data, mutate } = useApi<Me>("/api/auth/me");
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [disablePw, setDisablePw] = useState("");
  const change = useAction(() => post("/api/auth/password", { current: pw.current, next: pw.next }), { success: "Password changed. Other sessions were signed out.", onDone: () => { setPw({ current: "", next: "", confirm: "" }); mutate(); } });
  const begin = useAction(() => post<{ secret: string; qr: string }>("/api/auth/mfa/setup"), { onDone: (r) => setSetup(r) });
  const enable = useAction(() => post("/api/auth/mfa/enable", { code }), { success: "Two-factor authentication enabled", onDone: () => { setSetup(null); setCode(""); mutate(); } });
  const disable = useAction(() => post("/api/auth/mfa/disable", { password: disablePw }), { success: "Two-factor authentication disabled", onDone: () => { setDisablePw(""); mutate(); } });
  if (!data) return <Loading />;
  const u = data.user;
  return (
    <>
      <PageHeader title="My profile" />
      {u.mustChangePassword && <Alert tone="warning" className="mb-4">Please change your password before continuing.</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Account" />
          <dl className="space-y-2 px-5 pb-5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Name</dt><dd className="font-medium">{u.name}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Username</dt><dd className="font-mono">{u.username}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Email</dt><dd>{u.email ?? "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Roles</dt><dd className="space-x-1">{data.roles.map((r) => <Badge key={r} tone="blue">{ROLE_LABELS[r as keyof typeof ROLE_LABELS] ?? r}</Badge>)}</dd></div>
          </dl>
        </Card>
        <Card>
          <CardHeader title="Change password" description="At least 10 characters with letters and numbers" />
          <form className="space-y-3 px-5 pb-5" onSubmit={(e) => { e.preventDefault(); change.run(); }}>
            <Field label="Current password"><Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="New password"><Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <Field label="Confirm new password" error={pw.confirm && pw.confirm !== pw.next ? "Passwords do not match" : undefined}><Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            <Button type="submit" loading={change.loading} disabled={!pw.current || pw.next.length < 10 || pw.next !== pw.confirm}>Update password</Button>
          </form>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck className="size-5 text-brand-600" /> Two-factor authentication {u.mfaEnabled ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}</span>} description="Use an authenticator app (Google Authenticator, Microsoft Authenticator, Authy) for a 6-digit code at sign-in." />
          <div className="px-5 pb-5">
            {u.mfaEnabled ? (
              <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); disable.run(); }}>
                <Field label="Confirm with your password to turn off"><Input type="password" value={disablePw} onChange={(e) => setDisablePw(e.target.value)} className="w-64" /></Field>
                <Button type="submit" variant="outline" loading={disable.loading} disabled={!disablePw}>Turn off</Button>
              </form>
            ) : setup ? (
              <div className="flex flex-wrap gap-6">
                <img src={setup.qr} alt="Scan with your authenticator app" className="size-44 rounded border" />
                <div className="space-y-3">
                  <p className="text-sm">1. Scan the QR code, or enter this key manually:</p>
                  <code className="block rounded bg-slate-100 px-2 py-1 font-mono text-sm tracking-wider break-all">{setup.secret}</code>
                  <p className="text-sm">2. Enter the 6-digit code shown in the app:</p>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); enable.run(); }}>
                    <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="w-32 font-mono tracking-widest" aria-label="Code" />
                    <Button type="submit" loading={enable.loading} disabled={code.length !== 6}>Verify & enable</Button>
                  </form>
                </div>
              </div>
            ) : <Button onClick={() => begin.run()} loading={begin.loading}>Set up two-factor authentication</Button>}
          </div>
        </Card>
      </div>
    </>
  );
}
