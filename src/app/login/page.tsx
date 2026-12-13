import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/page-auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ as?: string; next?: string }> }) {
  const sp = await searchParams;
  const a = await getAuth();
  if (a) redirect(a.permissions.has("portal.parent") || a.permissions.has("portal.student") ? "/portal" : "/dashboard");
  return <LoginForm as={sp.as} next={sp.next} />;
}
