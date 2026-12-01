import Image from "next/image";
import { Demo } from "@/components/demo";

export default function Home() {
  return (
    <>
      <nav className="sticky top-0 z-20 border-b border-border/60 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <a href="https://1claw.co" className="flex items-center gap-3">
            <Image src="/brand/1claw-horizontal-light.svg" alt="1Claw" width={114} height={24} unoptimized priority />
          </a>
          <div className="flex items-center gap-5 font-mono text-xs uppercase tracking-wide text-muted-foreground">
            <span className="hidden items-center gap-2 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-signature" />
              Base Mainnet
            </span>
            <a className="transition-colors hover:text-foreground" href="https://docs.1claw.co/docs/guides/pay">
              Docs
            </a>
            <a className="transition-colors hover:text-foreground" href="https://1claw.co/for-ai">
              For AI
            </a>
          </div>
        </div>
      </nav>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-10 pt-14 lg:pt-20">
          <p className="mb-4 font-mono text-xs uppercase tracking-widest text-muted-foreground/70">
            [ Workshop · x402 on Base ]
          </p>
          <h1 className="max-w-3xl text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.25rem]">
            Agents that <span className="text-primary">pay</span> agents.{" "}
            <span className="text-muted-foreground">Keys stay in the vault.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Two agents, each with a 1Claw wallet on Base. One sells a report behind an x402 paywall. The other
            pays for it in USDC, inside limits a human set. Neither one ever holds a private key.
          </p>
        </section>

        <Demo />
      </main>

      <footer className="mt-20 border-t border-border/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-8 font-mono text-xs text-muted-foreground">
          <span>1Claw · Secure infrastructure for AI agents</span>
          <span>Real USDC on Base mainnet. Fund the buyer with cents, not dollars.</span>
        </div>
      </footer>
    </>
  );
}
