import { useLayoutEffect, useRef, useState } from "react";

/** Width of an element, kept up to date as it resizes. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export interface Series {
  key: string;
  label: string;
  short?: string;
  color: string; // a CSS color, usually var(--series-n)
  values: (number | null)[];
}
