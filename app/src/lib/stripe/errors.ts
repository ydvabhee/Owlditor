/**
 * B4 · Structured ApiError helpers and Stripe error translation (owner: agent 002 · DESIGN §5 S0a/§6).
 */
import { NextResponse } from "next/server";
import Stripe from "stripe";
import type { ApiError } from "@/lib/api-types";

export class RouteError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fix?: string,
  ) {
    super(message);
  }
}

export function jsonError(status: number, code: string, message: string, fix?: string): NextResponse<ApiError> {
  return NextResponse.json({ error: { code, message, ...(fix ? { fix } : {}) } }, { status });
}

const PERMISSION_HINTS: Array<[RegExp, string]> = [
  [/account/i, "Account information: Read"],
  [/product/i, "Products: Write"],
  [/price/i, "Prices: Write"],
  [/meter_event|meter event/i, "Billing Meter Events: Write"],
  [/meter/i, "Billing Meters: Write"],
  [/credit_grant|credit grant/i, "Billing Credit Grants: Write"],
  [/subscription_schedule|schedule/i, "Subscription Schedules: Write"],
  [/subscription/i, "Subscriptions: Write"],
  [/test_clock|test clock/i, "Test Clocks: Write"],
  [/credit_note|credit note/i, "Credit Notes: Write"],
  [/invoice/i, "Invoices: Write"],
  [/customer/i, "Customers: Write"],
];

export function handleRouteError(err: unknown): NextResponse<ApiError> {
  if (err instanceof RouteError) {
    return jsonError(err.status, err.code, err.message, err.fix);
  }
  if (err instanceof Stripe.errors.StripeError) {
    if (err.statusCode === 401 || err.type === "StripeAuthenticationError") {
      return jsonError(
        400,
        "invalid_key",
        "Stripe rejected this API key.",
        "Check that you pasted the full rk_test_… key from your sandbox and try again.",
      );
    }
    if (err.statusCode === 403 || err.type === "StripePermissionError") {
      const hint = PERMISSION_HINTS.find(([re]) => re.test(err.message))?.[1];
      return jsonError(
        400,
        "missing_permission",
        hint ? `Stripe says this key lacks ${hint}.` : "Stripe says this restricted key is missing a required permission.",
        hint
          ? `Add ${hint} to the restricted key in Stripe and connect again.`
          : `${err.message} Update the restricted key permissions and connect again.`,
      );
    }
    if (err.statusCode === 429 || err.type === "StripeRateLimitError") {
      return jsonError(
        429,
        "stripe_rate_limit",
        "Stripe sandbox rate limit hit.",
        "Wait a few seconds and retry.",
      );
    }
    return jsonError(
      err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502,
      err.code || "stripe_error",
      err.message,
    );
  }
  const message = err instanceof Error ? err.message : "Unexpected server error.";
  return jsonError(500, "internal_error", message);
}
