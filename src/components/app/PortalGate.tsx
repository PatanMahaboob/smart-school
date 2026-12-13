"use client";
import { Alert, ErrorState, Loading } from "@/components/ui";
import { useChild } from "./ChildContext";

export function PortalGate({ children }: { children: React.ReactNode }) {
  const { children: kids, child, error } = useChild();
  if (error) return <ErrorState error={error} />;
  if (!kids) return <Loading />;
  if (kids.length === 0) return <Alert tone="info" title="No student linked">No student is linked to this account yet. Please contact the school office.</Alert>;
  if (!child) return <Loading />;
  return <>{children}</>;
}
