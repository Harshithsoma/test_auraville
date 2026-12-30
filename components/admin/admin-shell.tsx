"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SessionRetry } from "@/components/auth/session-retry";
import { useAuthStore } from "@/stores/auth-store";
import { useHasMounted } from "@/hooks/use-has-mounted";

type AdminShellProps = {
  children: ReactNode;
};

type AdminNavItem = {
  label: string;
  href: string;
};

const adminNav: AdminNavItem[] = [
  { label: "Dashboard", href: "/admin" },
  { label: "Products", href: "/admin/products" },
  { label: "Categories", href: "/admin/categories" },
  { label: "Coupons", href: "/admin/coupons" },
  { label: "Orders", href: "/admin/orders" },
  { label: "Reviews", href: "/admin/reviews" },
  { label: "Homepage", href: "/admin/homepage" },
  { label: "Uploads", href: "/admin/uploads" }
];

function isActive(pathname: string, href: string) {
  if (href === "/admin") {
    return pathname === "/admin";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminShell({ children }: AdminShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const hasMounted = useHasMounted();
  const user = useAuthStore((state) => state.user);
  const isHydrating = useAuthStore((state) => state.isHydrating);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  useEffect(() => {
    if (!hasMounted || isHydrating || !hasHydrated) {
      return;
    }

    if (!user) {
      router.replace(`/auth?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [hasHydrated, hasMounted, isHydrating, pathname, router, user]);

  if (!hasMounted || isHydrating || !hasHydrated) {
    return (
      <div className="container-page py-12 md:py-16">
        <SessionRetry><div className="rounded-xl border border-[var(--line)] bg-white p-8 shadow-sm">Loading admin workspace...</div></SessionRetry>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-page py-12 md:py-16">
        <div className="rounded-xl border border-[var(--line)] bg-white p-8 shadow-sm">Redirecting to login...</div>
      </div>
    );
  }

  if (user.role !== "ADMIN") {
    return (
      <div className="container-page py-12 md:py-16">
        <section className="rounded-xl border border-[var(--line)] bg-white p-8 text-center shadow-sm">
          <p className="text-sm font-semibold uppercase text-[var(--coral)]">Access denied</p>
          <h1 className="mt-3 text-3xl font-semibold">Admin permissions required.</h1>
          <p className="mt-3 text-[var(--muted)]">Your account does not have access to the Auraville admin panel.</p>
          <Link
            className="focus-ring mt-6 inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--line)] px-5 py-3 text-sm font-semibold transition hover:border-[var(--leaf)]"
            href="/"
          >
            Back to storefront
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="container-page admin-workspace py-5 lg:py-8">
      <div className="panel-surface mb-4 p-3 lg:hidden">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Admin navigation</p>
        <nav className="grid grid-cols-2 gap-1 sm:grid-cols-4" aria-label="Admin navigation">
          {adminNav.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                className={`focus-ring flex min-h-11 items-center rounded px-3 py-2 text-sm font-medium ${
                  active
                    ? "bg-[var(--leaf-deep)] text-white"
                    : "border border-[var(--line)] bg-[var(--mint)] text-[var(--leaf-deep)]"
                }`}
                aria-current={active ? "page" : undefined}
                  href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="grid gap-5 lg:grid-cols-[164px_minmax(0,1fr)]">
        <aside className="panel-surface hidden h-fit p-3 lg:sticky lg:top-24 lg:block">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Admin panel</p>
          <nav className="space-y-1" aria-label="Admin navigation">
            {adminNav.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  className={`focus-ring flex min-h-11 items-center rounded px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-[var(--leaf-deep)] text-white"
                      : "text-[var(--leaf-deep)] hover:bg-[var(--mint)]"
                  }`}
                  aria-current={active ? "page" : undefined}
                  href={item.href}
                  key={item.href}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0" key={user.id}>{children}</div>
      </div>
    </div>
  );
}
