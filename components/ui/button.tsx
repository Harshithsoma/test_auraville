import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { clsx } from "clsx";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "destructive" | "utility";
  href?: string;
  children: ReactNode;
};

const styles = {
  primary:
    "bg-[var(--leaf-deep)] text-white hover:bg-[var(--leaf)]",
  secondary:
    "border border-[var(--control-line)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--leaf)] hover:text-[var(--leaf-deep)]",
  ghost: "text-[var(--leaf-deep)] hover:bg-[var(--mint)]",
  destructive:
    "border border-[var(--coral)] bg-[var(--rose)] text-[var(--coral)] hover:border-[var(--coral)] hover:bg-[#f3dcd7]",
  utility:
    "border border-[var(--control-line)] bg-[var(--mint)] text-[var(--leaf-deep)] hover:border-[var(--leaf)]"
};

export function Button({
  className,
  variant = "primary",
  href,
  children,
  ...props
}: ButtonProps) {
  const classes = clsx(
    "focus-ring inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] px-5 py-3 text-sm font-semibold motion-safe:transition-colors disabled:cursor-not-allowed disabled:border-[var(--control-line)] disabled:bg-[var(--disabled-surface)] disabled:text-[var(--disabled-ink)]",
    styles[variant],
    className
  );

  if (href) {
    return (
      <Link className={classes} href={href}>
        {children}
      </Link>
    );
  }

  return (
    <button className={classes} {...props}>
      {children}
    </button>
  );
}
