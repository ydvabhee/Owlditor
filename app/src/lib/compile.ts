/**
 * B7 · Deterministic contract → Stripe Billing compiler (owner: agent 002 · AC2, KB §3.1–3.3, §10).
 * No LLM calls. Builds Meter, Prices, Customer, SubscriptionSchedule, and CreditGrant in the customer's Stripe account.
 */
import type Stripe from "stripe";
import type { CompiledObject } from "@/lib/api-types";
import { plannedObjects, TYPO_PRICE } from "@/lib/compile-preview";
import type { CompileMeta, StoredConnection } from "@/lib/db";
import { addMonths, toCents } from "@/lib/expected";
import type { Terms } from "@/lib/terms";

export function toUnixSeconds(isoDate: string): number {
  return Math.floor(new Date(`${isoDate}T00:00:00Z`).getTime() / 1000);
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function stripeDashboardUrl(conn: Pick<StoredConnection, "accountId" | "mode">, path: string): string {
  const prefix = conn.mode === "sandbox" ? "/test" : "";
  return `https://dashboard.stripe.com/${conn.accountId}${prefix}${path}`;
}

export function syntheticCustomerEmail(terms: Terms): string {
  const slug = terms.customer.legalName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "customer";
  return `billing+${slug}@owlditor.example`;
}

/** Shared schedule params builder used by both Compile (B7) and Owl Check (B8). */
export function buildScheduleCreateParams(args: {
  customerId: string;
  terms: Terms;
  rampPriceIds: string[];
  meteredPriceId: string;
  prepayPriceId: string | null;
  startDate: number | "now";
}): Stripe.SubscriptionScheduleCreateParams {
  const { customerId, terms, rampPriceIds, meteredPriceId, prepayPriceId, startDate } = args;
  const isSendInvoice = terms.paymentTerms.collectionMethod === "send_invoice";

  return {
    customer: customerId,
    start_date: startDate,
    end_behavior: terms.term.endBehavior,
    billing_mode: { type: "flexible" },
    default_settings: {
      collection_method: terms.paymentTerms.collectionMethod,
      ...(isSendInvoice
        ? { invoice_settings: { days_until_due: terms.paymentTerms.daysUntilDue ?? 30 } }
        : {}),
    },
    metadata: {
      contract_id: terms.contractId,
      clause_ref: terms.term.clause,
    },
    phases: terms.ramp.map((step, i) => ({
      items: [
        { price: rampPriceIds[i], quantity: 1 },
        { price: meteredPriceId },
      ],
      duration: {
        interval: "month",
        interval_count: step.toMonth - step.fromMonth + 1,
      },
      proration_behavior: "none",
      metadata: {
        contract_id: terms.contractId,
        clause_ref: step.clause,
      },
      ...(i === 0 && prepayPriceId
        ? { add_invoice_items: [{ price: prepayPriceId, quantity: 1 }] }
        : {}),
    })),
  };
}

/** Shared credit grant params builder used by both Compile (B7) and Owl Check (B8). */
export function buildCreditGrantCreateParams(args: {
  customerId: string;
  terms: Terms;
  expiresAt?: number;
}): Stripe.Billing.CreditGrantCreateParams {
  const { customerId, terms } = args;
  const commit = terms.prepaidCommit!;
  const termEndIso = addMonths(terms.term.startDate, terms.term.months);
  // Expire 2 days after term end so the final post-term arrears invoice is still covered (clause 4.1, T6).
  const expiresAt = args.expiresAt ?? toUnixSeconds(addDaysIso(termEndIso, 2));

  return {
    customer: customerId,
    name: `Prepaid commitment (${terms.contractId})`,
    category: "paid",
    amount: {
      type: "monetary",
      monetary: {
        value: toCents(commit.amount),
        currency: terms.currency.value,
      },
    },
    applicability_config: {
      scope: { price_type: "metered" },
    },
    expires_at: expiresAt,
    metadata: {
      contract_id: terms.contractId,
      clause_ref: commit.clause,
    },
  };
}

export async function compileContractToStripe(args: {
  stripe: Stripe;
  connection: Pick<StoredConnection, "accountId" | "mode">;
  terms: Terms;
  injectTypo: boolean;
  existingMeta?: CompileMeta | null;
}): Promise<{ objects: CompiledObject[]; compileMeta: CompileMeta }> {
  const { stripe, connection, terms, injectTypo } = args;
  const suffix = globalThis.crypto.randomUUID().slice(0, 8);
  const meterEventName = `owlditor_${terms.overage.unit.replace(/[^a-z0-9_]/gi, "_").toLowerCase()}_${suffix}`;

  const meter = await stripe.billing.meters.create({
    display_name: `${terms.contractId} · ${terms.overage.unit.replace(/_/g, " ")}`,
    event_name: meterEventName,
    default_aggregation: { formula: "sum" },
    customer_mapping: { event_payload_key: "stripe_customer_id", type: "by_id" },
    value_settings: { event_payload_key: "value" },
  });

  const product = await stripe.products.create({
    name: `${terms.vendorName} Platform (${terms.contractId})`,
    description: `B2B SaaS platform subscription and metered ${terms.overage.unit.replace(/_/g, " ")} usage per Order Form ${terms.contractId}.`,
    metadata: { contract_id: terms.contractId },
  });

  const rampPrices = await Promise.all(
    terms.ramp.map((step) =>
      stripe.prices.create({
        product: product.id,
        currency: terms.currency.value,
        unit_amount: toCents(step.monthlyFee),
        recurring: { interval: "month" },
        metadata: { contract_id: terms.contractId, clause_ref: step.clause },
      }),
    ),
  );

  const overageMajor = injectTypo ? TYPO_PRICE : terms.overage.pricePerUnitSize;
  const meteredPrice = await stripe.prices.create({
    product: product.id,
    currency: terms.currency.value,
    unit_amount: toCents(overageMajor),
    recurring: { interval: "month", usage_type: "metered", meter: meter.id },
    transform_quantity: { divide_by: terms.overage.unitSize, round: "up" },
    metadata: {
      contract_id: terms.contractId,
      clause_ref: terms.overage.clause,
      typo_injected: String(injectTypo),
    },
  });

  const prepayPrice = terms.prepaidCommit
    ? await stripe.prices.create({
        product: product.id,
        currency: terms.currency.value,
        unit_amount: toCents(terms.prepaidCommit.amount),
        metadata: { contract_id: terms.contractId, clause_ref: terms.prepaidCommit.clause },
      })
    : null;

  const isAutoCharge = terms.paymentTerms.collectionMethod === "charge_automatically";
  const customer = await stripe.customers.create({
    name: terms.customer.legalName,
    email: syntheticCustomerEmail(terms),
    address: {
      line1: terms.customer.address,
      country: terms.customer.country,
    },
    ...(connection.mode === "sandbox" && isAutoCharge
      ? { payment_method: "pm_card_visa", invoice_settings: { default_payment_method: "pm_card_visa" } }
      : {}),
    metadata: { contract_id: terms.contractId, clause_ref: terms.customer.clause },
  });

  const desiredStart = toUnixSeconds(terms.term.startDate);
  const nowSec = Math.floor(Date.now() / 1000);
  const schedule = await stripe.subscriptionSchedules.create(
    buildScheduleCreateParams({
      customerId: customer.id,
      terms,
      rampPriceIds: rampPrices.map((p) => p.id),
      meteredPriceId: meteredPrice.id,
      prepayPriceId: prepayPrice?.id ?? null,
      startDate: desiredStart > nowSec + 60 ? desiredStart : "now",
    }),
  );

  const creditGrant = terms.prepaidCommit
    ? await stripe.billing.creditGrants.create(
        buildCreditGrantCreateParams({ customerId: customer.id, terms }),
      )
    : null;

  // Map IDs and dashboard links onto the exact plannedObjects() labels so the UI doesn't jump.
  const planned = plannedObjects(terms, injectTypo);
  let rampCursor = 0;
  const objects: CompiledObject[] = planned.map((item) => {
    if (item.kind === "meter") {
      return { ...item, stripeId: meter.id, dashboardUrl: stripeDashboardUrl(connection, `/billing/meters/${meter.id}`) };
    }
    if (item.kind === "price") {
      const p = rampPrices[rampCursor++];
      return { ...item, stripeId: p.id, dashboardUrl: stripeDashboardUrl(connection, `/prices/${p.id}`) };
    }
    if (item.kind === "metered_price") {
      return { ...item, stripeId: meteredPrice.id, dashboardUrl: stripeDashboardUrl(connection, `/prices/${meteredPrice.id}`) };
    }
    if (item.kind === "schedule") {
      const subOrSched = typeof schedule.subscription === "string" ? `/subscriptions/${schedule.subscription}` : `/subscription_schedules/${schedule.id}`;
      return { ...item, stripeId: schedule.id, dashboardUrl: stripeDashboardUrl(connection, subOrSched) };
    }
    if (item.kind === "invoice_item" && prepayPrice) {
      return { ...item, stripeId: prepayPrice.id, dashboardUrl: stripeDashboardUrl(connection, `/prices/${prepayPrice.id}`) };
    }
    if (item.kind === "credit_grant" && creditGrant) {
      return { ...item, stripeId: creditGrant.id, dashboardUrl: stripeDashboardUrl(connection, `/customers/${customer.id}`) };
    }
    return item;
  });

  const compileMeta: CompileMeta = {
    compiledAt: new Date().toISOString(),
    customerId: customer.id,
    meterId: meter.id,
    meterEventName: meter.event_name,
    meteredPriceId: meteredPrice.id,
    rampPriceIds: rampPrices.map((p) => p.id),
    prepayPriceId: prepayPrice?.id ?? null,
    typoInjected: injectTypo,
  };

  return { objects, compileMeta };
}
