/**
 * A6 · Scenario templates for the Owl Check (owner: agent 001).
 * Deterministic usage patterns derived from the contract itself, so they work for any approved Terms.
 * (Roadmap: an LLM may propose extra scenarios, but only by choosing numbers inside these bounds.)
 * Usage values are in the contract's usage unit (e.g. API calls).
 */
import type { Terms } from "@/lib/terms";
import { toCents } from "@/lib/expected";

export type ScenarioTemplate = {
  id: string;
  name: string;
  /** Short subtitle shown under the name in the Owl Check lane. */
  describe: (usage: number[], terms: Terms) => string;
  usage: (terms: Terms) => number[];
  /** Whether this scenario checks the post-term invoice (T6). */
  checksFinalInvoice: boolean;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (startDate: string, index0: number) => MONTHS[(Number(startDate.slice(5, 7)) - 1 + index0) % 12];

/** Usage units whose charge is ≈ `dollars` (rounded to whole unit blocks). */
function unitsForDollars(terms: Terms, dollars: number): number {
  const priceCents = toCents(terms.overage.pricePerUnitSize);
  if (priceCents === 0) return 0;
  const blocks = Math.round(toCents(dollars) / priceCents);
  return blocks * terms.overage.unitSize;
}

/** Reference monthly spend: 1/1 of the commit spread over the term, or 10% of the first platform fee if there's no commit. */
function base(terms: Terms): number {
  return terms.prepaidCommit ? terms.prepaidCommit.amount : terms.ramp[0].monthlyFee * 10;
}

const compact = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);
const unitName = (t: Terms) => t.overage.unit.replace(/_/g, " ").replace(/^api /i, "") + "s";

/** Month before the first price increase (the "ramp day" edge), or the middle month if the ramp is flat. */
function rampEdgeMonth(terms: Terms): number {
  return terms.ramp.length > 1 ? terms.ramp[0].toMonth : Math.ceil(terms.term.months / 2);
}

export const SCENARIOS: ScenarioTemplate[] = [
  {
    id: "steady",
    name: "Steady usage",
    usage: (t) => Array(t.term.months).fill(unitsForDollars(t, base(t) * 0.06)),
    describe: (u, t) => `${compact(u[0])} ${unitName(t)} / month`,
    checksFinalInvoice: false,
  },
  {
    id: "burn-through",
    name: "Commit burn-through",
    usage: (t) => Array(t.term.months).fill(unitsForDollars(t, base(t) * 0.4)),
    describe: (u, t) => `${compact(u[0])} ${unitName(t)} / month`,
    checksFinalInvoice: false,
  },
  {
    id: "ramp-spike",
    name: "Spike on ramp day",
    usage: (t) => {
      const u = Array(t.term.months).fill(unitsForDollars(t, base(t) * 0.06));
      u[rampEdgeMonth(t) - 1] = unitsForDollars(t, base(t) * 0.3);
      return u;
    },
    describe: (u, t) => {
      const m = rampEdgeMonth(t) - 1;
      return `${compact(u[m])} ${unitName(t)} in ${monthLabel(t.term.startDate, m)}`;
    },
    checksFinalInvoice: false,
  },
  {
    id: "zero-month",
    name: "Zero-usage month",
    usage: (t) => {
      const u = Array(t.term.months).fill(unitsForDollars(t, base(t) * 0.06));
      u[Math.min(5, t.term.months - 1)] = 0;
      return u;
    },
    describe: (_u, t) => `No usage in ${monthLabel(t.term.startDate, Math.min(5, t.term.months - 1))}`,
    checksFinalInvoice: false,
  },
  {
    id: "unused-credit",
    name: "Unused credit at term end",
    usage: (t) => Array(t.term.months).fill(unitsForDollars(t, base(t) * 0.02)),
    describe: (u, t) => `Light use: ${compact(u[0])} ${unitName(t)} / month`,
    checksFinalInvoice: false,
  },
  {
    id: "final-month",
    name: "Final month after term",
    usage: (t) => Array(t.term.months).fill(unitsForDollars(t, base(t) * 0.06)),
    describe: (_u, t) => `Last month's usage billed ${monthLabel(t.term.startDate, t.term.months)} after the term`,
    checksFinalInvoice: true,
  },
];
