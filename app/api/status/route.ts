// What the page shows about the two agents. `?check=1` also proves each agent
// can authenticate to 1Claw; without it this only reads balances from Base.

import { connection } from "next/server";
import { BASE, getConfig, missingEnv } from "@/lib/config";
import { usdcBalance } from "@/lib/base";
import { agentToken, payPolicy } from "@/lib/oneclaw";

export async function GET(request: Request) {
  await connection(); // answer at request time; never prerender this route
  const missing = missingEnv();
  if (missing.length) return Response.json({ configured: false, missing });

  const config = getConfig();
  const check = new URL(request.url).searchParams.has("check");

  const describe = async (agent: typeof config.buyer) => ({
    id: agent.id,
    address: agent.address,
    usdc: await usdcBalance(agent.address).catch(() => null),
    connected: check
      ? await agentToken(agent).then(
          () => true,
          () => false,
        )
      : undefined,
  });

  const [buyer, seller] = await Promise.all([describe(config.buyer), describe(config.seller)]);
  return Response.json({
    configured: true,
    network: BASE.name,
    explorer: BASE.explorer,
    priceUsdc: config.priceUsdc,
    premiumPriceUsdc: config.premiumPriceUsdc,
    payMaxUsd: config.payMaxUsd,
    payDailyLimitUsd: config.payDailyLimitUsd,
    facilitator: new URL(config.facilitatorUrl).host,
    // The limits 1Claw is actually enforcing, not the ones this app hopes for.
    policy: check ? await payPolicy(config.buyer).catch(() => null) : undefined,
    buyer,
    seller,
  });
}
