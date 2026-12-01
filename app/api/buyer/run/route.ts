// BUYER AGENT: wants a report, hits a paywall, asks 1Claw to pay it.
// Streams each step to the browser as one JSON object per line.

import { randomUUID } from "node:crypto";
import { BASE, getConfig } from "@/lib/config";
import { OneclawError, payPrepare, payReportResult, paySign } from "@/lib/oneclaw";
import { decodeSettlementHeader } from "@/lib/x402";
import type { DemoEvent } from "@/lib/events";

export async function POST(request: Request) {
  const { target } = (await request.json().catch(() => ({}))) as { target?: string };
  const path =
    target === "rogue" ? "/api/rogue/report" : target === "premium" ? "/api/seller/premium" : "/api/seller/report";
  const resourceUrl = new URL(request.url).origin + path;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const started = Date.now();
      const emit = (event: Omit<DemoEvent, "ms">) =>
        controller.enqueue(encoder.encode(JSON.stringify({ ...event, ms: Date.now() - started }) + "\n"));
      try {
        await run(resourceUrl, path, emit);
      } catch (error) {
        const fromVault = error instanceof OneclawError;
        // 403 is the vault's policy saying no. Anything else is a plain failure.
        const refused = fromVault && error.status === 403;
        emit({
          actor: fromVault ? "1claw" : "buyer",
          kind: "error",
          title: refused ? "1Claw refused" : fromVault ? "1Claw API error" : "Run failed",
          detail: error instanceof Error ? error.message : String(error),
          data: fromVault ? error.body : undefined,
        });
        // Pay starts switched off. Only a human can turn it on, which is worth showing.
        const payOff = refused && /not enabled/i.test(error.message);
        emit({
          actor: "buyer",
          kind: "done",
          title: "Stopped",
          outcome: refused ? "blocked" : "error",
          reason: payOff ? "pay_disabled" : undefined,
        });
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function run(resourceUrl: string, path: string, emit: (event: Omit<DemoEvent, "ms">) => void) {
  const { buyer } = getConfig();

  // 1. Ask for the resource like any HTTP client would.
  emit({ actor: "buyer", kind: "step", title: `GET ${path}`, detail: "No payment attached." });
  const first = await fetch(resourceUrl, { cache: "no-store" });
  const challengeBytes = Buffer.from(await first.arrayBuffer());

  if (first.status !== 402) {
    emit({
      actor: "seller",
      kind: "error",
      title: `Expected 402, got ${first.status}`,
      detail: challengeBytes.toString("utf8").slice(0, 400),
    });
    emit({ actor: "buyer", kind: "done", title: "Stopped", outcome: "error" });
    return;
  }

  const challenge = JSON.parse(challengeBytes.toString("utf8"));
  const offer = challenge.accepts?.[0] ?? {};
  emit({
    actor: path.includes("rogue") ? "rogue" : "seller",
    kind: "step",
    title: "402 Payment Required",
    detail: `${Number(offer.maxAmountRequired) / 1e6} USDC on ${offer.network} to ${offer.payTo}`,
    data: challenge,
  });

  // 2. Forward the challenge, byte for byte, to 1Claw. The vault decides.
  emit({
    actor: "buyer",
    kind: "step",
    title: "Ask 1Claw to pay",
    detail: "POST /v1/agents/{id}/pay/prepare with the raw 402 body.",
  });
  const quote = await payPrepare(buyer, {
    challengeB64: challengeBytes.toString("base64"),
    method: "GET",
    resourceUrl,
    idempotencyKey: randomUUID(),
  });

  if (quote.authorization !== "allow") {
    const denied = quote.authorization.startsWith("deny");
    emit({
      actor: "1claw",
      kind: "error",
      title: denied ? "1Claw refused" : "A human has to approve this one",
      detail: denied
        ? quote.authorization.replace(/^deny:?\s*/, "") || "Outside this agent's payment policy."
        : `Policy answered "${quote.authorization}". The buyer is not set up to pay unattended; re-run \`npm run bootstrap\`.`,
      data: quote,
    });
    emit({ actor: "buyer", kind: "done", title: "Stopped", outcome: "blocked" });
    return;
  }
  emit({
    actor: "1claw",
    kind: "step",
    title: "Policy check passed",
    detail: "Under the per-payment cap, under the daily limit, recipient on the allowlist.",
    data: quote,
  });

  // 3. The vault signs an EIP-3009 USDC authorization and returns only the header.
  const signed = await paySign(buyer, quote.session_id);
  emit({
    actor: "1claw",
    kind: "step",
    title: `Signed in the vault: $${signed.amount_usd}`,
    detail: `X-PAYMENT: ${signed.payment_header.slice(0, 44)}…`,
    data: { payment_id: signed.payment_id, amount_usd: signed.amount_usd, pay_to: signed.pay_to },
  });

  // 4. Same request again, this time with the payment attached.
  emit({ actor: "buyer", kind: "step", title: `GET ${path}`, detail: "Retry with the X-PAYMENT header." });
  const paid = await fetch(resourceUrl, { headers: { "X-PAYMENT": signed.payment_header }, cache: "no-store" });
  const body = await paid.json().catch(() => ({}));
  const settlement = decodeSettlementHeader(paid.headers.get("x-payment-response"));

  await payReportResult(buyer, signed.payment_id, { httpStatus: paid.status, settled: paid.ok }).catch(() => {});

  if (!paid.ok) {
    emit({
      actor: "seller",
      kind: "error",
      title: `Seller answered ${paid.status}`,
      detail: body.error ?? "The payment was not accepted.",
      data: body,
    });
    emit({ actor: "buyer", kind: "done", title: "Stopped", outcome: "error" });
    return;
  }

  emit({
    actor: "seller",
    kind: "step",
    title: "Verified and settled on Base",
    detail: settlement?.transaction ?? "Settled.",
    link: settlement?.transaction ? `${BASE.explorer}/tx/${settlement.transaction}` : undefined,
    data: settlement,
  });
  emit({ actor: "seller", kind: "step", title: "200 OK", detail: "Report delivered.", data: body });
  emit({
    actor: "buyer",
    kind: "done",
    title: "Paid and received",
    outcome: "paid",
    data: body.report,
    link: settlement?.transaction ? `${BASE.explorer}/tx/${settlement.transaction}` : undefined,
  });
}
