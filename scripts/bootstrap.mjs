#!/usr/bin/env node
// Bootstrap the workshop from one 1Claw human API key (1ck_...).
//
//   npm run bootstrap              prompts for the key (input hidden)
//   ONECLAW_API_KEY=1ck_... npm run bootstrap
//   npm run bootstrap -- --fresh   register two new agents instead of reusing
//   npm run bootstrap -- --status  just print wallet balances
//
// What it does:
//   1. Exchanges the human key for a session token.
//   2. Registers a buyer agent and a seller agent.
//   3. Provisions an Ethereum signing key for each (one key covers Base).
//   4. Turns on 1Claw Pay for the buyer: small caps, and the seller's wallet as
//      the only recipient it may pay unattended.
//   5. Writes .env.local for the Next.js app.
//
// No dependencies. Node 18+.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_FILE = path.join(ROOT, ".env.local");
const API = (process.env.ONECLAW_API_URL || "https://api.1claw.co").replace(/\/$/, "");
const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

// The buyer's leash. Change these and re-run to apply.
const PRICE_USDC = process.env.PRICE_USDC || "0.01";
const PAY_MAX_USD = process.env.PAY_MAX_USD || "1.00";
const PAY_DAILY_LIMIT_USD = process.env.PAY_DAILY_LIMIT_USD || "1.00";

const args = new Set(process.argv.slice(2).filter((a) => a.startsWith("--")));
const keyArg = process.argv.slice(2).find((a) => !a.startsWith("--"));

const c = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};
const ok = (msg) => console.log(`  ${c.green("✔")} ${msg}`);
const warn = (msg) => console.log(`  ${c.yellow("!")} ${msg}`);
const step = (msg) => console.log(`\n${c.bold(msg)}`);

class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function api(method, route, { token, body, headers } = {}) {
  const res = await fetch(API + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const reason =
      (json && typeof json === "object" && (json.detail || json.message || json.error || json.title)) ||
      (typeof json === "string" && json.slice(0, 300)) ||
      res.statusText;
    throw new ApiError(res.status, `${method} ${route} -> ${res.status}: ${reason}`, json);
  }
  return json;
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      console.error(c.red(`\nNeed input for "${question.trim()}" but this is not an interactive terminal.`));
      process.exit(1);
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          return resolve(value.trim());
        }
        if (ch === "\u0003") process.exit(130); // Ctrl-C
        if (ch === "\u007f" || ch === "\b") {
          if (value.length) {
            value = value.slice(0, -1);
            if (!hidden) stdout.write("\b \b");
          }
          continue;
        }
        value += ch;
        if (!hidden) stdout.write(ch);
      }
    };
    stdin.on("data", onData);
  });
}

function readEnv() {
  if (!existsSync(ENV_FILE)) return {};
  const out = {};
  for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) out[match[1]] = match[2];
  }
  return out;
}

function writeEnv(values) {
  const lines = [
    "# Written by scripts/bootstrap.mjs. Agent API keys are secrets: do not commit.",
    ...Object.entries(values).map(([k, v]) => `${k}=${v}`),
    "",
  ];
  writeFileSync(ENV_FILE, lines.join("\n"), { mode: 0o600 });
}

async function usdcBalance(address) {
  const data = "0x70a08231" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: USDC, data }, "latest"] }),
  });
  const { result } = await res.json();
  return Number(BigInt(result)) / 1e6;
}

async function printBalances(env) {
  step("Wallets on Base mainnet");
  for (const role of ["BUYER", "SELLER"]) {
    const address = env[`${role}_ADDRESS`];
    if (!address) continue;
    const balance = await usdcBalance(address).catch(() => null);
    const shown = balance === null ? "balance unavailable" : `${balance.toFixed(2)} USDC`;
    console.log(`  ${role.toLowerCase().padEnd(7)} ${address}  ${c.bold(shown)}`);
  }
  return usdcBalance(env.BUYER_ADDRESS).catch(() => 0);
}

