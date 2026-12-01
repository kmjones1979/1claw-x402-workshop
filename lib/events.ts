// One line of the buyer's run, streamed from /api/buyer/run to the browser.
export type DemoEvent = {
  actor: "buyer" | "seller" | "rogue" | "1claw";
  kind: "step" | "error" | "done";
  title: string;
  detail?: string;
  link?: string;
  data?: unknown;
  outcome?: "paid" | "blocked" | "error";
  ms: number;
};
