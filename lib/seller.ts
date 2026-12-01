// The seller agent's paywall, shared by its two priced endpoints.

import { getConfig } from "./config";
import { networkReport } from "./base";
import {
  decodePaymentHeader,
  encodeSettlementHeader,
  paymentRequired,
  requirementsFor,
  settlePayment,
  verifyPayment,
} from "./x402";

export async function sellReport(request: Request, offer: { priceUsdc: string; description: string; tier: string }) {
  const config = getConfig();
  const url = new URL(request.url);

  // What this costs and where to send it: the seller's own 1Claw wallet.
  const requirements = requirementsFor({
    resource: url.origin + url.pathname,
    payTo: config.seller.address,
    priceUsdc: offer.priceUsdc,
    description: offer.description,
  });

  // 1. No payment yet: answer 402 with the price.
  const header = request.headers.get("x-payment");
  if (!header) return paymentRequired(requirements, "X-PAYMENT header is required");

  let payment: unknown;
  try {
    payment = decodePaymentHeader(header);
  } catch {
    return paymentRequired(requirements, "X-PAYMENT header is not valid base64 JSON");
  }

  // 2. Check the signed authorization before doing any work.
  const verified = await verifyPayment(payment, requirements);
  if (!verified.isValid) {
    return paymentRequired(
      requirements,
      `Payment rejected: ${verified.invalidMessage ?? verified.invalidReason ?? "invalid"}`,
    );
  }

  // 3. Do the work, then collect. USDC moves buyer wallet -> seller wallet on Base.
  const report = await networkReport();
  const settled = await settlePayment(payment, requirements);
  if (!settled.success) {
    return paymentRequired(requirements, `Settlement failed: ${settled.errorReason ?? "unknown"}`);
  }

  return Response.json(
    { soldBy: "seller-agent", tier: offer.tier, report },
    {
      headers: {
        "X-PAYMENT-RESPONSE": encodeSettlementHeader({
          success: true,
          transaction: settled.transaction,
          network: settled.network,
          payer: settled.payer,
        }),
      },
    },
  );
}
