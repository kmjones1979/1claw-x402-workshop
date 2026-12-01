"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { DemoEvent } from "@/lib/events";

type Policy = { enabled: boolean; maxUsd: string | null; dailyUsd: string | null; requirePasskey: boolean; recipients: string[] };
type Agent = { id: string; address: string; usdc: string | null; connected?: boolean };
type Status =
  | { configured: false; missing: string[] }
  | {
      configured: true;
      network: string;
      explorer: string;
      priceUsdc: string;
      premiumPriceUsdc: string;
      payMaxUsd: string;
      policy?: Policy | null;
      payDailyLimitUsd: string;
      facilitator: string;
      buyer: Agent;
      seller: Agent;
    };
type Target = "seller" | "premium" | "rogue";
type Report = {
  block: number;
  baseFeeGwei: number;
  gasPriceGwei: number;
  blockUtilization: number;
  transactionsInBlock: number;
  usdcTransferCostEth: string;
  verdict: string;
  recommendation: string;
};

const SECONDARY =
  "inline-flex items-center justify-center rounded-md border border-border bg-background px-4 py-3 font-mono text-[13px] font-medium uppercase tracking-wide transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";

const short = (value: string, head = 6, tail = 4) =>
  value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;

export function Demo() {
  const [status, setStatus] = useState<Status | null>(null);
  const [events, setEvents] = useState<DemoEvent[]>([]);
  const [running, setRunning] = useState<Target | null>(null);
  const [funding, setFunding] = useState<"buyer" | "seller" | null>(null);
  const connected = useRef<{ buyer?: boolean; seller?: boolean }>({});
  const policy = useRef<Policy | null | undefined>(undefined);

  const refresh = useCallback(async (check = false) => {
    const next = (await fetch(`/api/status${check ? "?check=1" : ""}`).then((r) => r.json())) as Status;
    if (next.configured) {
      // Only the first call checks 1Claw auth; later polls just read balances.
      if (check) {
        connected.current = { buyer: next.buyer.connected, seller: next.seller.connected };
        policy.current = next.policy;
      }
      next.policy = policy.current;
      next.buyer.connected = connected.current.buyer;
      next.seller.connected = connected.current.seller;
    }
    setStatus(next);
  }, []);

  useEffect(() => {
    refresh(true).catch(() => {});
    // While a QR code is on screen, poll faster so the deposit shows as it lands.
    const timer = setInterval(() => refresh().catch(() => {}), funding ? 3_000 : 10_000);
    // Coming back from the 1Claw dashboard tab: re-read the policy straight away.
    const onFocus = () => refresh(true).catch(() => {});
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, funding]);

  async function run(target: Target) {
    setRunning(target);
    setEvents([]);
    try {
      const res = await fetch("/api/buyer/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        const parsed = lines.filter(Boolean).map((line) => JSON.parse(line) as DemoEvent);
        if (parsed.length) setEvents((current) => [...current, ...parsed]);
      }
    } catch (error) {
      setEvents((current) => [
        ...current,
        { actor: "buyer", kind: "error", title: "Could not reach the buyer agent", detail: String(error), ms: 0 },
        { actor: "buyer", kind: "done", title: "Stopped", outcome: "error", ms: 0 },
      ]);
    } finally {
      setRunning(null);
      // Settlement lands in a block or two; read balances now and again shortly after.
      refresh(true).catch(() => {});
      setTimeout(() => refresh().catch(() => {}), 3000);
    }
  }

  if (!status) {
    return <p className="mx-auto max-w-6xl px-6 font-mono text-sm text-muted-foreground">Loading agents…</p>;
  }
  if (!status.configured) return <NotConfigured missing={status.missing} />;

  const done = events.find((event) => event.kind === "done");

  // With Pay on and no per-payment cap under the premium price, the "over limit"
  // request would not be refused: it would spend real money. Do not offer it.
  const live = status.policy;
  const noCapBelowPremium =
    !!live && live.enabled && !(live.maxUsd && Number(live.maxUsd) < Number(status.premiumPriceUsdc));

  return (
    <>
      <Section label="01 · The agents">
        <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
          <AgentCard
            role="Buyer agent"
            blurb="Needs a network report before it transacts. Pays for it through 1Claw Pay."
            onFund={() => setFunding("buyer")}
            agent={status.buyer}
            explorer={status.explorer}
            rows={policyRows(status.policy)}
          />
          <Wire price={status.priceUsdc} active={running !== null} />
          <AgentCard
            role="Seller agent"
            blurb="Sells a live Base network report. Gets paid straight into its 1Claw wallet."
            onFund={() => setFunding("seller")}
            agent={status.seller}
            explorer={status.explorer}
            rows={[
              ["Endpoint", "GET /api/seller/report"],
              ["Price", `$${status.priceUsdc} · premium $${status.premiumPriceUsdc}`],
              ["Settles via", status.facilitator],
            ]}
          />
        </div>
      </Section>

      {funding && (
        <FundDialog
          role={funding === "buyer" ? "Buyer agent" : "Seller agent"}
          agent={status[funding]}
          explorer={status.explorer}
          onClose={() => setFunding(null)}
        />
      )}

      <Section label="02 · Run it">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center gap-3 border-b border-border/70 p-5">
              <button
                onClick={() => run("seller")}
                disabled={running !== null}
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-3 font-mono text-[13px] font-medium uppercase tracking-wide text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running === "seller" ? "Paying…" : `Buy report · $${status.priceUsdc}`}
              </button>
              <button
                onClick={() => run("premium")}
                disabled={running !== null || noCapBelowPremium}
                title={noCapBelowPremium ? "Set a per-payment cap below this price first, or this would really pay." : undefined}
                className={SECONDARY}
              >
                {running === "premium"
                  ? "Trying…"
                  : noCapBelowPremium
                    ? "Over limit · set a cap first"
                    : `Over limit · $${status.premiumPriceUsdc}`}
              </button>
              <button onClick={() => run("rogue")} disabled={running !== null} className={SECONDARY}>
                {running === "rogue" ? "Trying…" : "Rogue paywall"}
              </button>
            </div>
            <ol className="divide-y divide-border/60">
              {events.length === 0 && (
                <li className="p-5 text-sm leading-relaxed text-muted-foreground">
                  Every request the two agents make will appear here as it happens: the 402, the call to 1Claw, the
                  signed payment, the settlement on Base.
                </li>
              )}
              {events
                .filter((event) => event.kind !== "done")
                .map((event, index) => (
                  <EventRow key={index} event={event} />
                ))}
            </ol>
          </div>

          <Outcome
            done={done}
            running={running !== null}
            policy={{ max: status.payMaxUsd, daily: status.payDailyLimitUsd, recipient: status.seller.address }}
          />
        </div>
      </Section>

      <Section label="03 · What just happened">
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["402", "The seller answers an unpaid request with a price, an asset and its wallet address."],
            ["Prepare", "The buyer forwards those exact bytes to 1Claw. The vault checks caps and the recipient allowlist."],
            ["Sign", "The vault signs a USDC transfer authorization and hands back one header. The key never leaves."],
            ["Settle", "The seller verifies the header, settles it on Base, and returns the report."],
          ].map(([title, text], index) => (
            <div key={title} className="bg-card p-5">
              <p className="font-mono text-xs text-muted-foreground">0{index + 1}</p>
              <p className="mt-2 font-medium">{title}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

/** The buyer's limits exactly as 1Claw reports them, so the page never claims a cap that is not set. */
function policyRows(policy: Policy | null | undefined): [string, string][] {
  if (!policy) return [["Spending policy", "Set in the 1Claw dashboard"]];
  if (!policy.enabled) return [["1Claw Pay", "Off: cannot spend"]];
  const mayPay =
    policy.recipients.length === 0
      ? policy.requirePasskey
        ? "Whoever a human approves"
        : "No one yet"
      : policy.recipients.length === 1
        ? `${short(policy.recipients[0])} only`
        : `${policy.recipients.length} wallets`;
  return [
    ["1Claw Pay", policy.requirePasskey ? "On, passkey per payment" : "On, unattended"],
    ["Per payment", policy.maxUsd ? `$${policy.maxUsd}` : "No limit"],
    ["Daily total", policy.dailyUsd ? `$${policy.dailyUsd}` : "No limit"],
    ["May pay", mayPay],
  ];
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-6xl px-6 py-6">
      <p className="mb-4 font-mono text-xs uppercase tracking-widest text-muted-foreground/70">[ {label} ]</p>
      {children}
    </section>
  );
}

function AgentCard(props: {
  role: string;
  blurb: string;
  agent: Agent;
  explorer: string;
  rows: [string, string][];
  onFund: () => void;
}) {
  const { agent } = props;
  return (
    <div className="flex flex-col rounded-lg border border-border bg-card p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-primary">{props.role}</p>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">{props.blurb}</p>
        </div>
        <span className="flex shrink-0 items-center gap-2 rounded-full border border-border/70 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              agent.connected === false ? "bg-destructive" : agent.connected ? "bg-emerald-600" : "bg-muted-foreground/40"
            }`}
          />
          {agent.connected === false ? "1Claw auth failed" : agent.connected ? "1Claw connected" : "1Claw"}
        </span>
      </div>

      <div className="mt-6 flex items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Wallet balance</p>
          <p className="mt-1 text-4xl font-medium tracking-tight tabular-nums">
            {agent.usdc === null ? "—" : `$${agent.usdc}`}
            <span className="ml-2 font-mono text-sm font-normal text-muted-foreground">USDC</span>
          </p>
        </div>
        <button
          onClick={props.onFund}
          className="inline-flex shrink-0 items-center gap-2 rounded-md border border-border bg-background px-3 py-2 font-mono text-xs font-medium uppercase tracking-wide transition-colors hover:bg-muted"
        >
          <QrIcon />
          Fund
        </button>
      </div>

      <dl className="mt-6 space-y-2.5 border-t border-border/70 pt-5 text-sm">
        <Row label="Wallet">
          <a
            className="font-mono text-foreground underline decoration-border underline-offset-4 hover:decoration-primary"
            href={`${props.explorer}/address/${agent.address}`}
            target="_blank"
            rel="noreferrer"
          >
            {short(agent.address, 8, 6)}
          </a>
          <CopyButton value={agent.address} label={`Copy ${props.role.toLowerCase()} wallet address`} />
        </Row>
        <Row label="1Claw agent">
          <span className="font-mono">{short(agent.id, 8, 4)}</span>
          <CopyButton value={agent.id} label={`Copy ${props.role.toLowerCase()} ID`} />
        </Row>
        {props.rows.map(([label, value]) => (
          <Row key={label} label={label}>
            <span className="font-mono">{value}</span>
          </Row>
        ))}
      </dl>
    </div>
  );
}

/** Copies the full value (not the shortened text on screen) and confirms with a tick. */
function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      onClick={copy}
      aria-label={label}
      title={copied ? "Copied" : label}
      className={`ml-2 inline-flex h-6 w-6 items-center justify-center rounded align-middle transition-colors hover:bg-muted ${
        copied ? "text-emerald-600" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {copied ? (
          <path d="M20 6 9 17l-5-5" />
        ) : (
          <>
            <rect x="9" y="9" width="12" height="12" rx="2" />
            <path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </>
        )}
      </svg>
    </button>
  );
}

function QrIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM20 14v0M14 20v0M20 20v0M17 17h4v4" strokeLinecap="round" />
    </svg>
  );
}

