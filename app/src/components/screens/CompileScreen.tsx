"use client";
import type { CompiledObject } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import { plannedObjects } from "@/lib/compile-preview";

const GROUPS: { title: string; kinds: CompiledObject["kind"][] }[] = [
  { title: "Prices and meter", kinds: ["meter", "price", "metered_price"] },
  { title: "Ramp schedule", kinds: ["schedule"] },
  { title: "Prepaid credit", kinds: ["invoice_item", "credit_grant"] },
  { title: "Payment terms", kinds: ["settings"] },
];

/** S2 Compile (DESIGN §5): exactly what will exist in the customer's Stripe account, each item tied to its clause. */
export function CompileScreen(props: {
  terms: Terms;
  compiled: CompiledObject[] | null;
  injectTypo: boolean;
  onToggleTypo: (v: boolean) => void;
  onCompile: () => Promise<void>;
  onRunCheck: () => void;
  busy: boolean;
}) {
  const { terms, compiled, injectTypo, busy } = props;
  const objects = compiled ?? plannedObjects(terms, injectTypo);
  const highMonths = new Set(terms.ramp.slice(1).flatMap((r) => Array.from({ length: r.toMonth - r.fromMonth + 1 }, (_, i) => r.fromMonth + i)));

  return (
    <section>
      <h1>Compile to Stripe</h1>
      <p className="sub">This is everything Owlditor will create in your Stripe account. Each object keeps a link to the clause it came from.</p>
      <div className="groups">
        {GROUPS.map((g) => {
          const items = objects.filter((o) => g.kinds.includes(o.kind));
          if (!items.length) return null;
          return (
            <div className="panel group" key={g.title}>
              <h2>{g.title}</h2>
              {g.title === "Ramp schedule" && (
                <div className="ramp" role="img" aria-label={terms.ramp.map((r) => `months ${r.fromMonth}–${r.toMonth} at $${r.monthlyFee.toLocaleString("en-US")}`).join(", ")}>
                  {Array.from({ length: terms.term.months }, (_, i) => <div key={i} className={highMonths.has(i + 1) ? "hi" : ""} />)}
                </div>
              )}
              {items.map((o, i) => (
                <div className="obj" key={i}>
                  <span>{o.label}</span>
                  <span>
                    <span className="chip">§{o.clauseRefs.join(" §")}</span>{" "}
                    {compiled && (o.dashboardUrl ? <a href={o.dashboardUrl} target="_blank" rel="noreferrer">Open in Stripe</a> : <span style={{ color: "var(--pass)", fontSize: 13 }}>{o.kind === "settings" ? "set" : "created"}</span>)}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <details className="demo">
        <summary>Demo controls</summary>
        <label>
          <input type="checkbox" checked={injectTypo} onChange={(e) => props.onToggleTypo(e.target.checked)} disabled={busy} />
          Introduce a typo: overage $2.50 instead of ${terms.overage.pricePerUnitSize.toFixed(2)}
        </label>
      </details>
      <div className="actions">
        {compiled ? (
          <button className="btn" onClick={props.onRunCheck} disabled={busy}>Verify with Notary Gate</button>
        ) : (
          <button className="btn" onClick={() => props.onCompile()} disabled={busy}>{busy ? "Compiling…" : "Compile to Stripe sandbox"}</button>
        )}
      </div>
    </section>
  );
}
