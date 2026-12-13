/**
 * B8 · Owl Check runner on Stripe Test Clocks (owner: agent 002 · AC3, AC4, AC6, KB §3.4).
 * Non-blocking state machine: each `/api/owlcheck/step` call advances/polls clocks in parallel
 * and returns in <10s so serverless/local requests never time out.
 */
import type Stripe from "stripe";
import type {
  InvoiceBreakdown,
  InvoiceLine,
  Mismatch,
  RunState,
  ScenarioState,
} from "@/lib/api-types";
import { compareInvoices, explainMismatch } from "@/lib/compare";
import {
  buildCreditGrantCreateParams,
  buildScheduleCreateParams,
  syntheticCustomerEmail,
  toUnixSeconds,
} from "@/lib/compile";
import type { CompileMeta, RunnerInternalState, ScenarioCursor, StoredRun } from "@/lib/db";
import { addMonths, computeExpectedInvoices, totalOf } from "@/lib/expected";
import { monthLabel, SCENARIOS, type ScenarioTemplate } from "@/lib/scenarios";
import type { Terms } from "@/lib/terms";

export type StripeInvoiceLike = {
  id: string;
  created: number;
  total: number;
  subtotal: number;
  lines: {
    data: Array<{
      description: string | null;
      amount: number;
      quantity: number | null;
      pricing?: { price_details?: { price?: string | { id: string } | null } | null } | null;
    }>;
  };
};

function addHoursUnix(isoDate: string, hours: number): number {
  return toUnixSeconds(isoDate) + hours * 3600;
}

