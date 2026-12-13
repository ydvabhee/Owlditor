"use client";
import { useCallback, useRef, useState } from "react";

/** One-line status toast (DESIGN §6 microcopy). */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setMsg(null), 2000);
  }, []);
  const node = <div className={`toast${msg ? " show" : ""}`} role="status" aria-live="polite">{msg}</div>;
  return { show, node };
}
