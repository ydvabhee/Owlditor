"use client";
import { useState } from "react";
import type { Mismatch, RunState } from "@/lib/api-types";

const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd0 = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });

/** S3 Owl Check (DESIGN §5): one lane per scenario, a clock strip of invoices, and the Hoot drawer for the first mismatch. */
export function CheckScreen(props: { run: RunState | null; running: boolean; onRun: () => void; onFixAndRerun: () => void; onContinue: () => void; typoInjected: boolean }) {
  const { run, running } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const failedCount = run?.scenarios.filter((s) => s.status === "failed").length ?? 0;
  const total = run?.scenarios.length ?? 6;
  const verdict = !run
    ? `Ready to check ${total} scenarios.`
    : run.status === "running"
      ? failedCount ? `Checking ${total} scenarios… ${failedCount} doesn't match yet.` : `Checking ${total} scenarios…`
      : run.status === "passed"
        ? `${total} of ${total} scenarios match the contract.`
        : run.status === "error"
          ? "The check stopped with an error. Re-run it to start a fresh set of clocks."
          : `${failedCount} ${failedCount === 1 ? "scenario doesn't" : "scenarios don't"} match the contract.`;
  const bad = run && (run.status === "failed" || run.status === "error" || failedCount > 0);
  const header = run?.scenarios.reduce((a, s) => (s.months.length > a.length ? s.months : a), run.scenarios[0].months) ?? [];
  const cols = Math.max(header.length, 12);
  const drawer: Mismatch | undefined = run?.mismatches.find((m) => m.scenarioId === openId) ?? (run?.status === "failed" ? run.mismatches[0] : undefined);

  return (
    <section>
      <h1>Notary Gate · Contract Verification</h1>
      <p className="sub">Before billing can go live, Owlditor verifies every future billing cycle in Stripe against the signed contract and blocks deployment on any mismatch.</p>
      <p className={`verdict${bad ? " bad" : ""}`} aria-live="polite">{verdict}</p>
      <div className="panel">
        <div className="months">
          <span />
          <div className="strip" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {header.map((m) => <div key={m.index}>{m.label}</div>)}
          </div>
          <span>Expected / Stripe</span>
        </div>
        <div className="lanes">
          {(run?.scenarios ?? []).map((s) => (
            <div className="lane" key={s.id}>
              <div className="name">{s.name}<small>{s.description}</small></div>
              <div className="strip" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
                {s.months.map((m) => {
                  const firstBad = m.state === "mismatch" && m.firstMismatch;
                  const cls = m.state === "match" ? "cell ok" : m.state === "mismatch" ? (firstBad ? "cell hoot" : "cell diff") : "cell";
                  const label = `${s.name}, ${m.label} invoice: ${m.state === "pending" ? "not run yet" : m.state === "match" ? `matches (${usd(m.expectedCents)})` : `expected ${usd(m.expectedCents)}, Stripe ${usd(m.actualCents ?? 0)}`}`;
                  return (
                    <button key={m.index} className={cls} aria-label={label} title={label} onClick={() => m.state === "mismatch" && setOpenId(s.id)}>
                      {m.state === "match" ? "✓" : firstBad ? "Hoot" : m.state === "mismatch" ? "≠" : ""}
                    </button>
                  );
                })}
              </div>
              <div className="totals num">
                <b>{usd0(s.expectedTotalCents)}</b> / {s.actualTotalCents === null ? "—" : <b className={s.actualTotalCents !== s.expectedTotalCents ? "bad" : undefined}>{usd0(s.actualTotalCents)}</b>}
              </div>
            </div>
          ))}
          {!run && <p className="muted" style={{ padding: "8px 18px" }}>Six scenarios: steady usage, commit burn-through, spike on ramp day, zero-usage month, unused credit, final month after term.</p>}
        </div>
      </div>

      {drawer && (
        <div className="panel drawer" role="region" aria-label="Mismatch details">
          <h2>Hoot — the {monthName(drawer.actual.invoiceDate)} invoice doesn&apos;t match clause {drawer.clauseRef ?? "?"}</h2>
          {drawer.clauseQuote && <div className="quote">{drawer.clauseRef} {drawer.clauseQuote}</div>}
          <div className="cmp num">
            <span>Contract says</span><span>{equation(drawer.expected)} = <b>{usd(drawer.expected.totalCents)}</b></span>
            <span>Stripe would bill</span><span>{equation(drawer.actual)} = <b>{usd(drawer.actual.totalCents)}</b></span>
            <span>Difference</span><span><b style={{ color: "var(--hoot)" }}>{usd(drawer.differenceCents)}</b></span>
          </div>
          <p className="why">Why: {drawer.explanation}</p>
        </div>
      )}

      <div className="actions">
        {!run || run.status === "error" ? (
          <button className="btn" onClick={props.onRun} disabled={running}>{run ? "Re-run Notary Gate" : "Verify with Notary Gate"}</button>
        ) : run.status === "running" ? (
          <button className="btn" disabled>Verifying…</button>
        ) : run.status === "failed" ? (
          <button className="btn" onClick={props.onFixAndRerun} disabled={running}>{props.typoInjected ? "Fix the price and re-verify" : "Re-run Notary Gate"}</button>
        ) : (
          <button className="btn" onClick={props.onContinue}>Continue to go live</button>
        )}
      </div>
    </section>
  );
}

const KIND_LABEL: Record<string, string> = { fee: "fee", prepay: "prepaid commitment", usage: "usage", credit: "credit" };

/** "$5,000 fee + $4,000 usage − $2,000 credit" — the same arithmetic the drawer's totals use. */
function equation(inv: { lines: { kind: string; amountCents: number }[] }) {
  if (!inv.lines.length) return "$0";
  return inv.lines
    .map((l, i) => `${i === 0 ? (l.amountCents < 0 ? "−" : "") : l.amountCents < 0 ? " − " : " + "}${usd0(Math.abs(l.amountCents))} ${KIND_LABEL[l.kind] ?? l.kind}`)
    .join("");
}
