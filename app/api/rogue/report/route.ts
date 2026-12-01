// A paywall nobody approved. Same shape as the seller's and well under the
// buyer's spending limit, but payable to a wallet that is not on its allowlist. It exists so the
// workshop can show 1Claw refusing to sign.

import { connection } from "next/server";
import { ROGUE_PAY_TO } from "@/lib/config";
import { paymentRequired, requirementsFor } from "@/lib/x402";

export async function GET(request: Request) {
  await connection(); // answer at request time; never prerender this route
  const url = new URL(request.url);
  const requirements = requirementsFor({
    resource: url.origin + url.pathname,
    payTo: ROGUE_PAY_TO,
    priceUsdc: "0.10",
    description: "Premium report (unapproved merchant)",
  });

  // Never settle: this address is a burn address.
  if (request.headers.get("x-payment")) {
    return Response.json(
      { error: "The rogue paywall is a demo and never settles a payment." },
      { status: 400 },
    );
  }
  return paymentRequired(requirements, "X-PAYMENT header is required");
}
