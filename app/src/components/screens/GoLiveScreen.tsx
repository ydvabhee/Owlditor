"use client";
import type { PlanStatus } from "@/lib/api-types";
import { OwlMark } from "@/components/shell/OwlMark";

/** S4 Go live (DESIGN §5): the gate shows exactly the two missing conditions; the stamp is the peak moment. */
export function GoLiveScreen(props: {
  contractId?: string | null;
  contractName: string;
  vendorName: string;
  customerName: string;
  allPass: boolean;
  scenarioCount: number;
  termMonths: number;
  plan: PlanStatus;
  live: { firstInvoiceDate: string } | null;
  onStartPlan: () => Promise<void>;
  onActivate: () => Promise<void>;
  onOpenPortal?: () => void;
  busy: boolean;
  error: { message: string; fix?: string } | null;
}) {
  const { allPass, plan, live, busy } = props;
  const planActive = plan.status === "active";
  const first = live ? new Date(`${live.firstInvoiceDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";

  return (
    <section>
      <h1>Deploy to Stripe</h1>
      <p className="sub">Billing for this contract stays locked until the Notary Gate passes and your Owlditor plan is active.</p>
      <div className="golive">
        <div className="panel checks">
          <div className="check"><span className={`dot${allPass ? " yes" : ""}`} aria-hidden>✓</span><span>Every scenario matches the contract{allPass ? "" : " (pass the Notary Gate)"}</span></div>
          <div className="check"><span className={`dot${planActive ? " yes" : ""}`} aria-hidden>✓</span><span>Owlditor plan is active{plan.status === "pending" ? " — waiting for Stripe…" : ""}</span></div>
          <div className="actions" style={{ justifyContent: "flex-start" }}>
            <button className="btn ghost" onClick={() => props.onStartPlan()} disabled={busy || planActive || plan.status === "pending"}>
              {planActive ? "Growth plan active" : plan.status === "pending" ? "Waiting for Stripe…" : "Start Growth plan — $299/mo + $15 per audit"}
            </button>
            {live ? (
              <button className="btn livebtn" disabled>Billing is live</button>
            ) : (
              <button className="btn" onClick={() => props.onActivate()} disabled={busy || !(allPass && planActive)} title="Locked until the Notary Gate passes and your plan is active.">
                Stamp &amp; activate billing
              </button>
            )}
            {(allPass || live) && props.onOpenPortal && (
              <button type="button" className="btn ghost" onClick={() => props.onOpenPortal?.()} disabled={busy}>Open Buyer Portal</button>
            )}
            {(allPass || live) && props.contractId && (
              <a className="btn ghost" href={`/portal/${encodeURIComponent(props.contractId)}`}>Shareable portal ↗</a>
            )}
          </div>
          {props.error && <p className="error" role="alert">{props.error.message}{props.error.fix ? ` ${props.error.fix}` : ""}</p>}
          {live && <p className="live" role="status">{props.contractName.split(" · ")[0]} is live. {props.customerName.split(" ")[0]}&apos;s first invoice goes out on {first}.</p>}
        </div>
        <div className="panel thumb" aria-label="Contract preview">
          {props.contractName}<br />{props.vendorName} → {props.customerName}
          <div className="line" /><div className="line" style={{ width: "80%" }} /><div className="line" /><div className="line" style={{ width: "60%" }} /><div className="line" /><div className="line" style={{ width: "70%" }} />
          <div className={`stamp${live ? " landed" : ""}`} aria-hidden={!live}>
            <div><OwlMark size={46} /><br />Notary Verified<br />{props.termMonths} months · {props.scenarioCount} of {props.scenarioCount}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
