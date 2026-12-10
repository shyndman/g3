"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Stationary numeric readout that briefly highlights in primary color when its
 * value changes, with zero positional movement or blur. Skips initial mount.
 */
export function FlashNumber({
  value,
  className,
}: {
  value: number | string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<string | null>(null);
  const str = String(value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prev.current === null || prev.current === str) {
      prev.current = str;
      return;
    }
    prev.current = str;
    el.classList.remove("is-flashing");
    void el.offsetWidth;
    el.classList.add("is-flashing");
  }, [str]);

  return (
    <span ref={ref} className={cn("t-number-flash", className)}>
      {str}
    </span>
  );
}
