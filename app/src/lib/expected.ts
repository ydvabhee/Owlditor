/**
 * A5 · Expected-invoice calculator — the oracle (owner: agent 001). PURE: no I/O, no LLM (AC4).
 * Input: approved Terms + usage per month of the term. Output: the invoices the contract says should exist.
 *
 * Billing rules (KB §4, BUILD_PLAN §5 — 🧪 to be confirmed by T1/T2/T6):
 * - Platform fee (ramp) is invoiced in ADVANCE for month k on invoice k.
 * - The prepaid commitment is a one-time charge on invoice 1.
 * - Usage is invoiced in ARREARS: invoice k carries usage of month k−1 (invoice 1 has none).
 * - Usage price = ceil(units / unitSize) × price per unitSize (contract is silent on rounding; Stripe transform_quantity round=up).
 * - The prepaid credit only offsets usage lines, never fees, until it runs out.
 * - After the term, one final invoice carries the last month's usage (if Stripe emits it — T6). Clause 4.1 credits usage
 *   "during the Term", so by default the credit still covers that final usage.
 * All arithmetic is in integer cents.
 */
import type { InvoiceBreakdown, InvoiceLine } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";

export type ExpectedOptions = {
  /** Emit the post-term invoice that carries the last month's usage. Default true. */
  includeFinalArrearsInvoice?: boolean;
  /** Clause 4.1 reading: usage incurred during the term is credited even if billed after it. Default true. */
  creditCoversFinalArrears?: boolean;
};

export const toCents = (major: number) => Math.round(major * 100);

/** Add whole months to a YYYY-MM-DD date in UTC, keeping the anchor day (anchor ≤ 28 by schema, so no overflow). */
export function addMonths(isoDate: string, n: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, d));
  return dt.toISOString().slice(0, 10);
}

export function feeForMonth(terms: Terms, month1: number): { cents: number; clause: string } {
  const step = terms.ramp.find((r) => month1 >= r.fromMonth && month1 <= r.toMonth);
  if (!step) throw new Error(`No ramp step covers month ${month1}`);
  return { cents: toCents(step.monthlyFee), clause: step.clause };
}

export function usageCents(terms: Terms, units: number): number {
  if (units <= 0) return 0;
  const blocks = Math.ceil(units / terms.overage.unitSize);
  return blocks * toCents(terms.overage.pricePerUnitSize);
}

const fmtUnits = (n: number) => n.toLocaleString("en-US");
const monthYear = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export function computeExpectedInvoices(terms: Terms, usage: number[], opts: ExpectedOptions = {}): InvoiceBreakdown[] {
  const { includeFinalArrearsInvoice = true, creditCoversFinalArrears = true } = opts;
  const months = terms.term.months;
  if (usage.length !== months) throw new Error(`Expected ${months} months of usage, got ${usage.length}`);
  if (usage.some((u) => !Number.isFinite(u) || u < 0)) throw new Error("Usage must be non-negative numbers");

  let credit = terms.prepaidCommit ? toCents(terms.prepaidCommit.amount) : 0;
  const creditClause = terms.prepaidCommit?.clause ?? null;
  const invoices: InvoiceBreakdown[] = [];

  const usageAndCredit = (lines: InvoiceLine[], units: number, monthLabel: string, creditAllowed: boolean) => {
    const amount = usageCents(terms, units);
    if (amount === 0) return;
    lines.push({ kind: "usage", description: `API usage · ${monthLabel} · ${fmtUnits(units)} ${terms.overage.unit.replace(/_/g, " ").replace(/^api /i, "")}s`, amountCents: amount, clauseRef: terms.overage.clause, quantity: units });
    if (creditAllowed && credit > 0) {
      const applied = Math.min(credit, amount);
      credit -= applied;
      lines.push({ kind: "credit", description: "Prepaid credit applied", amountCents: -applied, clauseRef: creditClause });
    }
  };

  for (let k = 1; k <= months; k++) {
    const date = addMonths(terms.term.startDate, k - 1);
    const lines: InvoiceLine[] = [];
    const fee = feeForMonth(terms, k);
    lines.push({ kind: "fee", description: `Platform fee · ${monthYear(date)}`, amountCents: fee.cents, clauseRef: fee.clause });
    if (k === 1 && terms.prepaidCommit) {
      lines.push({ kind: "prepay", description: "Prepaid usage commitment", amountCents: toCents(terms.prepaidCommit.amount), clauseRef: terms.prepaidCommit.clause });
    }
    if (k > 1) usageAndCredit(lines, usage[k - 2], monthYear(addMonths(terms.term.startDate, k - 2)), true);
    invoices.push({ invoiceDate: date, lines, totalCents: sum(lines) });
  }

  if (includeFinalArrearsInvoice) {
    const lines: InvoiceLine[] = [];
    usageAndCredit(lines, usage[months - 1], monthYear(addMonths(terms.term.startDate, months - 1)), creditCoversFinalArrears);
    invoices.push({ invoiceDate: addMonths(terms.term.startDate, months), lines, totalCents: sum(lines) });
  }
  return invoices;
}

export const sum = (lines: InvoiceLine[]) => lines.reduce((a, l) => a + l.amountCents, 0);
export const totalOf = (invoices: InvoiceBreakdown[]) => invoices.reduce((a, i) => a + i.totalCents, 0);
