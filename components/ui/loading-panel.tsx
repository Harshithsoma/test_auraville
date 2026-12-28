export function LoadingPanel({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-white p-5 sm:p-6" role="status">
      <p className="text-sm text-[var(--muted)]">{label}</p>
      <div aria-hidden="true" className="mt-4 divide-y divide-[var(--line)]">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center gap-4 py-3">
            <span className="h-8 w-8 shrink-0 rounded-md bg-[var(--mint)] sm:h-10 sm:w-10" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-2/5 max-w-48 rounded bg-[var(--mint)]" />
              <div className="h-3 w-3/5 max-w-64 rounded bg-[var(--mint)]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
