"use client";

import { clearReceipt } from "@/lib/checkout-receipt";
import { create } from "zustand";
import {
  beginAuthContext,
  clearCsrfToken,
  commerceApi,
  getAuthContext,
  setAuthInvalidationHandler
} from "@/services/api";
import { useCartStore } from "@/stores/cart-store";

export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: "USER" | "ADMIN";
};

type AuthState = {
  user: AuthUser | null;
  isHydrating: boolean;
  hasHydrated: boolean;
  sessionError: string | null;
  completeAuth: (params: { user: AuthUser; accessToken: string }) => void;
  hydrateSession: () => Promise<void>;
  logout: () => Promise<void>;
};

type AuthResponse = { data: { user: AuthUser; accessToken: string } };

const SESSION_SIGNAL_KEY = "auraville-session-boundary";
let hydration: { epoch: number; promise: Promise<void> } | null = null;

function readSessionSignal(): string | null {
  try { return typeof window === "undefined" ? null : window.localStorage.getItem(SESSION_SIGNAL_KEY); }
  catch { return null; }
}

function signalSession(action: "login" | "logout") {
  try {
    // An event marker only: never store tokens, identity or cart contents here.
    if (typeof window !== "undefined") window.localStorage.setItem(SESSION_SIGNAL_KEY, action + ":" + Date.now() + ":" + Math.random());
  } catch {
    // A blocked storage API limits cross-tab propagation, not backend authorization.
  }
}

function showGuest() {
  clearReceipt(false);
  useCartStore.getState().switchToGuestCart();
  useAuthStore.setState({ user: null, hasHydrated: true, isHydrating: false, sessionError: null });
}

function publishUser({ user, accessToken }: AuthResponse["data"]) {
  clearReceipt(false, user.id);
  beginAuthContext(user.id, accessToken);
  // Enter a new cart scope synchronously; its network work is independent of identity readiness.
  void useCartStore.getState().activateAccountCart(user.id);
  useAuthStore.setState({ user, hasHydrated: true, isHydrating: false, sessionError: null });
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isHydrating: false,
  hasHydrated: false,
  sessionError: null,
  completeAuth: (identity) => {
    publishUser(identity);
    signalSession("login");
  },
  hydrateSession: () => {
    const epoch = getAuthContext();
    if (hydration?.epoch === epoch) return hydration.promise;
    if (readSessionSignal()?.startsWith("logout:")) {
      showGuest();
      return Promise.resolve();
    }

    set({ isHydrating: true, hasHydrated: false, sessionError: null });
    const promise = (async () => {
      try {
        const response = await commerceApi.auth.refresh<AuthResponse>();
        if (getAuthContext() === epoch) publishUser(response.data);
      } catch {
        if (getAuthContext() !== epoch) return;
        set({
          user: null, hasHydrated: false, isHydrating: false,
          sessionError: "We could not check your session. Please retry."
        });
      }
    })().finally(() => {
      if (hydration?.epoch === epoch) hydration = null;
    });
    hydration = { epoch, promise };
    return promise;
  },
  logout: async () => {
    clearReceipt(true);
    beginAuthContext(null, null);
    showGuest();
    signalSession("logout");
    const epoch = getAuthContext();
    try {
      await commerceApi.auth.logout();
    } catch {
      // Fail closed in this browser even if the server cannot be reached.
    } finally {
      if (getAuthContext() === epoch) clearCsrfToken();
    }
  }
}));

setAuthInvalidationHandler(reason => {
  if (reason === "invalid") {
    showGuest();
  } else {
    useCartStore.getState().switchToGuestCart();
    useAuthStore.setState({
      user: null, hasHydrated: false, isHydrating: false,
      sessionError: "We could not confirm your session. Please retry."
    });
  }
});

export function observeSessionChanges(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SESSION_SIGNAL_KEY || !event.newValue) return;
    beginAuthContext(null, null);
    clearReceipt(true);
    showGuest();
    if (event.newValue.startsWith("login:")) void useAuthStore.getState().hydrateSession();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
