"use client";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/format";

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusables(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true" && el.offsetParent !== null);
}

/** Accessible modal dialog: portal, role=dialog + aria-modal, labelled title, focus moved in and trapped, Esc closes, focus restored on close, body scroll locked. */
export function Dialog({ open, onClose, title, description, children, footer, className, dismissable = true }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  dismissable?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // focus the first form control if there is one, otherwise the first focusable element, otherwise the dialog itself
    const root = ref.current;
    const first = root?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables(root).find((el) => el.getAttribute("data-dialog-close") === null) ?? focusables(root)[0] ?? root;
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissable) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables(ref.current);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const a = document.activeElement as HTMLElement | null;
      const i = a ? items.indexOf(a) : -1;
      if (e.shiftKey && (i <= 0 || !ref.current?.contains(a))) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && (i === items.length - 1 || !ref.current?.contains(a))) {
        e.preventDefault();
        items[0].focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      if (prev && document.contains(prev)) prev.focus();
    };
  }, [open, dismissable]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/70" onClick={dismissable ? onClose : undefined} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={description ? `${id}-d` : undefined}
        tabIndex={-1}
        className={cn("relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-ink-600 bg-ink-850 shadow-2xl shadow-black/60 sm:max-w-md sm:rounded-2xl", className)}
      >
        <header className="flex items-start justify-between gap-3 border-b border-ink-700/70 px-5 py-4">
          <div>
            <h2 id={`${id}-t`} className="text-base font-semibold text-white">
              {title}
            </h2>
            {description && (
              <p id={`${id}-d`} className="mt-1 text-sm text-slate-400">
                {description}
              </p>
            )}
          </div>
          {dismissable && (
            <button type="button" data-dialog-close onClick={onClose} aria-label="Close dialog" className="-mr-1 rounded-lg p-1.5 text-slate-400 hover:bg-ink-800 hover:text-white">
              <X size={16} />
            </button>
          )}
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-700/70 px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
