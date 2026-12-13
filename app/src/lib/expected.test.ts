import { describe, expect, it } from "vitest";
import { computeExpectedInvoices, totalOf, addMonths } from "@/lib/expected";
import { SAMPLE_TERMS } from "@/lib/fixtures/sample-terms";
import { SAMPLE_CONTRACT_TEXT } from "@/lib/fixtures/sample-contract";
import { Terms, unverifiedQuotes } from "@/lib/terms";

const twelve = (n: number) => Array(12).fill(n);
const termOnly = { includeFinalArrearsInvoice: false };
const withPrice = (p: number) => ({ ...SAMPLE_TERMS, overage: { ...SAMPLE_TERMS.overage, pricePerUnitSize: p } });

describe("sample terms (A4)", () => {
  it("validate against the schema", () => expect(Terms.safeParse(SAMPLE_TERMS).success).toBe(true));
  it("quote every clause verbatim from the sample contract (AC1)", () => expect(unverifiedQuotes(SAMPLE_TERMS, SAMPLE_CONTRACT_TEXT)).toEqual([]));
  it("reject a ramp with a gap", () => {
    const bad = { ...SAMPLE_TERMS, ramp: [{ ...SAMPLE_TERMS.ramp[0] }, { ...SAMPLE_TERMS.ramp[1], fromMonth: 5 }] };
    expect(Terms.safeParse(bad).success).toBe(false);
  });
});

describe("expected invoices (A5, fixtures from BUILD_PLAN §5)", () => {
  it("steady 300k/month → 61,000 over the term, 3,400 credit left", () => {
    const inv = computeExpectedInvoices(SAMPLE_TERMS, twelve(300_000), termOnly);
    expect(inv.map((i) => i.totalCents / 100).slice(0, 5)).toEqual([12000, 2000, 2000, 5000, 5000]);
    expect(totalOf(inv)).toBe(6_100_000);
    const usedCredit = -inv.flatMap((i) => i.lines).filter((l) => l.kind === "credit").reduce((a, l) => a + l.amountCents, 0);
    expect(usedCredit).toBe(660_000);
  });
  it("burn-through 2M/month → 95,000 with April = 7,000", () => {
    const inv = computeExpectedInvoices(SAMPLE_TERMS, twelve(2_000_000), termOnly);
    expect(inv[3].totalCents).toBe(700_000);
    expect(totalOf(inv)).toBe(9_500_000);
  });
  it("same usage at the typo price $2.50 → 106,000 with April = 10,000", () => {
    const inv = computeExpectedInvoices(withPrice(2.5), twelve(2_000_000), termOnly);
    expect(inv[3].totalCents).toBe(1_000_000);
    expect(totalOf(inv)).toBe(10_600_000);
  });
  it("steady usage at the typo price still matches every invoice (credit absorbs it)", () => {
    const a = computeExpectedInvoices(SAMPLE_TERMS, twelve(300_000), termOnly).map((i) => i.totalCents);
    const b = computeExpectedInvoices(withPrice(2.5), twelve(300_000), termOnly).map((i) => i.totalCents);
    expect(b).toEqual(a);
  });
  it("final post-term invoice: covered by credit by default (clause 4.1), $600 if credit expired", () => {
    expect(computeExpectedInvoices(SAMPLE_TERMS, twelve(300_000)).at(-1)!.totalCents).toBe(0);
    expect(computeExpectedInvoices(SAMPLE_TERMS, twelve(300_000), { creditCoversFinalArrears: false }).at(-1)!.totalCents).toBe(60_000);
  });
  it("rounds partial unit blocks up", () => {
    const inv = computeExpectedInvoices({ ...SAMPLE_TERMS, prepaidCommit: null }, [1001, ...Array(11).fill(0)], termOnly);
    expect(inv[1].lines.find((l) => l.kind === "usage")!.amountCents).toBe(400);
  });
  it("dates invoices on the anchor day each month", () => {
    expect(addMonths("2027-01-01", 11)).toBe("2027-12-01");
    expect(addMonths("2027-11-01", 2)).toBe("2028-01-01");
  });
  it("rejects wrong usage length", () => expect(() => computeExpectedInvoices(SAMPLE_TERMS, [1, 2])).toThrow());
});