/** A big, scannable QR code of the agent's wallet address, for funding from a phone. */
function FundDialog(props: { role: string; agent: Agent; explorer: string; onClose: () => void }) {
  const { agent, onClose } = props;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy() {
    await navigator.clipboard.writeText(agent.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Fund the ${props.role.toLowerCase()}`}
    >
      <div
        className="rise w-full max-w-sm rounded-lg border border-border bg-card p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-primary">Fund the {props.role}</p>
            <p className="mt-1.5 text-lg font-medium tracking-tight">
              Send USDC on <span className="text-primary">Base</span>
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-2 rounded-md p-2 font-mono text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            ✕
          </button>
        </div>

        <div className="mt-5 flex justify-center rounded-md border border-border bg-white p-5">
          <QRCodeSVG value={agent.address} size={248} level="M" bgColor="#ffffff" fgColor="#0a0a0c" />
        </div>

        <button
          onClick={copy}
          className="mt-4 w-full break-all rounded-md bg-muted px-3 py-2.5 text-center font-mono text-xs leading-relaxed transition-colors hover:bg-accent"
          title="Copy address"
        >
          {copied ? "Copied" : agent.address}
        </button>

        <div className="mt-4 flex items-baseline justify-between border-t border-border/70 pt-4">
          <span className="text-sm text-muted-foreground">Balance, live</span>
          <span className="text-2xl font-medium tracking-tight tabular-nums">
            {agent.usdc === null ? "—" : `$${agent.usdc}`}
            <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">USDC</span>
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Base network only. USDC sent on another network will not arrive here. No ETH is needed.
        </p>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-[13px]">{children}</dd>
    </div>
  );
}

function Wire({ price, active }: { price: string; active: boolean }) {
  return (
    <div className="flex items-center justify-center lg:w-44 lg:flex-col">
      <div className="relative hidden h-px w-full bg-border lg:block">
        {active && <span className="wire-dot absolute -top-1 h-2 w-2 -translate-x-1/2 rounded-full bg-signature" />}
      </div>
      <span className="my-3 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 font-mono text-xs">
        ${price} USDC <span className="text-muted-foreground">· x402</span>
      </span>
      <div className="hidden h-px w-full bg-border lg:block" />
    </div>
  );
}

const ACTOR: Record<DemoEvent["actor"], { label: string; className: string }> = {
  buyer: { label: "Buyer", className: "bg-foreground text-background" },
  seller: { label: "Seller", className: "border border-foreground/25 text-foreground" },
  rogue: { label: "Rogue", className: "border border-dashed border-destructive/60 text-destructive" },
  "1claw": { label: "1Claw", className: "bg-accent text-primary" },
};

function EventRow({ event }: { event: DemoEvent }) {
  const actor = ACTOR[event.actor];
  const failed = event.kind === "error";
  return (
    <li className={`rise flex gap-4 p-5 ${failed ? "bg-accent/50" : ""}`}>
      <span
        className={`mt-0.5 h-fit w-16 shrink-0 rounded px-2 py-1 text-center font-mono text-[11px] uppercase tracking-wide ${actor.className}`}
      >
        {actor.label}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className={`text-sm font-medium ${failed ? "text-destructive" : ""}`}>{event.title}</p>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{event.ms} ms</span>
        </div>
        {event.detail &&
          (event.link ? (
            <a
              href={event.link}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block break-all font-mono text-xs text-primary underline decoration-border underline-offset-4"
            >
              {event.detail}
            </a>
          ) : (
            <p className="mt-1 break-words font-mono text-xs leading-relaxed text-muted-foreground">{event.detail}</p>
          ))}
        {event.data !== undefined && event.data !== null && (
          <details className="mt-2">
            <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-wide text-muted-foreground hover:text-foreground">
              Payload
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-[11px] leading-relaxed">
              {JSON.stringify(event.data, null, 2)}
            </pre>
          </details>
        )}
      </div>
    </li>
  );
}

function Outcome({
  done,
  running,
  policy,
}: {
  done?: DemoEvent;
  running: boolean;
  policy: { max: string; daily: string; recipient: string };
}) {
  const frame = "rounded-lg border bg-card p-6 lg:sticky lg:top-24 lg:self-start";

  if (!done) {
    return (
      <div className={`${frame} border-border`}>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Result</p>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {running ? "Waiting on the agents…" : "Nothing bought yet. The report the buyer pays for shows up here."}
        </p>
      </div>
    );
  }

  if (done.outcome === "paid") {
    const report = done.data as Report;
    return (
      <div className={`${frame} rise border-border`}>
        <p className="font-mono text-xs uppercase tracking-widest text-primary">Paid · report received</p>
        <p className="mt-3 text-2xl font-medium tracking-tight">
          Base is <span className="text-primary">{report.verdict}</span> right now.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{report.recommendation}</p>
        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border">
          {[
            ["Gas price", `${report.gasPriceGwei} gwei`],
            ["Base fee", `${report.baseFeeGwei} gwei`],
            ["Block fullness", `${Math.round(report.blockUtilization * 100)}%`],
            ["Block", report.block.toLocaleString("en-US")],
          ].map(([label, value]) => (
            <div key={label} className="bg-card p-3">
              <dt className="font-mono text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-mono text-sm tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {done.link && (
          <a
            href={done.link}
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-flex w-full items-center justify-center rounded-md border border-border bg-background px-5 py-3 font-mono text-sm font-medium uppercase tracking-wide transition-colors hover:bg-muted"
          >
            View settlement on BaseScan
          </a>
        )}
      </div>
    );
  }

  if (done.reason === "pay_disabled") {
    return (
      <div className={`${frame} rise border-primary/40`}>
        <p className="font-mono text-xs uppercase tracking-widest text-primary">1Claw Pay is off</p>
        <p className="mt-3 text-2xl font-medium tracking-tight">This agent may not spend yet.</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Every agent starts here. It has a wallet, but it cannot switch on its own spending: a human does that,
          and 1Claw asks for a passkey first.
        </p>
        <p className="mt-5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          In the 1Claw dashboard: Agents → buyer agent → 1Claw Pay (x402)
        </p>
        <dl className="mt-2 divide-y divide-border/70 rounded-md border border-border text-sm">
          {[
            ["Allow this agent to pay x402 challenges", "on"],
            ["Per payment (USD)", policy.max],
            ["Daily total (USD)", policy.daily],
            ["Require a passkey for each payment", "off"],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 px-3 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-mono text-[13px]">{value}</dd>
            </div>
          ))}
          <div className="px-3 py-2">
            <dt className="text-muted-foreground">Allowed recipients (payTo): the seller&apos;s wallet</dt>
            <dd className="mt-1 select-all break-all font-mono text-[13px]">{policy.recipient}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Save, then press Buy report again.</p>
      </div>
    );
  }

  if (done.outcome === "blocked") {
    return (
      <div className={`${frame} rise border-primary/40`}>
        <p className="font-mono text-xs uppercase tracking-widest text-primary">Refused by 1Claw</p>
        <p className="mt-3 text-2xl font-medium tracking-tight">No signature. No funds moved.</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The vault checked the request against this agent&apos;s payment policy and said no before anything was
          signed. The reason is in the log. The agent has no key, so there was nothing to talk it out of.
        </p>
      </div>
    );
  }

  return (
    <div className={`${frame} rise border-border`}>
      <p className="font-mono text-xs uppercase tracking-widest text-destructive">Run failed</p>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        The last step in the log has the reason. Check that the buyer wallet holds USDC on Base and that{" "}
        <code className="font-mono text-foreground">npm run bootstrap</code> finished without warnings.
      </p>
    </div>
  );
}

function NotConfigured({ missing }: { missing: string[] }) {
  return (
    <Section label="Setup">
      <div className="rounded-lg border border-border bg-card p-6">
        <p className="text-xl font-medium tracking-tight">The agents do not exist yet.</p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Run the bootstrap script with a 1Claw human API key. It registers both agents, gives each a wallet, sets the
          buyer&apos;s spending limits and writes <code className="font-mono text-foreground">.env.local</code>. Then
          restart the dev server.
        </p>
        <pre className="mt-5 overflow-x-auto rounded-md bg-foreground p-4 font-mono text-sm text-background">
          npm run bootstrap
        </pre>
        <p className="mt-4 font-mono text-xs text-muted-foreground">Missing: {missing.join(", ")}</p>
      </div>
    </Section>
  );
}
