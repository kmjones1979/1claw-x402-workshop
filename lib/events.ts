// One line of the buyer's run, streamed from /api/buyer/run to the browser.
export type DemoEvent = {
  actor: "buyer" | "seller" | "rogue" | "1claw";
  kind: "step" | "error" | "done";
  title: string;
  detail?: string;
  link?: string;
  data?: unknown;
  outcome?: "paid" | "blocked" | "error";
  /** Set when the refusal is "1Claw Pay is switched off for this agent". */
  reason?: "pay_disabled";
  ms: number;
};
