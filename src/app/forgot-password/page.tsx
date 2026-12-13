"use client";
import { useState } from "react";
import Link from "next/link";
import { post } from "@/lib/api";
import { Alert, Button, Card, Field, Input } from "@/components/ui";

export default function Forgot() {
  const [id, setId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      setMsg((await post<{ message: string }>("/api/auth/forgot", { identifier: id })).message);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-xl font-bold">Forgot password</h1>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <Field label="Username or email"><Input value={id} onChange={(e) => setId(e.target.value)} required /></Field>
          {msg && <Alert tone="success">{msg}</Alert>}
          {err && <Alert tone="error">{err}</Alert>}
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
        <p className="mt-4 text-center text-sm"><Link href="/login" className="text-brand-700">Back to sign in</Link></p>
      </Card>
    </div>
  );
}
