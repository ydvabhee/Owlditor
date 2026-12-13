/**
 * A7 · What Compile will create, derived from approved Terms (owner: agent 001). PURE.
 * Used by the Compile screen before compiling and by the mock API. 002's real compile (B7) returns the same shape
 * with stripeId/dashboardUrl filled in; labels should match so the screen doesn't jump.
 */
import type { CompiledObject } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";

const usd = (n: number, digits = 0) => `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;

export const TYPO_PRICE = 2.5;

export function plannedObjects(t: Terms, injectTypo = false): CompiledObject[] {
  const price = injectTypo ? TYPO_PRICE : t.overage.pricePerUnitSize;
  const unit = t.overage.unit.replace(/_/g, " ").replace(/^api /i, "");
  const objs: CompiledObject[] = [
    { kind: "meter", label: `Meter: ${t.overage.unit.replace(/_/g, " ")}s (sum)`, clauseRefs: [t.overage.clause] },
    ...t.ramp.map((r) => ({ kind: "price" as const, label: `Platform fee ${usd(r.monthlyFee)} / month`, clauseRefs: [r.clause] })),
    { kind: "metered_price", label: `Overage ${usd(price, 2)} per ${t.overage.unitSize.toLocaleString("en-US")} ${unit}s (metered)`, clauseRefs: [t.overage.clause] },
    { kind: "schedule", label: `Subscription schedule · ${t.ramp.length} ${t.ramp.length === 1 ? "phase" : "phases"} · no proration · ends after ${t.term.months} months`, clauseRefs: [t.term.clause, t.feeTiming.clause] },
  ];
  if (t.prepaidCommit) {
    objs.push(
      { kind: "invoice_item", label: `One-time charge ${usd(t.prepaidCommit.amount)} on the first invoice`, clauseRefs: [t.prepaidCommit.clause] },
      { kind: "credit_grant", label: `Credit grant ${usd(t.prepaidCommit.amount)} · usage only · also covers the last month's usage billed after the term`, clauseRefs: [t.prepaidCommit.clause] },
    );
  }
  objs.push({
    kind: "settings",
    label: t.paymentTerms.daysUntilDue ? `Send invoice · due in ${t.paymentTerms.daysUntilDue} days · ${t.currency.value.toUpperCase()}` : `Charge automatically · ${t.currency.value.toUpperCase()}`,
    clauseRefs: [t.currency.clause, t.paymentTerms.clause],
  });
  return objs;
}
