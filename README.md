# Agents that pay agents

A demo of one AI agent paying another with [x402](https://www.x402.org), using [1Claw](https://1claw.co) wallets on Base mainnet.

- The **seller agent** sells a report for $0.01 USDC.
- The **buyer agent** pays for it through 1Claw.
- Neither agent ever holds a private key.

## What you need

- Node.js 18 or newer
- A 1Claw account on a plan that allows **two agents** (the Free plan allows one)
- A 1Claw human API key (starts with `1ck_`)
- About $0.25 of USDC on Base

## Run it

**1. Install**

```bash
npm install
```

**2. Create the agents**

```bash
npm run bootstrap
```

Paste your `1ck_` key when asked. The script creates both agents, gives each a wallet, sets the buyer's spending limits, and writes `.env.local`.

1Claw requires you to prove it is you before an agent is allowed to spend, so the script asks for one more thing:

- **Authenticator app:** type the 6 digit code.
- **No 2FA:** type your account password.
- **Passkey:** press Enter. The script prints the settings to enter in the 1Claw dashboard, where saving asks for your passkey.

**3. Fund the buyer**

Send USDC **on Base** to the buyer address the script printed. Then check that it arrived:

```bash
npm run bootstrap -- --status
```

You do not need ETH. Gas is paid for you.

Prefer to fund from your phone? Start the app (step 4) and click **Fund** on an agent card. It shows a QR code of the wallet address and the balance updates live.

**4. Start the app**

```bash
npm run dev
```

Open http://localhost:3000.

## Try it

| Button | What happens |
| --- | --- |
| **Buy report** | The buyer pays the seller $0.01. You see every step, the report, and a link to the transaction. |
| **Over limit** | The seller's premium report costs $1.50. The buyer's limit is $1.00 per payment, so 1Claw refuses to sign. |
| **Rogue paywall** | A different paywall asks for $0.10 to a wallet that is not approved. 1Claw refuses to sign. |

## How it works

1. The buyer asks the seller for the report.
2. The seller answers `402 Payment Required` with a price and its wallet address.
3. The buyer sends that response to 1Claw. 1Claw checks the buyer's limits and signs the payment inside the vault.
4. The buyer asks again with the signed payment attached.
5. The seller verifies it, settles it on Base, and returns the report.

The buyer's limits, set by the bootstrap script:

| Limit | Value |
| --- | --- |
| Per payment | $1.00 |
| Per day | $1.00 |
| Allowed recipient | The seller's wallet only |

## Where to look in the code

| File | What it is |
| --- | --- |
| `app/api/seller/report/route.ts` | The seller's paid endpoint |
| `app/api/buyer/run/route.ts` | The buyer's logic |
| `lib/oneclaw.ts` | The calls to 1Claw |
| `lib/x402.ts` | The x402 payment format |
| `scripts/bootstrap.mjs` | The setup script |

## Good to know

- **This spends real money.** Keep the buyer's balance small. If you deploy the app publicly, anyone can press the button, up to the $1 daily limit.
- **Rehearse once with a real key.** The app was built from the 1Claw docs and tested against a local stand-in for the 1Claw API, not the live one.
- **The agents are scripted, not LLM-driven**, so the demo behaves the same every time.
- **Settlement uses a public facilitator**, `facilitator.payai.network`. Set `FACILITATOR_URL` in `.env.local` to use another.
- **Leftover USDC stays in the agent wallets.** Move it out from the 1Claw dashboard when you are done.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| The page says the agents do not exist | Run `npm run bootstrap`, then restart `npm run dev` |
| Bootstrap fails on the second agent | Your plan allows only one agent |
| "pay is not enabled for this agent" | The spending-policy step did not finish. Run `npm run bootstrap` again, or set it in the dashboard |
| "A human has to approve this one" | Run `npm run bootstrap` again |
| Payment rejected for lack of funds | Send USDC on Base to the buyer wallet |

Running a workshop with this? See [WORKSHOP.md](./WORKSHOP.md) for a 15 minute run-of-show.

## License

MIT. See [LICENSE](./LICENSE). The 1Claw name and logos in `public/brand` are 1Claw trademarks and are not covered by this license.
