"use client";

import { useEffect, useState } from "react";
import { ApiError, commerceApi } from "@/services/api";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/components/ui/price";

type DashboardMetrics = {
  totalOrders: number;
  todayOrders: number;
  todayRevenue: number;
  pendingOrders: number;
  lowStockProducts: number;
};

function getTodayRangeIso() {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return {
    dateFrom: start.toISOString(),
    dateTo: end.toISOString()
  };
}

export function AdminDashboardClient() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function loadMetrics() {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await commerceApi.admin.dashboard.metrics<{ data: DashboardMetrics }>(getTodayRangeIso());
      setMetrics(response.data);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to load admin dashboard metrics.");
      }
      setMetrics(null);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadMetrics();
  }, []);

  return (
    <section className="panel-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase text-[var(--coral)]">Admin Dashboard</p>
          <h1 className="mt-3 text-3xl font-semibold">Operations overview</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            Order activity, paid revenue and inventory in one view.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={() => void loadMetrics()} disabled={isLoading}>
          {isLoading ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {errorMessage ? (
        <div role="alert" className="mt-5 rounded-lg border border-[#e7c9c6] bg-[#fff7f7] p-3 text-sm text-[var(--coral)]">
          {errorMessage}
        </div>
      ) : null}

      <div className="mt-5 grid gap-px overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--line)] sm:grid-cols-2 xl:grid-cols-3">
        <article className="min-w-0 bg-[var(--surface)] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Total Orders</p>
          <p className="numeric mt-2 break-words text-2xl font-semibold">{metrics?.totalOrders ?? (isLoading ? "…" : "Unavailable")}</p>
          <Button className="mt-4" href="/admin/orders" variant="ghost">
            View orders
          </Button>
        </article>

        <article className="min-w-0 bg-[var(--surface)] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Orders today</p>
          <p className="numeric mt-2 break-words text-2xl font-semibold">{metrics?.todayOrders ?? (isLoading ? "…" : "Unavailable")}</p>
          <Button className="mt-4" href="/admin/orders" variant="ghost">
            Open orders
          </Button>
        </article>

        <article className="min-w-0 bg-[var(--surface)] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Paid revenue today</p>
          <p className="numeric mt-2 break-words text-2xl font-semibold">
            {metrics ? formatPrice(metrics.todayRevenue) : isLoading ? "…" : "Unavailable"}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">Successful paid orders only</p>
          <Button className="mt-4" href="/admin/orders" variant="ghost">
            Review orders
          </Button>
        </article>

        <article className="min-w-0 bg-[var(--surface)] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Pending orders</p>
          <p className="numeric mt-2 break-words text-2xl font-semibold">{metrics?.pendingOrders ?? (isLoading ? "…" : "Unavailable")}</p>
          <Button className="mt-4" href="/admin/orders" variant="ghost">
            View order statuses
          </Button>
        </article>

        <article className="min-w-0 bg-[var(--surface)] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Low Stock Products</p>
          <p className="numeric mt-2 break-words text-2xl font-semibold">{metrics?.lowStockProducts ?? (isLoading ? "…" : "Unavailable")}</p>
          <Button className="mt-4" href="/admin/products" variant="ghost">
            Check inventory
          </Button>
        </article>
      </div>
    </section>
  );
}