async function ensureAgent(token, env, role, description) {
  const idKey = `${role}_AGENT_ID`;
  const keyKey = `${role}_AGENT_API_KEY`;

  if (env[idKey] && env[keyKey] && !args.has("--fresh")) {
    try {
      const existing = await api("GET", `/v1/agents/${env[idKey]}`, { token });
      ok(`${role.toLowerCase()} agent reused: ${existing.name ?? env[idKey]} ${c.dim(env[idKey])}`);
      return;
    } catch (error) {
      if (error.status !== 404) throw error;
      warn(`${role.toLowerCase()} agent in .env.local no longer exists; registering a new one.`);
    }
  }

  const suffix = Math.random().toString(36).slice(2, 6);
  const created = await api("POST", "/v1/agents", {
    token,
    body: { name: `x402-workshop-${role.toLowerCase()}-${suffix}`, description, intents_api_enabled: true },
  });
  env[idKey] = created.agent.id;
  env[keyKey] = created.api_key;
  delete env[`${role}_ADDRESS`];
  // The ocv_ key is shown once. Save it before anything else can fail.
  writeEnv(env);
  ok(`${role.toLowerCase()} agent registered: ${created.agent.name} ${c.dim(created.agent.id)}`);
}

async function ensureWallet(token, env, role) {
  const agentId = env[`${role}_AGENT_ID`];
  const find = async () => {
    const listed = await api("GET", `/v1/agents/${agentId}/signing-keys`, { token });
    const keys = Array.isArray(listed) ? listed : (listed?.signing_keys ?? listed?.keys ?? listed?.data ?? []);
    return keys.find((k) => k.chain === "ethereum" && k.is_active !== false);
  };

  let key = await find();
  if (!key) {
    try {
      key = await api("POST", `/v1/agents/${agentId}/signing-keys`, { token, body: { chain: "ethereum" } });
    } catch (error) {
      if (error.status !== 409) throw error;
      key = await find();
    }
  }
  if (!key?.address) throw new Error(`Could not read the ${role.toLowerCase()} agent's wallet address.`);
  env[`${role}_ADDRESS`] = key.address;
  writeEnv(env);
  ok(`${role.toLowerCase()} wallet: ${key.address}`);
}

async function enablePay(token, env) {
  const route = `/v1/agents/${env.BUYER_AGENT_ID}/pay/settings`;
  const body = {
    pay_enabled: true,
    pay_max_usd: PAY_MAX_USD,
    pay_daily_limit_usd: PAY_DAILY_LIMIT_USD,
    // Unattended: no passkey per payment. Safe only because of the next line.
    pay_require_passkey: false,
    pay_payto_allowlist: [env.SELLER_ADDRESS],
  };
  env.PAY_MAX_USD = PAY_MAX_USD;
  env.PAY_DAILY_LIMIT_USD = PAY_DAILY_LIMIT_USD;
  const done = (max = PAY_MAX_USD, daily = PAY_DAILY_LIMIT_USD, where = "") => {
    env.PAY_MAX_USD = max;
    env.PAY_DAILY_LIMIT_USD = daily;
    ok(`1Claw Pay on${where}: max $${max}/payment, $${daily}/day, may pay ${env.SELLER_ADDRESS} only`);
  };

  // Already set up (for example in the dashboard)? Then there is nothing to change.
  const current = await api("GET", `/v1/agents/${env.BUYER_AGENT_ID}`, { token }).catch(() => ({}));
  const allowlist = (current.pay_payto_allowlist ?? []).map((a) => String(a).toLowerCase());
  if (
    current.pay_enabled === true &&
    current.pay_require_passkey === false &&
    allowlist.includes(env.SELLER_ADDRESS.toLowerCase())
  ) {
    return done(
      current.pay_max_usd ?? "no cap",
      current.pay_daily_limit_usd ?? "no cap",
      " (already set on 1Claw, left as is)",
    );
  }

  try {
    await api("PATCH", route, { token, body });
    return done();
  } catch (error) {
    if (error.status !== 403) throw error;
  }

  // Widening what an agent may spend needs a human to re-authenticate.
  console.log(c.dim("  Letting an agent spend is a widening change, so 1Claw wants you to prove it is you."));

  // A passkey can only be used in a browser on 1claw.co, never from a terminal.
  // If the account has one, skip the prompt and go straight to the dashboard steps.
  const usesPasskey =
    !process.env.ONECLAW_STEP_UP &&
    (await api("POST", "/v1/auth/reauth/begin", {
      token,
      body: { method: "passkey", purpose: "security.agent_pay_guardrails.widen" },
    }).then(
      () => true,
      () => false,
    ));

  let secret = "";
  if (usesPasskey) {
    console.log(c.dim("  Your account uses a passkey, which only works in the browser."));
  } else {
    console.log(c.dim("  Sign in with a passkey? Just press Enter."));
    secret =
      process.env.ONECLAW_STEP_UP ||
      (await ask("  Authenticator code (6 digits), or account password if you have no 2FA: ", { hidden: true }));
  }
  const method = /^\d{6}$/.test(secret) ? "totp" : "password";

  try {
    if (!secret) throw new Error("this step needs your passkey");
    const reauth = await api("POST", "/v1/auth/reauth/complete", {
      token,
      body: { purpose: "security.agent_pay_guardrails.widen", method, password: secret },
    });
    await api("PATCH", route, { token, body, headers: { "X-Auth-Confirm": reauth.reauth_token } });
    return done();
  } catch (error) {
    warn(`1Claw Pay is not on yet: ${error.message}`);
    console.log(
      [
        "",
        "  Finish it in the dashboard. Saving will ask for your passkey:",
        `    1claw.co/agents/${env.BUYER_AGENT_ID} -> 1Claw Pay (x402), and set:`,
        `      Allow this agent to pay x402 challenges   on`,
        `      Per payment (USD)                         ${PAY_MAX_USD}`,
        `      Daily total (USD)                         ${PAY_DAILY_LIMIT_USD}`,
        `      Allowed recipients (payTo)                ${env.SELLER_ADDRESS}`,
        `      Require a passkey for each payment        off`,
        "",
        "  Everything else is done. Run this script again afterwards if you want it to confirm.",
        "",
      ].join("\n"),
    );
  }
}

