/**
 * A6 · Compare expected vs actual invoices (owner: agent 001). PURE.
 * A month "matches" when the totals are equal to the cent. We also track lines that differ while the total still
 * matches (e.g. a wrong usage price absorbed by the prepaid credit) so the explanation can say the bug was hidden.
 */
import type { InvoiceBreakdown, LineKind, Mismatch, MonthCell } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import { toCents } from "@/lib/expected";

const KINDS: LineKind[] = ["fee", "prepay", "usage", "credit"];
const byKind = (inv: InvoiceBreakdown) =>
  Object.fromEntries(KINDS.map((k) => [k, inv.lines.filter((l) => l.kind === k).reduce((a, l) => a + l.amountCents, 0)])) as Record<LineKind, number>;

export type Comparison = {
  months: MonthCell[];
  /** Index of the first invoice whose total differs, or null. */
  firstMismatch: number | null;
  /** Invoices where some line differed but the total still matched (hidden by the credit). */
  hiddenDiffMonths: number[];
  passed: boolean;
};

/** `actual[i] === null` means Stripe hasn't produced invoice i yet (still running) → "pending". */
export function compareInvoices(expected: InvoiceBreakdown[], actual: (InvoiceBreakdown | null)[], labels: string[]): Comparison {
  let firstMismatch: number | null = null;
  const hiddenDiffMonths: number[] = [];
  const months: MonthCell[] = expected.map((exp, i) => {
    const act = actual[i] ?? null;
    if (!act) return { index: i, label: labels[i] ?? `#${i + 1}`, state: "pending", expectedCents: exp.totalCents, actualCents: null };
    const match = act.totalCents === exp.totalCents;
    if (!match && firstMismatch === null) firstMismatch = i;
    if (match) {
      const e = byKind(exp), a = byKind(act);
      if (KINDS.some((k) => e[k] !== a[k])) hiddenDiffMonths.push(i);
    }
    return { index: i, label: labels[i] ?? `#${i + 1}`, state: match ? "match" : "mismatch", expectedCents: exp.totalCents, actualCents: act.totalCents, firstMismatch: false };
  });
  if (firstMismatch !== null) months[firstMismatch].firstMismatch = true;
  const done = months.every((m) => m.state !== "pending");
  return { months, firstMismatch, hiddenDiffMonths, passed: done && firstMismatch === null };
}

const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Price per unit block that Stripe actually charged on a usage line, if derivable. */
function impliedBlockPrice(terms: Terms, inv: InvoiceBreakdown): number | null {
  const line = inv.lines.find((l) => l.kind === "usage" && l.quantity && l.quantity > 0);
  if (!line || !line.quantity) return null;
  const blocks = Math.ceil(line.quantity / terms.overage.unitSize);
  return blocks > 0 ? Math.round(line.amountCents / blocks) : null;
}

/** Build the S3 "Hoot" detail for one mismatching invoice: which clause, by how much, and one plain-language reason. */
export function explainMismatch(terms: Terms, scenarioId: string, monthIndex: number, expected: InvoiceBreakdown, actual: InvoiceBreakdown, hiddenBefore: number): Mismatch {
  const e = byKind(expected), a = byKind(actual);
  const worst = KINDS.map((k) => ({ k, d: a[k] - e[k] })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  const clauseFor: Record<LineKind, { ref: string | null; quote: string | null }> = {
    fee: { ref: terms.ramp[0].clause, quote: terms.ramp[0].quote },
    prepay: { ref: terms.prepaidCommit?.clause ?? null, quote: terms.prepaidCommit?.quote ?? null },
    usage: { ref: terms.overage.clause, quote: terms.overage.quote },
    credit: { ref: terms.prepaidCommit?.clause ?? null, quote: terms.prepaidCommit?.quote ?? null },
  };
  let kind = worst.k;
  // A wrong usage price also changes how much credit is used; blame the price, not the credit.
  if (kind === "credit" && a.usage !== e.usage) kind = "usage";
  const fee = terms.ramp.find((r) => toCents(r.monthlyFee) === e.fee) ?? terms.ramp[0];
  if (kind === "fee") clauseFor.fee = { ref: fee.clause, quote: fee.quote };

  let explanation: string;
  if (kind === "usage") {
    const charged = impliedBlockPrice(terms, actual);
    const unitTxt = `per ${terms.overage.unitSize.toLocaleString("en-US")} ${terms.overage.unit.replace(/_/g, " ")}s`;
    explanation = charged !== null && charged !== toCents(terms.overage.pricePerUnitSize)
      ? `The usage price in Stripe is ${usd(charged)} ${unitTxt}; clause ${terms.overage.clause} says ${usd(toCents(terms.overage.pricePerUnitSize))}.`
      : `Usage on this invoice is billed differently from clause ${terms.overage.clause}.`;
    if (hiddenBefore > 0 && terms.prepaidCommit) {
      explanation += ` The prepaid credit hid the difference for ${hiddenBefore} ${hiddenBefore === 1 ? "month" : "months"}, so a single happy-path test would have missed it.`;
    }
  } else if (kind === "fee") {
    explanation = `The platform fee on this invoice is ${usd(a.fee)}; clause ${fee.clause} says ${usd(e.fee)}.`;
  } else if (kind === "prepay") {
    explanation = `The prepaid commitment charged is ${usd(a.prepay)}; clause ${terms.prepaidCommit?.clause ?? "?"} says ${usd(e.prepay)}.`;
  } else {
    explanation = `The prepaid credit applied is ${usd(-a.credit)}; the contract allows ${usd(-e.credit)} on this invoice.`;
  }
  return {
    scenarioId,
    monthIndex,
    clauseRef: clauseFor[kind].ref,
    clauseQuote: clauseFor[kind].quote,
    expected,
    actual,
    differenceCents: actual.totalCents - expected.totalCents,
    explanation,
  };
}
