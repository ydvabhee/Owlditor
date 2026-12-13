"use client";
import { useMemo, useRef, useState } from "react";
import type { Terms } from "@/lib/terms";
import { citedFields } from "@/lib/terms";

type Editable = { get: (t: Terms) => number | null; set: (t: Terms, v: number) => Terms; step: string; prefix?: string; suffix: (t: Terms) => string };

/** Numeric fields Maya can correct before approving (everything else is read-only in the MVP). */
function editorFor(key: string): Editable | null {
  if (key.startsWith("ramp.")) {
    const i = Number(key.split(".")[1]);
    return { step: "1", prefix: "$", suffix: () => "/ month", get: (t) => t.ramp[i]?.monthlyFee ?? null, set: (t, v) => ({ ...t, ramp: t.ramp.map((r, j) => (j === i ? { ...r, monthlyFee: v } : r)) }) };
  }
  if (key === "prepaidCommit") return { step: "1", prefix: "$", suffix: () => "usage credit", get: (t) => t.prepaidCommit?.amount ?? null, set: (t, v) => (t.prepaidCommit ? { ...t, prepaidCommit: { ...t.prepaidCommit, amount: v } } : t) };
  if (key === "overage") return { step: "0.01", prefix: "$", suffix: (t) => `per ${t.overage.unitSize.toLocaleString("en-US")} calls`, get: (t) => t.overage.pricePerUnitSize, set: (t, v) => ({ ...t, overage: { ...t.overage, pricePerUnitSize: v } }) };
  if (key === "paymentTerms") return { step: "1", prefix: "Net", suffix: () => "days", get: (t) => t.paymentTerms.daysUntilDue, set: (t, v) => ({ ...t, paymentTerms: { ...t.paymentTerms, daysUntilDue: v } }) };
  return null;
}

/** Splits the contract into plain text and <mark> segments, one per cited quote (first occurrence). */
function segments(text: string, quotes: { key: string; quote: string }[]) {
  const hits = quotes
    .map((q) => ({ ...q, at: text.indexOf(q.quote) }))
    .filter((q) => q.at >= 0)
    .sort((a, b) => a.at - b.at);
  const out: { text: string; key?: string }[] = [];
  let pos = 0;
  for (const h of hits) {
    if (h.at < pos) continue; // overlapping quotes: keep the first
    out.push({ text: text.slice(pos, h.at) });
    out.push({ text: h.quote, key: h.key });
    pos = h.at + h.quote.length;
  }
  out.push({ text: text.slice(pos) });
  return out;
}

/** S1 Review terms (DESIGN §5): contract on the left, extracted terms on the right; hover/focus a term → its clause lights up. */
export function ReviewScreen(props: { sourceText: string; terms: Terms; unverified: string[]; onChange: (t: Terms) => void; onApprove: () => Promise<void>; busy: boolean }) {
  const { sourceText, terms, unverified, busy } = props;
  const [lit, setLit] = useState<string | null>(null);
  const markRefs = useRef(new Map<string, HTMLElement>());
  const fields = useMemo(() => {
    const f = citedFields(terms);
    // Low-confidence or unverified rows first, so Maya checks them before approving.
    return [...f].sort((a, b) => Number(isWeak(b)) - Number(isWeak(a)));
    function isWeak(x: (typeof f)[number]) { return x.cited.confidence < 0.8 || unverified.includes(x.key); }
  }, [terms, unverified]);
  const segs = useMemo(() => segments(sourceText, citedFields(terms).map((f) => ({ key: f.key, quote: f.cited.quote }))), [sourceText, terms]);
  const linked = fields.filter((f) => !unverified.includes(f.key)).length;

  const light = (key: string | null) => {
    setLit(key);
    if (key) markRefs.current.get(key)?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <section>
      <h1>Review the terms</h1>
      <p className="sub">Every value comes from a clause in the signed order form. Hover a term to see where it came from. Change anything that&apos;s wrong, then approve.</p>
      <div className="split">
        <article className="panel contract" aria-label="Signed contract">
          {segs.map((s, i) =>
            s.key ? (
              <mark key={i} className={lit === s.key ? "lit" : undefined} ref={(el) => { if (el) markRefs.current.set(s.key!, el); }}>{s.text}</mark>
            ) : (
              <span key={i}>{s.text.replace(/\*\*/g, "").replace(/^#+\s*/gm, "")}</span>
            ),
          )}
        </article>
        <div className="panel terms">
          {fields.map((f) => {
            const ed = editorFor(f.key);
            const weak = f.cited.confidence < 0.8 || unverified.includes(f.key);
            return (
              <div key={f.key} className={`term${weak ? " low" : ""}`} onMouseEnter={() => light(f.key)} onMouseLeave={() => light(null)} onFocus={() => light(f.key)} onBlur={() => light(null)}>
                <label htmlFor={`t-${f.key}`}>{f.label}</label>
                {ed ? (
                  <span className="money">
                    {ed.prefix && <span aria-hidden>{ed.prefix}</span>}
                    <input id={`t-${f.key}`} className="num" type="number" min="0" step={ed.step} value={ed.get(terms) ?? ""}
                      onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) props.onChange(ed.set(terms, v)); }} aria-describedby={`v-${f.key}`} />
                    <span className="muted" aria-hidden>{ed.suffix(terms)}</span>
                  </span>
                ) : (
                  <input id={`t-${f.key}`} className="num" value={f.value} readOnly />
                )}
                <span className="chip" id={`v-${f.key}`} title={f.cited.quote}>§{f.cited.clause}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="actions">
        <span className="linked">{linked} of {fields.length} terms linked to a clause</span>
        <button className="btn" onClick={() => props.onApprove()} disabled={busy}>Approve terms</button>
      </div>
    </section>
  );
}
