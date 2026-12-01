# Workshop run-of-show: agents that pay agents

15 minutes: 10 of demo, 5 of questions.

**The one thing the room should leave with:** an agent can spend money without holding a key, and the limits on that spending live in the vault, not in the agent's prompt.

## Before the session

Do these ahead of time. None of them is interesting to watch.

- [ ] `npm install`
- [ ] One full rehearsal: `npm run bootstrap`, fund the buyer, run both buttons
- [ ] Buyer wallet holds at least $0.25 USDC on Base (`npm run bootstrap -- --status`)
- [ ] Human API key (`1ck_...`) on the clipboard, authenticator app open
- [ ] Two terminal tabs at 18pt+, browser at 125% zoom
- [ ] Tabs open: the app, BaseScan on the seller address, the 1Claw dashboard on the buyer agent
- [ ] Decide: bootstrap live with `--fresh` (new agents, needs a second funding transfer on stage) or re-run on the rehearsed agents (recommended: same steps on screen, wallet already funded)

## Minute by minute

| Time | What you do | What you say |
| --- | --- | --- |
| 0:00 | Title slide or the app's hero | "Agents are starting to buy things from other agents. The question is who holds the key. Today: nobody in this repo does." |
| 1:00 | Terminal: `npm run bootstrap`, paste the key | "One human API key. That is the only credential I type today." |
| 1:30 | Let steps 1 to 3 scroll | "Two agents registered. Each gets a wallet. The keys are generated inside 1Claw and never come back. All I get is an address." |
| 2:15 | The re-auth prompt: type the authenticator code (passkey accounts: do this step in the dashboard before the session and re-run bootstrap on stage) | "This is the part I like. Letting an agent spend is a widening change, so an API key alone is not enough. A human has to show up." |
| 2:45 | Point at the step 4 line | "A dollar per payment, a dollar a day, and exactly one wallet it may pay: the seller's." |
| 3:15 | `sed 's/ocv_.*/ocv_…/' .env.local` (prints it with the agent keys masked) | "Agent IDs, agent API keys, two addresses. No private key. Grep for one if you like." |
| 3:45 | `npm run dev`, open the app | "Buyer on the left, seller on the right. Real balances, Base mainnet." |
| 4:30 | Editor: `app/api/seller/report/route.ts` | "The seller is about forty lines. No payment header: answer 402 with a price. Header present: verify, do the work, settle." |
| 5:30 | Editor: `lib/oneclaw.ts`, `payPrepare` and `paySign` | "The buyer's whole wallet is two HTTP calls. It forwards the paywall's bytes to the vault untouched. The vault decides." |
| 6:15 | Click **Buy report** | Narrate the log as it fills: 402, prepare, policy passed, signed, retry, settled, 200. |
| 6:50 | Click the transaction hash, show BaseScan; back to the app, balances moved | "One cent, buyer to seller, on mainnet. The agent never saw a key and never paid gas." |
| 7:30 | Click **Over limit** | "Same seller, approved wallet, but the premium report is $1.50 and the limit is a dollar. Refused. No signature exists." |
| 8:00 | Click **Rogue paywall** | "Now the amount is fine, ten cents, but the wallet is one nobody approved. Refused again, for a different reason." |
| 8:30 | Open the refusal's Payload | "A prompt injection can make an agent *want* to pay. It cannot make the vault sign." |
| 9:00 | Dashboard: the buyer agent's Pay settings and audit trail | "Every one of those calls is here. Caps are here. Turning it off is one switch." |
| 9:40 | Section 03 on the page | Recap in four words: 402, prepare, sign, settle. |
| 10:00 | Questions | |

If you run long, drop the editor stop at 5:30. If you run short, open the `402 Payment Required` payload in the log and read the fields aloud.

## Optional opening beat: Pay starts off

If you leave 1Claw Pay switched off on the buyer before the session, the first click on **Buy report** is refused with "pay is not enabled for this agent", and the result panel lists the exact settings to enter. Open the dashboard, enter them, save with your passkey on camera, and click **Buy report** again. It makes the point that an agent cannot grant itself spending power. It adds about a minute, so drop one of the editor stops to make room.

## If something breaks on stage

| Problem | Recovery |
| --- | --- |
| Bootstrap errors | Skip it. Say "I ran this earlier" and show `.env.local` from the rehearsal. |
| Buy fails for lack of funds | Send $0.25 USDC on Base to the buyer address. It lands in seconds; narrate it. |
| Buy fails at the facilitator | Show the two refusals instead. They only need 1Claw. Then show a transaction from rehearsal on BaseScan. |
| Venue network is dead | Phone hotspot. Keep a screen recording of a rehearsal run as the last resort. |

## Questions you will probably get

**Where is the private key?** Generated inside 1Claw and stored envelope-encrypted under a KMS-held key (HSM-backed on paid tiers). The agent authenticates with an API key and receives signatures, never key material.

**What if the agent's API key leaks?** The thief gets the same leash the agent had: a dollar per payment, a dollar a day, one recipient. Rotate the key or set `pay_enabled: false`.

**Can the agent raise its own limits?** No. Pay settings are human-only, and widening them needs a fresh re-authentication, which you watched happen.

**Why did the buyer not need ETH?** x402's `exact` scheme uses an EIP-3009 signed authorization. The buyer signs; the facilitator submits the transaction and pays gas.

**Who is the facilitator and do I have to trust it?** It verifies and broadcasts the transfer. It cannot change the amount or the recipient: both are inside the signature. This demo uses a public one; you can run your own.

**Does this work with a real LLM agent?** Yes. Give the model a tool that does what `app/api/buyer/run/route.ts` does. The payment path is identical, and the policy still holds whatever the model decides.

**Other chains and assets?** 1Claw Pay covers USDC on Base, Optimism, Avalanche, BNB Chain and Solana today. See docs.1claw.co/docs/guides/pay.

**What about payments that need a human?** 1Claw Pay also has a per-payment passkey mode and capped, time-boxed spending grants. Check the Pay guide for which of those flows are live today; this demo runs unattended on purpose.
