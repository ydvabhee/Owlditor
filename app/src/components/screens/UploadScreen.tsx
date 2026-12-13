"use client";
import { useState } from "react";
import type { ConnectionStatus } from "@/lib/api-types";
import { OwlMark } from "@/components/shell/OwlMark";

/** S0 Upload + S0a Connect Stripe (DESIGN §5). The drop zone stays locked until a Stripe account is connected. */
export function UploadScreen(props: {
  connection: ConnectionStatus | null;
  onConnect: (key: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onUseSample: () => Promise<void>;
  onPasteText: (text: string) => Promise<void>;
  onUploadPdf: (file: File) => Promise<void>;
  busy: boolean;
  error: { message: string; fix?: string } | null;
}) {
  const { connection, busy, error } = props;
  const [key, setKey] = useState("");
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");

  return (
    <section>
      <div className="hero">
        <div>
          <h1>Every contract, audited before it bills.</h1>
          <p className="sub">
            Owlditor reads your signed order form, sets up the billing in Stripe, and runs twelve months of invoices on test clocks.
            Billing can&apos;t go live until every invoice matches the contract.
          </p>
        </div>
        <div>
          <div className="connect">
            {connection ? (
              <div className="connected">
                <span><b>Connected</b> · {connection.accountName} · {connection.mode === "sandbox" ? "Sandbox" : "Live"} · key ••••{connection.keyLast4}</span>
                <button className="btn ghost" onClick={() => props.onDisconnect()} disabled={busy}>Disconnect</button>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); props.onConnect(key); }}>
                <h2>Connect the Stripe account you bill from</h2>
                <p>Owlditor builds and tests the billing inside your own Stripe account. It can&apos;t move money.</p>
                <div className="row">
                  <label className="visually-hidden" htmlFor="rk">Restricted API key</label>
                  <input id="rk" value={key} onChange={(e) => setKey(e.target.value)} placeholder="rk_test_…" autoComplete="off" spellCheck={false} />
                  <button className="btn" type="submit" disabled={busy || !key.trim()}>Connect</button>
                </div>
                <details>
                  <summary>How to create a restricted key</summary>
                  In Stripe, open Developers → API keys → Create secret key, choose the third-party option, and give it:
                  <ul>
                    <li>Account information: read</li>
                    <li>Products, prices and billing meters: write</li>
                    <li>Customers, subscriptions and subscription schedules: write</li>
                    <li>Invoices, credit notes and credit grants: write</li>
                    <li>Test clocks: write</li>
                  </ul>
                </details>
                <div className="alt"><button type="button" className="btn ghost" disabled>Install the Owlditor Stripe App · coming soon</button></div>
              </form>
            )}
            {error && <p className="error" role="alert">{error.message}{error.fix ? ` ${error.fix}` : ""}</p>}
          </div>

          <div className={`drop${connection ? "" : " locked"}`} aria-disabled={!connection}>
            <OwlMark size={56} blink={busy} />
            <p>Drop a signed order form (PDF) or paste its text.</p>
            <button className="btn" onClick={() => props.onUseSample()} disabled={busy || !connection}>Use the sample contract</button>
            <div style={{ marginTop: 10, display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <label className="btn ghost" style={{ display: "inline-block" }}>
                Upload a PDF
                <input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && props.onUploadPdf(e.target.files[0])} disabled={busy || !connection} />
              </label>
              <button className="btn ghost" onClick={() => setPasting((p) => !p)} disabled={busy || !connection}>Paste text</button>
            </div>
            {pasting && (
              <form onSubmit={(e) => { e.preventDefault(); props.onPasteText(text); }}>
                <label className="visually-hidden" htmlFor="ctext">Contract text</label>
                <textarea id="ctext" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the signed order form here" />
                <div className="actions"><button className="btn" type="submit" disabled={busy || text.trim().length < 50}>Read this contract</button></div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
