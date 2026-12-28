"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, commerceApi } from "@/services/api";

type Suggestion = {
  id: string; slug: string; name: string; category: string; tagline: string; image: string;
};

const SEARCH_DEBOUNCE_MS = 100;
const SEARCH_MAX_LENGTH = 80;

function SearchIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none">
      <path
        d="m20 20-4.2-4.2m1.2-5.3a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

type HeaderSearchProps = {
  className?: string;
};

export function HeaderSearch({ className = "" }: HeaderSearchProps) {
  const pathname = usePathname();
  return <HeaderSearchContent key={pathname} className={className} />;
}

function HeaderSearchContent({ className }: HeaderSearchProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; data: Suggestion[]; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const search = query.trim().replace(/\s+/g, " ");
  const current = result?.query === search ? result : null;

  const closeSearch = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setQuery("");
    setResult(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (desktopInputRef.current?.getClientRects().length) desktopInputRef.current.focus();
    else mobileInputRef.current?.focus();

    function handleOutside(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) closeSearch();
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || !wrapperRef.current?.contains(document.activeElement)) return;
      event.preventDefault();
      closeSearch(true);
    }

    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, closeSearch]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await commerceApi.products.search<{ data: Suggestion[] }>(search, "suggestions", controller.signal);
        if (!controller.signal.aborted) setResult({ query: search, data: response.data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ query: search, data: [], error: error instanceof ApiError ? error.message : "Unable to load suggestions right now." });
        }
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, search, attempt]);

  function changeQuery(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    if (value.trim().replace(/\s+/g, " ") !== search) setResult(null);
    setQuery(value);
  }

  function goToSearchResults(event: FormEvent) {
    event.preventDefault();
    closeSearch();
    router.push(search ? "/search?search=" + encodeURIComponent(search) : "/search");
  }

  function walkSuggestions(event: KeyboardEvent<HTMLFormElement | HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const panel = event.currentTarget.closest("[data-search-panel]");
    const inputs = panel?.querySelector("input");
    const items = Array.from(panel?.querySelectorAll<HTMLAnchorElement>("li a") ?? []);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLAnchorElement);
    event.preventDefault();
    if (event.key === "ArrowUp" && index === 0) inputs?.focus();
    else if (event.key === "ArrowUp") items[index < 0 ? items.length - 1 : index - 1]?.focus();
    else items[Math.min(index + 1, items.length - 1)]?.focus();
  }

  function renderSuggestionList() {
    if (!current) {
      return <p role="status" className="p-3 text-sm text-[var(--muted)]">Loading suggestions...</p>;
    }

    if (current.error) {
      return (
        <div className="p-3 text-sm">
          <p role="status" className="font-semibold text-[var(--coral)]">{current.error}</p>
          <button type="button" className="focus-ring mt-2 underline" onClick={() => {
            setResult(null);
            setAttempt(value => value + 1);
            if (desktopInputRef.current?.getClientRects().length) desktopInputRef.current.focus();
            else mobileInputRef.current?.focus();
          }}>Retry suggestions</button>
        </div>
      );
    }

    if (current.data.length === 0) {
      return <p role="status" className="p-3 text-sm text-[var(--muted)]">No products found.</p>;
    }

    return (
      <ul aria-label="Product suggestions" className="max-h-[420px] overflow-y-auto py-1" onKeyDown={walkSuggestions}>
        {current.data.map((product) => (
          <li key={product.id}>
            <Link
              className="focus-ring grid grid-cols-[52px_1fr] items-center gap-3 rounded-lg px-3 py-2 hover:bg-[var(--mint)]"
              href={`/product/${product.slug}`}
              prefetch={false}
              onClick={() => closeSearch()}
            >
              <div className="relative h-12 w-12 overflow-hidden rounded-md border border-[var(--line)] bg-[var(--mint)]">
                <Image
                  alt={product.name}
                  className="object-cover"
                  fill
                  sizes="52px"
                  src={product.image}
                />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{product.name}</p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {product.category} · {product.tagline}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  function desktopDropdown() {
    if (!isOpen) {
      return null;
    }

    return (
      <div className="absolute left-0 top-full z-[140] mt-2 w-full rounded-xl border border-[var(--line)] bg-white shadow-xl shadow-[#17211c1a]">
        {renderSuggestionList()}
      </div>
    );
  }

  return (
    <div className={`relative flex items-center gap-2 ${className}`} ref={wrapperRef}>
      <div
        data-search-panel
        className={`relative hidden overflow-visible motion-safe:transition-[width,opacity] motion-safe:duration-200 motion-safe:ease-out lg:block ${
          isOpen
            ? "pointer-events-auto w-[320px] opacity-100 xl:w-[380px]"
            : "pointer-events-none w-0 opacity-0"
        }`}
      >
        <form className="relative" onSubmit={goToSearchResults} onKeyDown={walkSuggestions}>
          <input
            ref={desktopInputRef}
            tabIndex={isOpen ? 0 : -1}
            className="focus-ring h-11 w-full rounded-lg border border-[var(--line)] bg-white pl-10 pr-3 text-sm"
            aria-label="Search products"
            maxLength={SEARCH_MAX_LENGTH}
            placeholder="Search products"
            type="text"
            value={query}
            onChange={changeQuery}
          />
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]">
            <SearchIcon />
          </span>
        </form>
        {desktopDropdown()}
      </div>

      <button
        aria-expanded={isOpen}
        aria-label="Search products"
        className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--foreground)] transition active:scale-95 hover:border-[var(--leaf)] hover:text-[var(--leaf-deep)] sm:h-11 sm:w-11"
        type="button"
        ref={triggerRef}
        onClick={() => {
          if (isOpen) {
            closeSearch();
            return;
          }
          setIsOpen(true);
        }}
      >
        <SearchIcon />
      </button>

      {isOpen ? (
        <div data-search-panel className="fixed left-0 right-0 top-20 z-[140] border-b border-[var(--line)] bg-white shadow-xl shadow-[#17211c1a] lg:hidden">
          <form className="relative border-b border-[var(--line)] p-3" onSubmit={goToSearchResults} onKeyDown={walkSuggestions}>
            <input
              ref={mobileInputRef}
              className="focus-ring h-11 w-full rounded-lg border border-[var(--line)] bg-white pl-10 pr-3 text-sm"
              aria-label="Search products"
              maxLength={SEARCH_MAX_LENGTH}
              placeholder="Search products"
              type="text"
              value={query}
              onChange={changeQuery}
            />
            <span className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 text-[var(--muted)]">
              <SearchIcon />
            </span>
          </form>
          {renderSuggestionList()}
        </div>
      ) : null}
    </div>
  );
}
