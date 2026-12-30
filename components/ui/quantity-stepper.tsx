"use client";

type QuantityStepperProps = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
};

export function QuantityStepper({ value, onChange, min = 1, max }: QuantityStepperProps) {
  const atMax = typeof max === "number" && value >= max;

  return (
    <div className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-[var(--control-line)] bg-[var(--surface)]">
      <button
        aria-label="Decrease quantity"
        className="focus-ring h-full w-11 rounded-l-lg text-lg text-[var(--muted)] motion-safe:transition-colors hover:text-[var(--foreground)]"
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        -
      </button>
      <span className="numeric min-w-9 text-center text-sm font-semibold" aria-live="polite">
        {value}
      </span>
      <button
        aria-label="Increase quantity"
        className="focus-ring h-full w-11 rounded-r-lg text-lg text-[var(--muted)] motion-safe:transition-colors hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:bg-[var(--disabled-surface)] disabled:text-[var(--disabled-ink)]"
        type="button"
        disabled={atMax}
        onClick={() => onChange(typeof max === "number" ? Math.min(max, value + 1) : value + 1)}
      >
        +
      </button>
    </div>
  );
}
