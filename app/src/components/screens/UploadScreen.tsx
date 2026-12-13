"use client";
import { useState } from "react";
import type { ConnectionStatus, ContractSummary } from "@/lib/api-types";
import { OwlMark } from "@/components/shell/OwlMark";

/** S0 Projects, Central Stripe connector & PDF Upload (DESIGN §5). */
export function UploadScreen(props: {
  connection: ConnectionStatus | null;
  contracts?: ContractSummary[];
  activeContractId?: string | null;
  onSelectContract?: (id: string) => Promise<void>;
  onConnect: (key: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onUseSample: () => Promise<void>;
  onPasteText: (text: string) => Promise<void>;
  onUploadPdf: (file: File) => Promise<void>;
  busy: boolean;
  error: { message: string; fix?: string } | null;
}) {
  const { connection, contracts = [], activeContractId, busy, error } = props;
  const [key, setKey] = useState("");
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");

  return (
    <section>
      <div className="hero">
        <div>
          <h1>Every B2B invoice backed by its signed clause.</h1>
          <p className="sub">
            B2B SaaS finance teams lose revenue and trigger disputes manually re-typing signed PDFs into Stripe.
            Owlditor compiles signed contracts straight into Stripe, proves the math with a Notary Gate before go-live,
            and gives your buyer an interactive portal linking every line item back to its clause.
          </p>
        </div>
        <div>
          <div className="connect">
            {connection ? (
              <div className="connected">
                <span><b>Central Stripe connected</b> · {connection.accountName} · {connection.mode === "sandbox" ? "Sandbox" : "Live"} · key ••••{connection.keyLast4}</span>
                <button className="btn ghost" onClick={() => props.onDisconnect()} disabled={busy}>Disconnect</button>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); props.onConnect(key); }}>
                <h2>Central Stripe connector</h2>
                <p>Connect one Stripe account once. Every project and contract compiles and verifies through this central connector.</p>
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

          {contracts.length > 0 && props.onSelectContract && (
            <div className="panel projects" aria-label="Projects and contracts">
              <div className="projects-head">
                <h2>Projects &amp; contracts</h2>
                <span className="muted">{contracts.length} in workspace</span>
              </div>
              {contracts.map((c) => (
                <div key={c.id} className={`project-row${c.id === activeContractId ? " active" : ""}`}>
                  <button type="button" disabled={busy} onClick={() => props.onSelectContract?.(c.id)}>
                    {c.name}
                  </button>
                  <span className="muted">
                    {c.status} · {new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