async function main() {
  console.log(c.bold("\n1Claw x402 workshop bootstrap") + c.dim(`  ${API}`));
  const env = readEnv();

  if (args.has("--status")) {
    if (!env.BUYER_ADDRESS) throw new Error("No .env.local yet. Run `npm run bootstrap` first.");
    await printBalances(env);
    return;
  }

  const humanKey = keyArg || process.env.ONECLAW_API_KEY || (await ask("\n1Claw human API key (1ck_...): ", { hidden: true }));
  if (!humanKey) throw new Error("A 1Claw human API key (1ck_...) is required. Create one in the 1Claw dashboard.");

  step("1. Sign in");
  const { access_token: token } = await api("POST", "/v1/auth/api-key-token", { body: { api_key: humanKey } });
  ok("Human API key accepted");

  step("2. Register the agents");
  try {
    await ensureAgent(token, env, "SELLER", "x402 workshop: sells a Base network report behind a paywall.");
    await ensureAgent(token, env, "BUYER", "x402 workshop: buys the report, paying through 1Claw Pay.");
  } catch (error) {
    if (error.status === 402 || error.status === 403) {
      warn("This needs two agents. The Free plan includes one; Pro and above include more.");
    }
    throw error;
  }

  step("3. Give each agent a wallet");
  await ensureWallet(token, env, "SELLER");
  await ensureWallet(token, env, "BUYER");

  step("4. Set the buyer's spending policy");
  await enablePay(token, env);

  // enablePay records the caps actually in force; fall back to the intended ones.
  Object.assign(env, {
    PRICE_USDC,
    PAY_MAX_USD: env.PAY_MAX_USD || PAY_MAX_USD,
    PAY_DAILY_LIMIT_USD: env.PAY_DAILY_LIMIT_USD || PAY_DAILY_LIMIT_USD,
  });
  writeEnv(env);
  ok(`Wrote ${path.relative(process.cwd(), ENV_FILE) || ".env.local"}`);

  const buyerBalance = await printBalances(env);

  step("Next");
  if (buyerBalance < Number(PRICE_USDC)) {
    console.log(`  1. Send USDC on ${c.bold("Base")} to the buyer wallet. $0.25 covers 25 runs.`);
    console.log(`       ${c.bold(env.BUYER_ADDRESS)}`);
    console.log(c.dim("     No ETH needed anywhere: the facilitator pays gas for the settlement."));
    console.log(`  2. ${c.bold("npm run bootstrap -- --status")} to confirm it arrived`);
    console.log(`  3. ${c.bold("npm run dev")} and open http://localhost:3000\n`);
  } else {
    console.log(`  Buyer is funded. ${c.bold("npm run dev")} and open http://localhost:3000\n`);
  }
}

main().catch((error) => {
  console.error(`\n  ${c.red("✖")} ${error.message}\n`);
  process.exit(1);
});
