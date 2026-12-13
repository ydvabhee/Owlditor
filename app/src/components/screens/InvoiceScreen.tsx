"use client";
import { useState } from "react";
import type { CreditNoteResponse, InvoiceViewResponse } from "@/lib/api-types";

const usd = (c: number) => `${c < 0 ? "−" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** S5 Buyer Pre-Invoice Portal: click any invoice line to reveal its signed PDF clause and flag discrepancies via live Stripe Credit Notes. */
export function InvoiceScreen(props: {
  data: InvoiceViewResponse | null;
  contractId?: string | null;
  creditNotes?: Record<number, CreditNoteResponse>;
  onQuestion: (lineIndex: number, reason?: string) => Promise<void>;
  busy: boolean;
}) {
  const { data, contractId, creditNotes = {}, busy } = props;
  const [selected, setSelected] = useState<number>(0);
  const [reason, setReason] = useState("Charge does not match the signed contract schedule");

  if (!data) {
    return (
      <section>
        <h1>Buyer Pre-Invoice Portal</h1>
        <p className="sub">Pass the Notary Gate first — this portal renders a verified Stripe invoice with every line linked to its signed clause.</p>
      </section>
    );
  }

  const inv = data.invoice;
  const activeIdx = selected < inv.lines.length ? selected : 0;
  const activeLine = inv.lines[activeIdx];
  const activeQuote = activeLine?.clauseRef ? data.clauseQuotes[activeLine.clauseRef] : null;
  const issuedNote = creditNotes[activeIdx];

  return (
    <section>
      <div className="actions" style={{ justifyContent: "space-between", alignItems: "baseline", marginTop: 0, marginBottom: 12 }}>
        <div>
          <h1>Buyer Pre-Invoice Portal · {data.customerName.split(" ")[0]}</h1>
          <p className="sub" style={{ marginBottom: 0 }}>Click any line item to inspect the exact signed clause that authorized the charge, or flag a discrepancy.</p>
        </div>
        {contractId && (
          <a className="btn ghost" href={`/portal/${encodeURIComponent(contractId)}`}>Standalone portal ↗</a>
        )}
      </div>

      <div className="split">
        <div className="panel invoice">
          <div className="inv-head">
            <div>
              <b>{data.vendorName}</b><br />
              <span className="muted">
                Invoice for {data.customerName} · {day(inv.invoiceDate)}
                {inv.stripeInvoiceId ? ` · ${inv.stripeInvoiceId}` : ""}
              </span>
            </div>
            {data.dueDate && <div className="num">Due {day(data.dueDate)}</div>}
          </div>
          {inv.lines.map((l, i) => (
            <div
              key={i}
              role="button"
              tabIndex={0}
              className={`inv-row${activeIdx === i ? " sel" : ""}`}
              onClick={() => setSelected(i)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(i); } }}
            >
              <span>
                {l.description}{" "}
                {l.clauseRef && <span className="chip">§{l.clauseRef}</span>}
                {creditNotes[i] && <span className="chip" style={{ marginLeft: 6, color: "var(--pass)", borderColor: "#bfdccb" }}>Credited {creditNotes[i].creditNoteId}</span>}
              </span>
              <span className="num">{usd(l.amountCents)}</span>
            </div>
          ))}
          <div className="inv-total num"><span>Total due</span><span>{usd(inv.totalCents)}</span></div>
          <p className="inv-foot">Every billed charge maps back to a verified clause in your signed order form.</p>
        </div>

        <aside className="panel portal-side" aria-label="Signed clause and dispute resolution">
          <h2>Source contract clause</h2>
          {activeLine && (
            <div>
              <div style={{ fontWeight: 500, marginBottom: 6 }}>
                {activeLine.description} · <span className="num">{usd(activeLine.amountCents)}</span>
              </div>
              {activeLine.clauseRef && activeQuote ? (
                <div className="clausepop">
                  <b>§{activeLine.clauseRef}</b> — &ldquo;{activeQuote}&rdquo;
                </div>
              ) : (
                <div className="muted">This adjustment reflects automatic prepaid credit or Stripe invoice balance draw-down.</div>
              )}
            </div>
          )}

          <div style={{ borderTop: "1px solid var(--rule)", paddingTop: 12 }}>
            <h2 style={{ marginBottom: 6 }}>Flag Discrepancy → Credit Note</h2>
            <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>
              Disagree with this line? Issue an instant Stripe Credit Note against invoice {inv.stripeInvoiceId ?? "preview"}.
            </p>
            <label className="visually-hidden" htmlFor="cn-reason">Discrepancy reason</label>
            <textarea id="cn-reason" value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
            <div className="actions" style={{ justifyContent: "flex-start", marginTop: 10 }}>
              <button
                type="button"
                className="btn"
                disabled={busy || !inv.stripeInvoiceId || !reason.trim()}
                onClick={() => props.onQuestion(activeIdx, reason.trim())}
              >
                Flag Discrepancy &amp; Issue Credit Note
              </button>
            </div>
          </div>

          {issuedNote && (
            <div className="cn-badge" role="status">
              <b>Stripe Credit Note issued:</b> {issuedNote.creditNoteId}
              {typeof issuedNote.amountCents === "number" ? ` · ${usd(issuedNote.amountCents)} credited` : ""}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
