import { describe, expect, it } from "vitest";
import { mapStripeInvoiceToBreakdown, rebuildRunState } from "@/lib/runner";
import { computeExpectedInvoices } from "@/lib/expected";
import { compareInvoices, explainMismatch } from "@/lib/compare";
import { SCENARIOS, monthLabel } from "@/lib/scenarios";
import { SAMPLE_TERMS } from "@/lib/fixtures/sample-terms";

describe("Stripe invoice mapping + comparison (B8 · AC3, AC4)", () => {
  it("maps fee, prepay, usage, and credit-grant discount into InvoiceBreakdown matching expected.ts", () => {
    const terms = SAMPLE_TERMS;
    const rampPriceIds = ["price_2k", "price_5k"];
    const meteredPriceId = "price_meter";
    const prepayPriceId = "price_prepay";

    // Month 1 (Jan): $2,000 fee + $10,000 prepay = $12,000
    const inv1 = mapStripeInvoiceToBreakdown({
      terms,
      rampPriceIds,
      meteredPriceId,
      prepayPriceId,
      invoice: {
        id: "in_jan",
        created: Math.floor(new Date("2027-01-01T00:00:00Z").getTime() / 1000),
        subtotal: 1200000,
        total: 1200000,
        lines: {
          data: [
            { description: "Prepaid commit", amount: 1000000, quantity: 1, pricing: { price_details: { price: prepayPriceId } } },
            { description: "Platform fee", amount: 200000, quantity: 1, pricing: { price_details: { price: "price_2k" } } },
          ],
        },
      },
    });
    expect(inv1.totalCents).toBe(1200000);
    expect(inv1.lines.map((l) => l.kind)).toEqual(["prepay", "fee"]);

    // Month 4 (Apr) in burn-through (2M calls/mo) with typo ($2.50 => $5,000 usage; $2,000 credit remaining)
    const inv4Typo = mapStripeInvoiceToBreakdown({
      terms,
      rampPriceIds,
      meteredPriceId,
      prepayPriceId,
      creditAppliedCents: 200000,
      invoice: {
        id: "in_apr",
        created: Math.floor(new Date("2027-04-01T00:00:00Z").getTime() / 1000),
        subtotal: 1000000,
        total: 800000,
        lines: {
          data: [
            { description: "Platform fee", amount: 500000, quantity: 1, pricing: { price_details: { price: "price_5k" } } },
            { description: "API usage", amount: 500000, quantity: 2000000, pricing: { price_details: { price: meteredPriceId } } },
          ],
        },
      },
    });

    const burn = SCENARIOS.find((s) => s.id === "burn-through")!;
    const expected = computeExpectedInvoices(terms, burn.usage(terms));
    const labels = expected.map((_, i) => monthLabel(terms.term.startDate, i));
    const actual = expected.map((exp, i) => (i === 3 ? inv4Typo : exp));
    const cmp = compareInvoices(expected, actual, labels);
    expect(cmp.firstMismatch).toBe(3);

    const mm = explainMismatch(terms, burn.id, 3, expected[3], inv4Typo, 0);
    expect(mm.clauseRef).toBe("4.2");
    expect(mm.differenceCents).toBe(100000);
    expect(mm.explanation).toContain("$2.50");
  });

  it("marks scenario as error instead of hanging in running if phase is done with missing invoices", () => {
    const runState = rebuildRunState({
      runId: "run_test",
      contractId: "ctr_test",
      terms: SAMPLE_TERMS,
      runnerState: {
        contractId: "ctr_test",
        compiledAt: new Date().toISOString(),
        auditMeterReported: false,
        cursors: SCENARIOS.map((s) => ({
          scenarioId: s.id,
          clockId: "clock_1",
          customerId: "cus_1",
          scheduleId: "sub_sched_1",
          creditGrantId: null,
          monthIndex: 11,
          phase: "done",
          targetTime: 1800000000,
          actualInvoices: [],
        })),
      },
    });
    expect(runState.status).toBe("error");
    expect(runState.scenarios.every((s) => s.status === "error")).toBe(true);
  });
});
