# Agents that pay agents

A 1Claw workshop demo. Two agents, each with a 1Claw wallet on Base mainnet:

- **Seller agent** sells a live Base network report at `GET /api/seller/report`, behind an x402 paywall ($0.01 USDC).
- **Buyer agent** wants the report, gets a `402`, and asks 1Claw Pay to pay it. The vault checks the buyer's caps and recipient allowlist, signs the USDC authorization, and returns one `X-PAYMENT` header.

There is no private key in this repo, in `.env.local`, or in either agent. The run-of-show for the 15 minute session is in [WORKSHOP.md](./WORKSHOP.md).

## Setup

You need Node 18+, a 1Claw account on a plan with **two agents** (Free includes one), a human API key (`1ck_...`), and about $0.25 of USDC on Base.

```bash
npm install
npm run bootstrap        # prompts for the 1ck_ key, input hidden
```

The script registers both agents, provisions a wallet for each, turns on 1Claw Pay for the buyer, and writes `.env.local`. Letting an agent spend is a widening change, so 1Claw asks you to re-authenticate: the script prompts for your authenticator code (or your password if you have no 2FA). Passkey-only accounts finish that one step in the dashboard; the script prints the exact values.

Then fund the buyer and start the app:

```bash
# send USDC on Base to the buyer address the script printed
npm run bootstrap -- --status    # confirm it arrived
npm run dev                      # http://localhost:3000
```

Nobody needs ETH. The facilitator pays gas for the settlement.

| Command | What it does |
| --- | --- |
| `npm run bootstrap` | Create or reuse the agents, apply the buyer's policy, write `.env.local` |
| `npm run bootstrap -- --fresh` | Register two new agents instead of reusing |
| `npm run bootstrap -- --status` | Print both wallets' USDC balances |
| `ONECLAW_API_KEY=1ck_... npm run bootstrap` | Non-interactive key (`ONECLAW_STEP_UP` for the re-auth code) |

Price and caps come from `PRICE_USDC`, `PAY_MAX_USD` and `PAY_DAILY_LIMIT_USD` (defaults 0.01 / 0.05 / 1.00). Set them when running bootstrap to change them.

## How it works

```
Buyer agent                 Seller agent               1Claw vault            Base
    | GET /api/seller/report     |                          |                   |
    |--------------------------->|                          |                   |
    |   402 + price + payTo      |                          |                   |
    |<---------------------------|                          |                   |
    | POST /pay/prepare (raw 402 bytes)                     |                   |
    |------------------------------------------------------>| caps, allowlist   |
    | POST /pay/sign                                        |                   |
    |------------------------------------------------------>| signs EIP-3009    |
    |   X-PAYMENT header                                    |                   |
    |<------------------------------------------------------|                   |
    | GET + X-PAYMENT            |                          |                   |
    |--------------------------->| verify + settle (facilitator) -------------->|
    |   200 + report             |                          |   USDC moves      |
    |<---------------------------|                          |                   |
```

| File | Role |
| --- | --- |
| `app/api/seller/report/route.ts` | The seller: 402, verify, do the work, settle, respond |
| `app/api/buyer/run/route.ts` | The buyer: fetch, forward the 402 to 1Claw, retry with the header |
| `app/api/rogue/report/route.ts` | A paywall with an unapproved recipient, so you can show a refusal |
| `lib/oneclaw.ts` | The three 1Claw calls: agent token, `pay/prepare`, `pay/sign` |
| `lib/x402.ts` | x402 v1 wire format and the facilitator calls |
| `scripts/bootstrap.mjs` | One human key in, two funded-ready agents out |

## Things to know before you present

- **Not yet run against the real 1Claw API.** It was built from the docs and OpenAPI spec and tested end to end against a local stand-in, plus the real facilitator and Base RPC. Do one full rehearsal with a real key; any mismatch will show verbatim in the bootstrap output or the page's log.
- **The agents are scripted, not LLM-driven.** That keeps a live demo deterministic. The buyer's logic is one function in `app/api/buyer/run/route.ts`; swapping it for a model with a "fetch paid resource" tool changes nothing on the payment side.
- **Settlement uses a third-party facilitator** (`facilitator.payai.network`, no key needed). Point `FACILITATOR_URL` at another x402 v1 facilitator that supports `base` if you prefer.
- **It spends real money.** If you deploy this publicly, anyone can press the button. The damage is bounded by the buyer's daily cap, which is the point of the demo, but keep the wallet balance small.
- **1Claw API usage:** each run is three calls (prepare, sign, result) plus a token exchange. Mind your plan's monthly call quota when rehearsing.
- **Leftover funds** stay in the two agent wallets. Move them out from the 1Claw dashboard or with the Intents API when you are done.

## Troubleshooting

| You see | Cause |
| --- | --- |
| `pay is not enabled for this agent` | Step 4 of bootstrap did not complete. Re-run it, or set Pay in the dashboard. |
| `A human has to approve this one` | Buyer still has `pay_require_passkey: true`. Re-run bootstrap. |
| `1Claw refused` on the real seller | Daily cap reached, or the seller address changed after `--fresh`. Re-run bootstrap. |
| `Payment rejected: ...` mentioning funds or balance | Buyer wallet has no USDC on Base. |
| Bootstrap fails registering the second agent | Plan's agent limit. Free includes one agent. |

## License

MIT. See [LICENSE](./LICENSE). The 1Claw name and logos in `public/brand` are 1Claw trademarks and are not covered by this license.
