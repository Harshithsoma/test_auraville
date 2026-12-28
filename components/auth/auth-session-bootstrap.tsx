"use client";

import { useEffect } from "react";
import { observeSessionChanges, useAuthStore } from "@/stores/auth-store";

export function AuthSessionBootstrap() {
  const hydrateSession = useAuthStore((state) => state.hydrateSession);

  useEffect(() => {
    const stop = observeSessionChanges();
    if (!useAuthStore.getState().hasHydrated) void hydrateSession();
    return stop;
  }, [hydrateSession]);

  return null;
}
