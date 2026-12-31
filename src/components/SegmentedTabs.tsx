"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Segmented control whose active background slides between options instead of
 * jumping. Same look as the static version it replaces — surface-2 ground,
 * same radius — the only difference is that the background travels.
 *
 * The bounce easing (--ease-snap) lives here and nowhere else. One element,
 * one exception; repeating it turns it into a tic.
 */
export default function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  variant = "bare",
  size = "sm",
  itemClassName = "",
  className = "",
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Accessible name for the group, e.g. "Time range". */
  label: string;
  /** "bare" = loose buttons (RangeTabs). "boxed" = bordered track (view toggles). */
  variant?: "bare" | "boxed";
  /** Boxed only: "sm" is the 12px track, "md" the 13px one. Matches what each call site had. */
  size?: "sm" | "md";
  /** Extra classes on each button, e.g. "capitalize". */
  itemClassName?: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef(new Map<T, HTMLButtonElement>());
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  // First placement must not animate, or the pill flies in from the left edge.
  // State, not a ref: this is read during render.
  const [animate, setAnimate] = useState(false);

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const btn = btnRefs.current.get(value);
    if (!wrap || !btn) return;
    const w = wrap.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    if (!b.width) return; // hidden (collapsed tab) — measures 0, skip
    setPill({ left: b.left - w.left, width: b.width });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    // Web fonts land after first paint and change button widths.
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  // Let the pill animate only after it has been positioned once.
  useEffect(() => {
    if (!pill || animate) return;
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, [pill, animate]);

  const boxed = variant === "boxed";

  return (
    <div
      ref={wrapRef}
      role="tablist"
      aria-label={label}
      className={`relative inline-flex ${
        boxed
          ? `rounded-lg border border-border bg-bg/40 p-0.5 font-600 ${
              size === "md" ? "text-[13px]" : "text-[12px]"
            }`
          : "gap-1"
      } ${className}`}
    >
      {pill && (
        <span
          aria-hidden
          className="pointer-events-none absolute rounded-md"
          style={{
            background: "var(--surface-2)",
            left: 0,
            top: boxed ? 2 : 0,
            bottom: boxed ? 2 : 0,
            width: pill.width,
            transform: `translateX(${pill.left}px)`,
            transition: animate
              ? "transform var(--dur-pill) var(--ease-snap), width var(--dur-pill) var(--ease-snap)"
              : "none",
          }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          ref={(el) => {
            if (el) btnRefs.current.set(o.value, el);
            else btnRefs.current.delete(o.value);
          }}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={`tap-44 relative z-1 rounded-md transition-colors ${
            boxed
              ? size === "md"
                ? "px-3 py-1"
                : "px-2.5 py-1"
              : "px-2.5 py-2 text-[13px] font-600 tnum sm:px-3"
          } ${itemClassName}`}
          style={{ color: o.value === value ? "var(--text)" : "var(--text-dim)" }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
