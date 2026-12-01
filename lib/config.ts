// Everything the demo needs, read from .env.local (written by `npm run bootstrap`).

export const BASE = {
  name: "Base",
  chainId: 8453,
  x402Network: "base",
  explorer: "https://basescan.org",
} as const;

// Native USDC on Base mainnet. EIP-712 domain: name "USD Coin", version "2".
export const USDC = {
  address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  decimals: 6,
  eip712: { name: "USD Coin", version: "2" },
} as const;

// A recipient nobody put on the buyer's allowlist. The rogue paywall asks to be
// paid here so 1Claw has something to refuse.
export const ROGUE_PAY_TO = "0x000000000000000000000000000000000000dEaD";

export type AgentConfig = { id: string; apiKey: string; address: string };

export type DemoConfig = {
  apiUrl: string;
  rpcUrl: string;
  facilitatorUrl: string;
  priceUsdc: string;
  premiumPriceUsdc: string;
  payMaxUsd: string;
  payDailyLimitUsd: string;
  buyer: AgentConfig;
  seller: AgentConfig;
};

const env = (name: string) => process.env[name]?.trim() ?? "";

export function missingEnv(): string[] {
  return [
    "BUYER_AGENT_ID",
    "BUYER_AGENT_API_KEY",
    "BUYER_ADDRESS",
    "SELLER_AGENT_ID",
    "SELLER_AGENT_API_KEY",
    "SELLER_ADDRESS",
  ].filter((name) => !env(name));
}

export function getConfig(): DemoConfig {
  const missing = missingEnv();
  if (missing.length) {
    throw new Error(
      `Missing ${missing.join(", ")}. Run \`npm run bootstrap\` first.`,
    );
  }
  return {
    apiUrl: (env("ONECLAW_API_URL") || "https://api.1claw.co").replace(/\/$/, ""),
    rpcUrl: env("BASE_RPC_URL") || "https://mainnet.base.org",
    facilitatorUrl: (
      env("FACILITATOR_URL") || "https://facilitator.payai.network"
    ).replace(/\/$/, ""),
    priceUsdc: env("PRICE_USDC") || "0.01",
    premiumPriceUsdc: env("PREMIUM_PRICE_USDC") || "1.50",
    payMaxUsd: env("PAY_MAX_USD") || "1.00",
    payDailyLimitUsd: env("PAY_DAILY_LIMIT_USD") || "1.00",
    buyer: {
      id: env("BUYER_AGENT_ID"),
      apiKey: env("BUYER_AGENT_API_KEY"),
      address: env("BUYER_ADDRESS"),
    },
    seller: {
      id: env("SELLER_AGENT_ID"),
      apiKey: env("SELLER_AGENT_API_KEY"),
      address: env("SELLER_ADDRESS"),
    },
  };
}

/** "0.01" -> "10000" (USDC has 6 decimals). String math, no floats. */
export function usdcToAtomic(amount: string): string {
  const [whole, frac = ""] = amount.split(".");
  const padded = (frac + "000000").slice(0, USDC.decimals);
  return BigInt(whole + padded).toString();
}
