/** Ground truth for the sample contract (mirrors samples/expected-terms.json). Used by tests and the mock API. */
import type { Terms } from "@/lib/terms";

export const SAMPLE_TERMS: Terms = {
  contractId: "CL-2027-0142",
  vendorName: "Cloudloom, Inc.",
  customer: {
    legalName: "Northbeam Logistics Ltd",
    country: "GB",
    address: "14 Wharf Road, London N1 7GR, United Kingdom",
    clause: "1.2",
    quote: 'Northbeam Logistics Ltd, 14 Wharf Road, London N1 7GR, United Kingdom ("Customer").',
    confidence: 0.98,
  },
  currency: { value: "usd", clause: "5.1", quote: "All amounts are in US dollars.", confidence: 0.99 },
  term: {
    startDate: "2027-01-01",
    months: 12,
    endBehavior: "cancel",
    clause: "2.1",
    quote: 'This Order Form starts on 1 January 2027 (the "Effective Date") and runs for twelve (12) months.',
    confidence: 0.97,
  },
  ramp: [
    { fromMonth: 1, toMonth: 3, monthlyFee: 2000, clause: "3.1", quote: "For months 1 to 3 of the Term, Customer pays a platform fee of USD 2,000 per month.", confidence: 0.98 },
    { fromMonth: 4, toMonth: 12, monthlyFee: 5000, clause: "3.2", quote: "For months 4 to 12 of the Term, Customer pays a platform fee of USD 5,000 per month.", confidence: 0.98 },
  ],
  feeTiming: { value: "advance", anchorDay: 1, clause: "3.3", quote: "Platform fees are invoiced monthly in advance on the 1st day of each month.", confidence: 0.95 },
  prepaidCommit: {
    amount: 10000,
    invoicedOn: "2027-01-01",
    appliesTo: "usage",
    expires: "end_of_term",
    clause: "4.1",
    quote: "Customer prepays a usage commitment of USD 10,000, invoiced on the Effective Date. This amount is credited against API usage charges during the Term. Unused credit expires at the end of the Term and is not refundable.",
    confidence: 0.9,
  },
  overage: { unit: "api_call", unitSize: 1000, pricePerUnitSize: 2, timing: "arrears", clause: "4.2", quote: "API usage above the prepaid commitment is charged at USD 2.00 per 1,000 API calls.", confidence: 0.97 },
  paymentTerms: { collectionMethod: "send_invoice", daysUntilDue: 30, clause: "5.2", quote: "Invoices are payable within thirty (30) days of the invoice date (Net 30).", confidence: 0.96 },
};
