"use client";

import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";

export function SessionRetry({ children }: { children: React.ReactNode }) {
  const error = useAuthStore(state => state.sessionError);
  const hydrate = useAuthStore(state => state.hydrateSession);
  if (!error) return children;
  return (
    <div className="rounded-xl border border-[var(--line)] bg-white p-5 sm:p-6">
      <p className="text-sm text-[var(--muted)]" role="status">{error}</p>
      <Button className="mt-3" type="button" onClick={() => void hydrate()}>Retry session</Button>
    </div>
  );
}
