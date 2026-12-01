// SELLER AGENT, premium tier: same seller, same wallet, a price above the
// buyer's per-payment limit. The recipient is approved; only the amount is not.
// It exists so the workshop can show a spending limit doing its job.

import { connection } from "next/server";
import { getConfig } from "@/lib/config";
import { sellReport } from "@/lib/seller";

export async function GET(request: Request) {
  await connection(); // answer at request time; never prerender this route
  return sellReport(request, {
    priceUsdc: getConfig().premiumPriceUsdc,
    description: "Premium Base network report",
    tier: "premium",
  });
}
