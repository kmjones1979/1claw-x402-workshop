// Read-only JSON-RPC calls to Base. Balances for the UI, and the raw material
// for the report the seller agent sells.

import { USDC, getConfig } from "./config";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(getConfig().rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  const json = (await res.json()) as { result?: T; error?: { message: string } };
  if (json.error || json.result === undefined) {
    throw new Error(`Base RPC ${method} failed: ${json.error?.message ?? res.status}`);
  }
  return json.result;
}

/** USDC balance as a decimal string, e.g. "1.25". */
export async function usdcBalance(address: string): Promise<string> {
  // balanceOf(address)
  const data = "0x70a08231" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const raw = BigInt(await rpc<string>("eth_call", [{ to: USDC.address, data }, "latest"]));
  const unit = BigInt(1_000_000);
  const whole = raw / unit;
  const frac = (raw % unit).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac.padEnd(2, "0")}` : `${whole}.00`;
}

const gwei = (hex: string) => Number(BigInt(hex)) / 1e9;

/** What the seller agent sells: a live read on whether Base is cheap right now. */
export async function networkReport() {
  const [block, gasPrice] = await Promise.all([
    rpc<{ number: string; baseFeePerGas: string; gasUsed: string; gasLimit: string; transactions: string[]; timestamp: string }>(
      "eth_getBlockByNumber",
      ["latest", false],
    ),
    rpc<string>("eth_gasPrice", []),
  ]);

  const utilization = Number(BigInt(block.gasUsed)) / Number(BigInt(block.gasLimit));
  const gasPriceGwei = gwei(gasPrice);
  // A USDC transfer on Base costs roughly 45k gas of L2 execution.
  const transferCostEth = (gasPriceGwei * 45_000) / 1e9;
  const verdict = utilization < 0.35 ? "quiet" : utilization < 0.7 ? "normal" : "busy";

  return {
    network: "Base mainnet",
    block: Number(BigInt(block.number)),
    observedAt: new Date(Number(BigInt(block.timestamp)) * 1000).toISOString(),
    baseFeeGwei: Number(gwei(block.baseFeePerGas).toFixed(5)),
    gasPriceGwei: Number(gasPriceGwei.toFixed(5)),
    blockUtilization: Number(utilization.toFixed(3)),
    transactionsInBlock: block.transactions.length,
    usdcTransferCostEth: transferCostEth.toFixed(9),
    verdict,
    recommendation:
      verdict === "busy"
        ? "Blocks are filling up. Batch what you can and hold non-urgent transactions."
        : verdict === "normal"
          ? "Typical load. Send now; no reason to wait."
          : "Blocks are mostly empty. Cheapest time to transact.",
  };
}
