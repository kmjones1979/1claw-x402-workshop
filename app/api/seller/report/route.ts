// SELLER AGENT: a paid endpoint. No X-PAYMENT header, no report.
// The paywall itself is in lib/seller.ts.

import { connection } from "next/server";
import { getConfig } from "@/lib/config";
import { sellReport } from "@/lib/seller";

export async function GET(request: Request) {
  await connection(); // answer at request time; never prerender this route
  return sellReport(request, {
    priceUsdc: getConfig().priceUsdc,
    description: "Live Base network conditions report",
    tier: "standard",
  });
}
