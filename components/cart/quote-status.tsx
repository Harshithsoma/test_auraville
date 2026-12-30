import { Button } from "@/components/ui/button";

export function QuoteStatus({ previous, pending, error, onRetry }: {
  previous: boolean;
  pending: boolean;
  error?: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="my-3 border-l-2 border-[var(--control-line)] bg-[var(--mint)] px-3 py-2 text-sm">
      <p role="status">
        {error ? error : pending ? (previous ? "Updating prices and delivery…" : "Checking prices and delivery…") : "Prices are not confirmed yet."}
        {previous ? " Showing the last confirmed quote." : ""}
      </p>
      {error ? <Button className="mt-2" type="button" variant="secondary" onClick={onRetry}>Retry prices</Button> : null}
    </div>
  );
}
