// The seller's side of x402 (v1, "exact" scheme), written out by hand so every
// byte on the wire is visible in the workshop.

import { BASE, USDC, getConfig, usdcToAtomic } from "./config";

export type PaymentRequirements = {
  scheme: "exact";
  network: string;
  maxAmountRequired: string;
  resource: string;
  description: string;
  mimeType: string;
  payTo: string;
  maxTimeoutSeconds: number;
  asset: string;
  extra: { name: string; version: string };
};

export type Settlement = {
  success: boolean;
  transaction?: string;
  network?: string;
  payer?: string;
};

export function requirementsFor(input: {
  resource: string;
  payTo: string;
  priceUsdc: string;
  description: string;
}): PaymentRequirements {
  return {
    scheme: "exact",
    network: BASE.x402Network,
    maxAmountRequired: usdcToAtomic(input.priceUsdc),
    resource: input.resource,
    description: input.description,
    mimeType: "application/json",
    payTo: input.payTo,
    maxTimeoutSeconds: 120,
    asset: USDC.address,
    extra: USDC.eip712,
  };
}

/** The 402 challenge. Its body is what the buyer forwards, untouched, to 1Claw. */
export function paymentRequired(requirements: PaymentRequirements, error: string): Response {
  return Response.json(
    { x402Version: 1, error, accepts: [requirements] },
    { status: 402 },
  );
}

export function decodePaymentHeader(header: string): unknown {
  return JSON.parse(Buffer.from(header, "base64").toString("utf8"));
}

export function encodeSettlementHeader(settlement: Settlement): string {
  return Buffer.from(JSON.stringify(settlement)).toString("base64");
}

export function decodeSettlementHeader(header: string | null): Settlement | null {
  if (!header) return null;
  try {
    return JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Ask the facilitator whether the signed authorization is good (right amount,
 * right recipient, funded, unexpired, nonce unused) without moving money.
 */
export async function verifyPayment(paymentPayload: unknown, requirements: PaymentRequirements) {
  return facilitator<{ isValid: boolean; invalidReason?: string; invalidMessage?: string; payer?: string }>(
    "/verify",
    paymentPayload,
    requirements,
  );
}

/** Have the facilitator submit the USDC transfer on Base and pay the gas. */
export async function settlePayment(paymentPayload: unknown, requirements: PaymentRequirements) {
  return facilitator<Settlement & { errorReason?: string }>("/settle", paymentPayload, requirements);
}

async function facilitator<T>(path: string, paymentPayload: unknown, requirements: PaymentRequirements): Promise<T> {
  const res = await fetch(getConfig().facilitatorUrl + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ x402Version: 1, paymentPayload, paymentRequirements: requirements }),
    cache: "no-store",
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Facilitator ${path} returned ${res.status}: ${text.slice(0, 200)}`);
  }
}
