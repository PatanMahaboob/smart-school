"use client";
import { use, useState } from "react";
import Link from "next/link";
import { useApi, post } from "@/lib/api";
import { Alert, Button, Card, Field, Input, Loading } from "@/components/ui";

export default function Activate({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { data, error } = useApi<{ name: string; username: string; type: string }>(`/api/auth/activate?token=${encodeURIComponent(token)}`, { shouldRetryOnError: false });
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setErr("Passwords do not match");
    setBusy(true);
    setErr(null);
    try {
      await post("/api/auth/activate", { token, password: pw });
      setDone(true);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-md p-6">
        {!data && !error && <Loading />}
        {error && <Alert tone="error" title="Link not valid">{(error as Error).message}. Please contact the school office for a new link.</Alert>}
        {data && !done && (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="text-xl font-bold">{data.type === "ACTIVATE" ? "Activate your account" : "Reset your password"}</h1>
            <p className="text-sm text-slate-600">Hello {data.name}. Your username is <strong className="font-mono">{data.username}</strong>. Choose a password (at least 10 characters with letters and numbers).</p>
            <Field label="New password"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" required /></Field>
            <Field label="Confirm password"><Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required /></Field>
            {err && <Alert tone="error">{err}</Alert>}
            <Button type="submit" className="w-full" loading={busy}>Set password</Button>
          </form>
        )}
        {done && (
          <div className="space-y-4 text-center">
            <Alert tone="success">Your password has been set.</Alert>
            <Button href="/login" className="w-full">Sign in</Button>
          </div>
        )}
        <p className="mt-4 text-center text-sm"><Link href="/" className="text-brand-700">Back to website</Link></p>
      </Card>
    </div>
  );
}
