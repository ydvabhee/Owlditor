import { describe, expect, it } from "vitest";
import { computeExpectedInvoices } from "@/lib/expected";
import { compareInvoices, explainMismatch } from "@/lib/compare";
import { SCENARIOS, monthLabel } from "@/lib/scenarios";
import { SAMPLE_TERMS } from "@/lib/fixtures/sample-terms";

const typo = { ...SAMPLE_TERMS, overage: { ...SAMPLE_TERMS.overage, pricePerUnitSize: 2.5 } };
const labels = Array.from({ length: 13 }, (_, i) => monthLabel("2027-01-01", i));
const opts = { includeFinalArrearsInvoice: false };

describe("compare + explain (A6)", () => {
  it("correct billing passes every scenario", () => {
    for (const s of SCENARIOS) {
      const u = s.usage(SAMPLE_TERMS);
      const o = { includeFinalArrearsInvoice: s.checksFinalInvoice };
      const exp = computeExpectedInvoices(SAMPLE_TERMS, u, o);
      expect(compareInvoices(exp, computeExpectedInvoices(SAMPLE_TERMS, u, o), labels).passed, s.id).toBe(true);
    }
  });
  it("typo $2.50 is caught by burn-through: first mismatch April, −$3,000 explained with clause 4.2 and the hidden months", () => {
    const s = SCENARIOS.find((x) => x.id === "burn-through")!;
    const u = s.usage(SAMPLE_TERMS);
    expect(u[0]).toBe(2_000_000);
    const exp = computeExpectedInvoices(SAMPLE_TERMS, u, opts);
    const act = computeExpectedInvoices(typo, u, opts);
    const c = compareInvoices(exp, act, labels);
    expect(c.passed).toBe(false);
    expect(c.firstMismatch).toBe(3);
    expect(c.months[3].label).toBe("Apr");
    expect(c.hiddenDiffMonths).toEqual([1, 2]);
    const m = explainMismatch(SAMPLE_TERMS, s.id, 3, exp[3], act[3], c.hiddenDiffMonths.length);
    expect(m.differenceCents).toBe(300_000);
    expect(m.clauseRef).toBe("4.2");
    expect(m.explanation).toContain("$2.50");
    expect(m.explanation).toContain("hid the difference for 2 months");
  });
  it("typo is NOT caught by steady usage (why we need several scenarios)", () => {
    const u = SCENARIOS[0].usage(SAMPLE_TERMS);
    expect(u[0]).toBe(300_000);
    expect(compareInvoices(computeExpectedInvoices(SAMPLE_TERMS, u, opts), computeExpectedInvoices(typo, u, opts), labels).passed).toBe(true);
  });
  it("pending months while the clock is still running", () => {
    const exp = computeExpectedInvoices(SAMPLE_TERMS, SCENARIOS[0].usage(SAMPLE_TERMS), opts);
    const c = compareInvoices(exp, [exp[0], null], labels);
    expect(c.months[1].state).toBe("pending");
    expect(c.passed).toBe(false);
  });
  it("scenario subtitles read like the design", () => {
    expect(SCENARIOS[0].describe(SCENARIOS[0].usage(SAMPLE_TERMS), SAMPLE_TERMS)).toBe("300k calls / month");
    expect(SCENARIOS[2].describe(SCENARIOS[2].usage(SAMPLE_TERMS), SAMPLE_TERMS)).toBe("1.5M calls in Mar");
  });
});
