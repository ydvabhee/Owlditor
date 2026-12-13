"use client";
/**
 * Standalone Buyer Pre-Invoice Portal (/portal/[id]).
 * Lets a buyer inspect any verified contract's upcoming/simulated Stripe invoice, trace every line to its signed PDF clause,
 * and flag a discrepancy to issue a live Stripe Credit Note.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import type { ContractDetailResponse, CreditNoteResponse, InvoiceViewResponse } from "@/lib/api-types";
import { api, ApiCallError } from "@/lib/api-client";
import { useToast } from "@/components/shell/Toast";
import { OwlMark } from "@/components/shell/OwlMark";
import { InvoiceScreen } from "@/components/screens/InvoiceScreen";

export function PortalView({ contractId }: { contractId: string }) {
  const toast = useToast();
  const [detail, setDetail] = useState<ContractDetailResponse | null>(null);
  const [scenarioId, setScenarioId] = useState<string>("");
  const [monthIndex, setMonthIndex] = useState<number>(3);
  const [invoice, setInvoice] = useState<InvoiceViewResponse | null>(null);
  const [creditNotes, setCreditNotes] = useState<Record<number, CreditNoteResponse>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await api.contract(contractId);
        if (cancelled) return;
        setDetail(d);
        const run = d.latestRun;
        if (run?.scenarios.length) {
          const preferred = run.scenarios.find((x) => x.id === "burn-through") ?? run.scenarios[0];
          setScenarioId(preferred.id);
          setMonthIndex(Math.min(3, Math.max(0, preferred.months.length - 1)));
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load contract portal.");
      }
    })();
    return () => { cancelled = true; };
  }, [contractId]);

  useEffect(() => {
    if (!scenarioId) return;
    let cancelled = false;
    setError(null);
    setCreditNotes({});
    api.invoice(contractId, scenarioId, monthIndex)
      .then((res) => { if (!cancelled) setInvoice(res); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Could not load invoice preview."); });
    return () => { cancelled = true; };
  }, [contractId, scenarioId, monthIndex]);

  const scenarios = detail?.latestRun?.scenarios ?? [];
  const activeScenario = scenarios.find((s) => s.id === scenarioId);

  const handleQuestion = async (lineIndex: number, reason?: string) => {
    if (!invoice?.invoice.stripeInvoiceId) return;
    setBusy(true);
    setError(null);
    try {
      const note = await api.creditNote({
        stripeInvoiceId: invoice.invoice.stripeInvoiceId,
        lineIndex,
        reason: reason?.trim() || "Buyer flagged discrepancy in portal",
      });
      setCreditNotes((prev) => ({ ...prev, [lineIndex]: note }));
      toast.show(`Credit Note ${note.creditNoteId} issued`);
    } catch (e) {
      const msg = e instanceof ApiCallError ? e.message : e instanceof Error ? e.message : "Credit note failed.";
      setError(msg);
      toast.show(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--paper)" }}>
      <header className="top" style={{ background: "var(--sheet)" }}>
        <span className="top-left">
          <OwlMark size={24} />
          <b>Owlditor Buyer Portal</b>
          <span className="muted">· {detail?.contract.name ?? contractId}</span>
        </span>
        <span className="top-right">
          <Link className="top-btn" href={`/?c=${encodeURIComponent(contractId)}`}>← Back to Finance Console</Link>
        </span>
      </header>

      <main style={{ margin: "0 auto" }}>
        {scenarios.length > 0 && (
          <div className="panel" style={{ padding: "12px 16px", marginBottom: 18, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ fontSize: 13, color: "var(--ink-2)" }}>
              Scenario:{" "}
              <select
                value={scenarioId}
                onChange={(e) => {
                  const next = scenarios.find((s) => s.id === e.target.value);
                  setScenarioId(e.target.value);
                  if (next) setMonthIndex((m) => Math.min(m, Math.max(0, next.months.length - 1)));
                }}
              >
                {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {activeScenario && (
              <label style={{ fontSize: 13, color: "var(--ink-2)" }}>
                Billing period:{" "}
                <select value={monthIndex} onChange={(e) => setMonthIndex(Number(e.target.value))}>
                  {activeScenario.months.map((m) => <option key={m.index} value={m.index}>{m.label} (Month {m.index + 1})</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <InvoiceScreen data={invoice} creditNotes={creditNotes} busy={busy} onQuestion={handleQuestion} />
      </main>
      {toast.node}
    </div>
  );
}
