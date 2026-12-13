"use client";
import { useState } from "react";
import type { InvoiceViewResponse } from "@/lib/api-types";

const usd = (c: number) => `${c < 0 ? "−" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** S5 Customer's invoice (DESIGN §5): a normal invoice where every line links to the clause that created it. */
export function InvoiceScreen(props: { data: InvoiceViewResponse | null; onQuestion: (lineIndex: number) => Promise<void>; busy: boolean }) {
  const { data, busy } = props;
  const [open, setOpen] = useState<number | null>(null);
  if (!data) return <section><h1>What the customer sees</h1><p className="sub">Run the Owl Check first — this view shows one of the simulated invoices.</p></section>;
  const inv = data.invoice;
  return (
    <section>
      <h1>What {data.customerName.split(" ")[0]} sees</h1>
      <p className="sub">A normal invoice, except every line links to the clause that created it.</p>
      <div className="panel invoice">
        <div className="inv-head">
          <div><b>{data.vendorName}</b><br /><span className="muted">Invoice for {data.customerName} · {day(inv.invoiceDate)} (simulated)</span></div>
          {data.dueDate && <div className="num">Due {day(data.dueDate)}</div>}
        </div>
        {inv.lines.map((l, i) => (
          <div className="inv-row" key={i}>
            <span>
              {l.description}{" "}
              {l.clauseRef && (
                <button className="chip" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>§{l.clauseRef}</button>
              )}
            </span>
            <span className="num">{usd(l.amountCents)}</span>
            <button className="q" onClick={() => props.onQuestion(i)} disabled={busy}>Question this line</button>
            {open === i && l.clauseRef && <div className="clausepop">{l.clauseRef} {data.clauseQuotes[l.clauseRef]}</div>}
          </div>
        ))}
        <div className="inv-total num"><span>Total due</span><span>{usd(inv.totalCents)}</span></div>
        <p className="inv-foot">Every line on this invoice is backed by your signed order form.</p>
      </div>
    </section>
  );
}