function formatUtcIsoDate(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

/**
 * Maps a real Stripe Invoice + optional credit-grant debit amount (negative cents)
 * into A3's `InvoiceBreakdown` shape so A6 `compareInvoices` compares expected vs actual.
 */
export function mapStripeInvoiceToBreakdown(args: {
  invoice: StripeInvoiceLike;
  terms: Terms;
  rampPriceIds: string[];
  meteredPriceId: string;
  prepayPriceId: string | null;
  creditAppliedCents?: number;
}): InvoiceBreakdown {
  const { invoice, terms, rampPriceIds, meteredPriceId, prepayPriceId } = args;
  const rampSet = new Set(rampPriceIds);
  const lines: InvoiceLine[] = [];

  for (const l of invoice.lines.data) {
    const rawPrice = l.pricing?.price_details?.price;
    const priceId = typeof rawPrice === "string" ? rawPrice : rawPrice?.id ?? null;

    if (prepayPriceId && priceId === prepayPriceId) {
      lines.push({
        kind: "prepay",
        description: l.description || "Prepaid usage commitment",
        amountCents: l.amount,
        clauseRef: terms.prepaidCommit?.clause ?? null,
      });
    } else if (priceId === meteredPriceId) {
      // Flexible billing can occasionally include a 0-amount line; skip zero usage lines to match expected.ts.
      if (l.amount === 0 && (l.quantity ?? 0) === 0) continue;
      lines.push({
        kind: "usage",
        description: l.description || "API usage",
        amountCents: l.amount,
        clauseRef: terms.overage.clause,
        quantity: l.quantity ?? undefined,
      });
    } else {
      const rampIdx = priceId ? rampPriceIds.indexOf(priceId) : -1;
      const clauseRef =
        rampIdx >= 0
          ? terms.ramp[rampIdx]?.clause ?? terms.ramp[0].clause
          : rampSet.size > 0
            ? terms.ramp[0].clause
            : null;
      lines.push({
        kind: "fee",
        description: l.description || "Platform fee",
        amountCents: l.amount,
        clauseRef,
      });
    }
  }

  // Billing Credit Grants reduce invoice.total below invoice.subtotal at finalization (KB §3.3).
  const derivedCredit =
    args.creditAppliedCents !== undefined
      ? -Math.abs(args.creditAppliedCents)
      : invoice.total < invoice.subtotal
        ? invoice.total - invoice.subtotal
        : 0;

  if (derivedCredit < 0) {
    lines.push({
      kind: "credit",
      description: "Prepaid credit applied",
      amountCents: derivedCredit,
      clauseRef: terms.prepaidCommit?.clause ?? null,
    });
  }

  return {
    invoiceDate: formatUtcIsoDate(invoice.created),
    lines,
    totalCents: invoice.total,
    stripeInvoiceId: invoice.id,
  };
}

function buildScenarioRunSummary(args: {
  terms: Terms;
  template: ScenarioTemplate;
  cursor: ScenarioCursor;
}): { scenario: ScenarioState; mismatch: Mismatch | null } {
  const { terms, template, cursor } = args;
  const usage = template.usage(terms);
  const expected = computeExpectedInvoices(terms, usage, {
    includeFinalArrearsInvoice: template.checksFinalInvoice,
  });
  const labels = expected.map((_, i) => monthLabel(terms.term.startDate, i));
  const actual = expected.map((_, i) => cursor.actualInvoices[i] ?? null);
  const cmp = compareInvoices(expected, actual, labels);

  let mismatch: Mismatch | null = null;
  if (cmp.firstMismatch !== null && actual[cmp.firstMismatch]) {
    const hidden = cmp.hiddenDiffMonths.filter((m) => m < cmp.firstMismatch!).length;
    mismatch = explainMismatch(
      terms,
      template.id,
      cmp.firstMismatch,
      expected[cmp.firstMismatch],
      actual[cmp.firstMismatch]!,
      hidden,
    );
  }

  const done = cursor.phase === "done" || actual.every((a) => a !== null);
  const missingInvoicesErr =
    done && !cursor.errorMessage && cmp.firstMismatch === null && !cmp.passed
      ? `Stripe generated ${cursor.actualInvoices.length} of ${expected.length} expected invoices.`
      : undefined;
  const errorMessage = cursor.errorMessage ?? missingInvoicesErr;

  const status = errorMessage
    ? ("error" as const)
    : cmp.firstMismatch !== null
      ? ("failed" as const)
      : done && cmp.passed
        ? ("passed" as const)
        : ("running" as const);

  const actualTotal = done
    ? actual.reduce((acc, inv) => acc + (inv?.totalCents ?? 0), 0)
    : null;

  return {
    scenario: {
      id: template.id,
      name: template.name,
      description: template.describe(usage, terms),
      status,
      months: cmp.months,
      expectedTotalCents: totalOf(expected),
      actualTotalCents: actualTotal,
      ...(errorMessage ? { errorMessage } : {}),
    },
    mismatch,
  };
}

export function rebuildRunState(args: {
  runId: string;
  contractId: string;
  terms: Terms;
  runnerState: RunnerInternalState;
}): RunState {
  const scenarios: ScenarioState[] = [];
  const mismatches: Mismatch[] = [];

  for (const template of SCENARIOS) {
    const cursor = args.runnerState.cursors.find((c) => c.scenarioId === template.id);
    if (!cursor) continue;
    const { scenario, mismatch } = buildScenarioRunSummary({
      terms: args.terms,
      template,
      cursor,
    });
    scenarios.push(scenario);
    if (mismatch) mismatches.push(mismatch);
  }

  const anyRunning = scenarios.some((s) => s.status === "running" || s.status === "pending");
  const anyError = scenarios.some((s) => s.status === "error");
  const anyFailed = scenarios.some((s) => s.status === "failed");

  const status = anyRunning ? "running" : anyError ? "error" : anyFailed ? "failed" : "passed";
  return {
    runId: args.runId,
    contractId: args.contractId,
    status,
    scenarios,
    mismatches,
  };
}

export async function startOwlCheckRun(args: {
  stripe: Stripe;
  workspaceId: string;
  contractId: string;
  terms: Terms;
  compileMeta: CompileMeta;
  previousClockIds?: string[];
}): Promise<StoredRun> {
  const { stripe, workspaceId, contractId, terms, compileMeta, previousClockIds } = args;
  // Clean up previous run's clocks (best-effort) instead of deleting finished clocks, so current run's invoices stay inspectable in Stripe Dashboard & S2 credit notes.
  if (previousClockIds?.length) {
    await Promise.all(previousClockIds.map((id) => stripe.testHelpers.testClocks.del(id).catch(() => {})));
  }

  const runId = `run_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const startFrozen = toUnixSeconds(terms.term.startDate);
  const email = syntheticCustomerEmail(terms);
  const isAutoCharge = terms.paymentTerms.collectionMethod === "charge_automatically";

  // Create one test clock + customer + schedule + credit grant per scenario (≤6 parallel calls for Workers safety).
  const cursors: ScenarioCursor[] = await Promise.all(
    SCENARIOS.map(async (scenario) => {
      const clock = await stripe.testHelpers.testClocks.create({
        frozen_time: startFrozen,
        name: `owlditor_${terms.contractId}_${scenario.id}_${runId.slice(-6)}`,
      });
      const customer = await stripe.customers.create({
        test_clock: clock.id,
        name: `${terms.customer.legalName} (${scenario.name})`,
        email,
        address: {
          line1: terms.customer.address,
          country: terms.customer.country,
        },
        ...(isAutoCharge
          ? { payment_method: "pm_card_visa", invoice_settings: { default_payment_method: "pm_card_visa" } }
          : {}),
        metadata: { contract_id: terms.contractId, scenario_id: scenario.id, run_id: runId },
      });

      const schedule = await stripe.subscriptionSchedules.create(
        buildScheduleCreateParams({
          customerId: customer.id,
          terms,
          rampPriceIds: compileMeta.rampPriceIds,
          meteredPriceId: compileMeta.meteredPriceId,
          prepayPriceId: compileMeta.prepayPriceId,
          startDate: "now",
        }),
      );

      const creditGrant = terms.prepaidCommit
        ? await stripe.billing.creditGrants.create(
            buildCreditGrantCreateParams({ customerId: customer.id, terms }),
          )
        : null;

      // Advance 2h past start so Invoice 1 finalizes cleanly.
      const targetTime = addHoursUnix(terms.term.startDate, 2);
      await stripe.testHelpers.testClocks.advance(clock.id, { frozen_time: targetTime });

      return {
        scenarioId: scenario.id,
        clockId: clock.id,
        customerId: customer.id,
        scheduleId: schedule.id,
        creditGrantId: creditGrant?.id ?? null,
        monthIndex: 0,
        phase: "wait_end",
        targetTime,
        actualInvoices: [],
      };
    }),
  );

  const runnerState: RunnerInternalState = {
    contractId,
    compiledAt: compileMeta.compiledAt,
    auditMeterReported: false,
    cursors,
  };
  const runState = rebuildRunState({ runId, contractId, terms, runnerState });
  const now = new Date().toISOString();

  return {
    runId,
    contractId,
    workspaceId,
    status: runState.status,
    runState,
    runnerState,
    createdAt: now,
    updatedAt: now,
  };
}

async function syncInvoicesForCursor(args: {
  stripe: Stripe;
  terms: Terms;
  compileMeta: CompileMeta;
  cursor: ScenarioCursor;
  expectedCount: number;
}): Promise<void> {
  const { stripe, terms, compileMeta, cursor, expectedCount } = args;
  // Filter by customer per KB §3.4 (test-clock objects are hidden from unfiltered list calls).
  const [invList, txnList] = await Promise.all([
    stripe.invoices.list({ customer: cursor.customerId, limit: 24, expand: ["data.lines"] }),
    terms.prepaidCommit
      ? stripe.billing.creditBalanceTransactions.list({ customer: cursor.customerId, limit: 50 })
      : Promise.resolve({ data: [] as Stripe.Billing.CreditBalanceTransaction[] }),
  ]);

  const creditByInvoice = new Map<string, number>();
  for (const txn of txnList.data) {
    const invId = txn.debit?.credits_applied?.invoice;
    const val = txn.debit?.amount?.monetary?.value;
    if (typeof invId === "string" && typeof val === "number") {
      creditByInvoice.set(invId, (creditByInvoice.get(invId) ?? 0) + val);
    }
  }

  const ordered = [...invList.data].sort((a, b) => a.created - b.created);
  cursor.actualInvoices = [];
  for (let i = 0; i < Math.min(ordered.length, expectedCount); i++) {
    const inv = ordered[i];
    cursor.actualInvoices.push(
      mapStripeInvoiceToBreakdown({
        invoice: inv,
        terms,
        rampPriceIds: compileMeta.rampPriceIds,
        meteredPriceId: compileMeta.meteredPriceId,
        prepayPriceId: compileMeta.prepayPriceId,
        creditAppliedCents: creditByInvoice.get(inv.id),
      }),
    );
  }
}

async function stepSingleScenario(args: {
  stripe: Stripe;
  terms: Terms;
  compileMeta: CompileMeta;
  template: ScenarioTemplate;
  cursor: ScenarioCursor;
}): Promise<boolean> {
  const { stripe, terms, compileMeta, template, cursor } = args;
  if (cursor.phase === "done" || cursor.errorMessage) return false;

  const usage = template.usage(terms);
  const totalInvoices = terms.term.months + (template.checksFinalInvoice ? 1 : 0);

  try {
    const clock = await stripe.testHelpers.testClocks.retrieve(cursor.clockId);
    if (clock.status === "advancing") {
      return false;
    }
    if (clock.status === "internal_failure") {
      cursor.errorMessage = "Stripe test clock reported internal_failure.";
      cursor.phase = "done";
      return true;
    }

    // Clock is ready at targetTime.
    await syncInvoicesForCursor({
      stripe,
      terms,
      compileMeta,
      cursor,
      expectedCount: totalInvoices,
    });

    // Determine next action: after invoice k (at month k start + 2h) is recorded,
    // if k < term.months, report month k's usage inside month k and advance to month k+1 start + 2h.
    // If k == term.months and checksFinalInvoice is true, advance to month term.months+1 start + 2h.
    const nextInvoiceIdx = cursor.monthIndex + 1;
    if (cursor.monthIndex < terms.term.months) {
      const units = usage[cursor.monthIndex] ?? 0;
      if (units > 0) {
        const eventTime = Math.min(
          clock.frozen_time,
          addHoursUnix(addMonths(terms.term.startDate, cursor.monthIndex), 2),
        );
        await stripe.billing.meterEvents.create({
          event_name: compileMeta.meterEventName,
          payload: {
            stripe_customer_id: cursor.customerId,
            value: String(units),
          },
          timestamp: eventTime,
          identifier: `owl_${cursor.customerId}_m${cursor.monthIndex}`,
        });
      }
    }

    if (nextInvoiceIdx < totalInvoices) {
      cursor.monthIndex = nextInvoiceIdx;
      cursor.targetTime = addHoursUnix(addMonths(terms.term.startDate, nextInvoiceIdx), 2);
      await stripe.testHelpers.testClocks.advance(cursor.clockId, {
        frozen_time: cursor.targetTime,
      });
      cursor.phase = "wait_end";
    } else {
      if (cursor.actualInvoices.length < totalInvoices) {
        cursor.errorMessage = `Stripe generated ${cursor.actualInvoices.length} of ${totalInvoices} expected invoices.`;
      }
      cursor.phase = "done";
    }
    return true;
  } catch (err) {
    cursor.errorMessage = err instanceof Error ? err.message : "Test clock step failed.";
    cursor.phase = "done";
    return true;
  }
}

export async function stepOwlCheckRun(args: {
  stripe: Stripe;
  run: StoredRun;
  terms: Terms;
  compileMeta: CompileMeta;
}): Promise<StoredRun> {
  const { stripe, run, terms, compileMeta } = args;
  if (run.status !== "running") return run;

  const progressed = await Promise.all(
    run.runnerState.cursors.map((cursor) => {
      const template = SCENARIOS.find((s) => s.id === cursor.scenarioId);
      if (!template) return Promise.resolve(false);
      return stepSingleScenario({ stripe, terms, compileMeta, template, cursor });
    }),
  );

  // Brief backoff if every active clock is still advancing in Stripe so client loop stays polite.
  if (progressed.every((p) => !p)) {
    await new Promise((r) => setTimeout(r, 1500));
  }

  const runState = rebuildRunState({
    runId: run.runId,
    contractId: run.contractId,
    terms,
    runnerState: run.runnerState,
  });

  return {
    ...run,
    status: runState.status,
    runState,
    updatedAt: new Date().toISOString(),
  };
}
