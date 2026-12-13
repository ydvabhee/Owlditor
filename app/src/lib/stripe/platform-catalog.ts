/**
 * B9 · Owlditor platform billing catalog helper (owner: agent 002 · BUILD_PLAN §7, AC5).
 * Ensures the "Owlditor Growth" product ($299/mo licensed + $15/audit metered) and meter exist idempotently.
 */
import type Stripe from "stripe";

export const AUDIT_METER_EVENT_NAME = "owlditor_contract_audits";
const MONTHLY_LOOKUP_KEY = "owlditor_growth_monthly_v1";
const AUDIT_LOOKUP_KEY = "owlditor_growth_audit_v1";

export type PlatformCatalog = {
  meterId: string;
  meterEventName: string;
  productId: string;
  monthlyPriceId: string;
  auditPriceId: string;
};

export async function ensurePlatformCatalog(stripe: Stripe): Promise<PlatformCatalog> {
  // 1. Ensure meter
  const meters = await stripe.billing.meters.list({ limit: 50, status: "active" });
  let meter = meters.data.find((m) => m.event_name === AUDIT_METER_EVENT_NAME);
  if (!meter) {
    meter = await stripe.billing.meters.create({
      display_name: "Owlditor Contract Audits",
      event_name: AUDIT_METER_EVENT_NAME,
      default_aggregation: { formula: "sum" },
      customer_mapping: { event_payload_key: "stripe_customer_id", type: "by_id" },
      value_settings: { event_payload_key: "value" },
    });
  }

  // 2. Look up existing prices by lookup_keys
  const existingPrices = await stripe.prices.list({
    lookup_keys: [MONTHLY_LOOKUP_KEY, AUDIT_LOOKUP_KEY],
    active: true,
    limit: 10,
  });
  const existingMonthly = existingPrices.data.find((p) => p.lookup_key === MONTHLY_LOOKUP_KEY);
  const existingAudit = existingPrices.data.find((p) => p.lookup_key === AUDIT_LOOKUP_KEY);
  if (existingMonthly && existingAudit) {
    const productId = typeof existingMonthly.product === "string" ? existingMonthly.product : existingMonthly.product.id;
    return {
      meterId: meter.id,
      meterEventName: meter.event_name,
      productId,
      monthlyPriceId: existingMonthly.id,
      auditPriceId: existingAudit.id,
    };
  }

  // 3. Create product with clear international export description (KB §1) + both prices
  const product = await stripe.products.create({
    name: "Owlditor Growth",
    description: "Owlditor SaaS billing audit platform subscription and per-contract audit usage.",
    metadata: { app: "owlditor", plan: "growth" },
  });

  const monthlyPrice =
    existingMonthly ??
    (await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: 29900,
      recurring: { interval: "month" },
      lookup_key: MONTHLY_LOOKUP_KEY,
      nickname: "Owlditor Growth ($299/month)",
    }));

  const auditPrice =
    existingAudit ??
    (await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: 1500,
      recurring: { interval: "month", usage_type: "metered", meter: meter.id },
      lookup_key: AUDIT_LOOKUP_KEY,
      nickname: "Owlditor Contract Audit ($15/contract)",
    }));

  return {
    meterId: meter.id,
    meterEventName: meter.event_name,
    productId: product.id,
    monthlyPriceId: monthlyPrice.id,
    auditPriceId: auditPrice.id,
  };
}
