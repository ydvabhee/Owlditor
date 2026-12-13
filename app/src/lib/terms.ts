/**
 * A4 · Contract terms schema (owner: agent 001; 002 reviews).
 * Mirrors samples/expected-terms.json. Every commercial field carries the clause it came from,
 * the verbatim quote (AC1: must appear in the source text) and the extractor's confidence.
 * Money in terms is in MAJOR units (e.g. 2000 = USD 2,000.00) because that is how contracts are written;
 * lib/expected.ts converts to integer cents before doing any arithmetic.
 */
import { z } from "zod";

export const Cited = z.object({
  clause: z.string().min(1), // e.g. "4.2"
  quote: z.string().min(1), // verbatim sentence from the contract
  confidence: z.number().min(0).max(1),
});
export type Cited = z.infer<typeof Cited>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const RampStep = Cited.extend({
  fromMonth: z.number().int().min(1),
  toMonth: z.number().int().min(1),
  monthlyFee: z.number().nonnegative(),
});
export type RampStep = z.infer<typeof RampStep>;

export const Terms = z
  .object({
    contractId: z.string().min(1),
    vendorName: z.string().min(1),
    customer: Cited.extend({
      legalName: z.string().min(1),
      country: z.string().length(2), // ISO-3166 alpha-2 (India export rule, KB §1)
      address: z.string().min(1),
    }),
    currency: Cited.extend({ value: z.string().length(3).toLowerCase() }),
    term: Cited.extend({
      startDate: isoDate,
      months: z.number().int().min(1).max(36),
      endBehavior: z.enum(["cancel", "release"]),
    }),
    // Stripe subscription schedules allow at most 10 current/future phases (KB §3.2).
    ramp: z.array(RampStep).min(1).max(10),
    feeTiming: Cited.extend({ value: z.literal("advance"), anchorDay: z.number().int().min(1).max(28) }),
    prepaidCommit: Cited.extend({
      amount: z.number().positive(),
      invoicedOn: isoDate,
      appliesTo: z.literal("usage"),
      expires: z.literal("end_of_term"),
    }).nullable(),
    overage: Cited.extend({
      unit: z.string().min(1), // e.g. "api_call"
      unitSize: z.number().int().positive(), // e.g. 1000
      pricePerUnitSize: z.number().nonnegative(), // e.g. 2.00 per 1,000
      timing: z.literal("arrears"),
    }),
    paymentTerms: Cited.extend({
      collectionMethod: z.enum(["send_invoice", "charge_automatically"]),
      daysUntilDue: z.number().int().positive().nullable(),
    }),
  })
  .superRefine((t, ctx) => {
    // Ramp must cover months 1..term.months exactly once, in order (no gaps/overlaps).
    let next = 1;
    t.ramp.forEach((r, i) => {
      if (r.fromMonth !== next || r.toMonth < r.fromMonth) {
        ctx.addIssue({ code: "custom", path: ["ramp", i], message: `Ramp step ${i + 1} should start at month ${next}` });
      }
      next = r.toMonth + 1;
    });
    if (next !== t.term.months + 1) {
      ctx.addIssue({ code: "custom", path: ["ramp"], message: `Ramp covers ${next - 1} of ${t.term.months} months` });
    }
    if (t.paymentTerms.collectionMethod === "send_invoice" && t.paymentTerms.daysUntilDue == null) {
      ctx.addIssue({ code: "custom", path: ["paymentTerms", "daysUntilDue"], message: "Net terms need a number of days" });
    }
  });
export type Terms = z.infer<typeof Terms>;

/** Every cited field, flattened — used by the Review screen and by the AC1 verbatim check. */
export function citedFields(t: Terms): { key: string; label: string; value: string; cited: Cited }[] {
  const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  const out = [
    { key: "customer", label: "Customer", value: `${t.customer.legalName} (${t.customer.country})`, cited: t.customer },
    { key: "currency", label: "Currency", value: t.currency.value.toUpperCase(), cited: t.currency },
    { key: "term", label: "Term", value: `${t.term.months} months from ${t.term.startDate}`, cited: t.term },
    ...t.ramp.map((r, i) => ({
      key: `ramp.${i}`,
      label: `Platform fee, months ${r.fromMonth}–${r.toMonth}`,
      value: `${money(r.monthlyFee)} / month`,
      cited: r as Cited,
    })),
    { key: "feeTiming", label: "Fee timing", value: `Monthly in advance, on day ${t.feeTiming.anchorDay}`, cited: t.feeTiming },
  ];
  if (t.prepaidCommit) {
    out.push({ key: "prepaidCommit", label: "Prepaid commitment", value: `${money(t.prepaidCommit.amount)} credit for usage, expires at end of term`, cited: t.prepaidCommit });
  }
  out.push(
    { key: "overage", label: "Overage", value: `${money(t.overage.pricePerUnitSize)} per ${t.overage.unitSize.toLocaleString("en-US")} ${t.overage.unit.replace("_", " ")}s`, cited: t.overage },
    { key: "paymentTerms", label: "Payment terms", value: t.paymentTerms.daysUntilDue ? `Net ${t.paymentTerms.daysUntilDue}` : "Charged automatically", cited: t.paymentTerms },
  );
  return out;
}

/** AC1: every quote must appear verbatim in the source text (whitespace-normalised). Returns the failing keys. */
export function unverifiedQuotes(t: Terms, sourceText: string): string[] {
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  const src = norm(sourceText);
  return citedFields(t).filter((f) => !src.includes(norm(f.cited.quote))).map((f) => f.key);
}
