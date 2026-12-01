// The buyer agent's entire relationship with its wallet: three HTTP calls to
// 1Claw. There is no private key anywhere in this app.

import { getConfig, type AgentConfig } from "./config";

export class OneclawError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: unknown,
  ) {
    super(message);
  }
}

const tokens = new Map<string, { token: string; expiresAt: number }>();

/** Exchange the agent's ocv_ key for a short-lived JWT (cached until it nears expiry). */
export async function agentToken(agent: AgentConfig): Promise<string> {
  const cached = tokens.get(agent.id);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;

  const res = await call<{ access_token: string; expires_in?: number }>(
    "POST",
    "/v1/auth/agent-token",
    { agent_id: agent.id, api_key: agent.apiKey },
  );
  tokens.set(agent.id, {
    token: res.access_token,
    expiresAt: Date.now() + (res.expires_in ?? 300) * 1000,
  });
  return res.access_token;
}

export type PayQuote = {
  session_id: string;
  payment_digest: string;
  quote: Record<string, unknown>;
  /** allow | require_passkey | require_grant | deny: <reason> */
  authorization: string;
  expires_at: string;
  short_window?: boolean;
};

export type PaySigned = {
  payment_id: string;
  /** The X-PAYMENT header value. A signature, never a key. */
  payment_header: string;
  amount_usd: string;
  pay_to: string;
};

/**
 * Hand 1Claw the exact bytes the paywall served. The vault parses them, checks
 * the agent's caps and recipient allowlist, and says what it is willing to do.
 */
export async function payPrepare(
  agent: AgentConfig,
  input: { challengeB64: string; method: string; resourceUrl: string; idempotencyKey: string },
): Promise<PayQuote> {
  return call<PayQuote>(
    "POST",
    `/v1/agents/${agent.id}/pay/prepare`,
    {
      challenge_b64: input.challengeB64,
      method: input.method,
      resource_url: input.resourceUrl,
      idempotency_key: input.idempotencyKey,
      mode: "auto",
    },
    await agentToken(agent),
  );
}

/** Sign the prepared payment inside the vault. The daily limit is charged here. */
export async function paySign(agent: AgentConfig, sessionId: string): Promise<PaySigned> {
  return call<PaySigned>(
    "POST",
    `/v1/agents/${agent.id}/pay/sign`,
    { session_id: sessionId, mode: "auto" },
    await agentToken(agent),
  );
}

/** Tell 1Claw how it went. Advisory: it moves the audit trail, nothing else. */
export async function payReportResult(
  agent: AgentConfig,
  paymentId: string,
  result: { httpStatus: number; settled: boolean },
): Promise<void> {
  await call(
    "POST",
    `/v1/agents/${agent.id}/pay/${paymentId}/result`,
    { http_status: result.httpStatus, settled: result.settled },
    await agentToken(agent),
  );
}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(getConfig().apiUrl + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = text;
  }
  if (!res.ok) throw new OneclawError(res.status, describeError(res.status, json), json);
  return json as T;
}

// 1Claw answers errors as problem-details JSON; show whichever field carries the reason.
function describeError(status: number, body: unknown): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const reason = b.detail ?? b.message ?? b.error ?? b.title;
    if (typeof reason === "string" && reason) return `${status}: ${reason}`;
  }
  if (typeof body === "string" && body) return `${status}: ${body.slice(0, 300)}`;
  return `1Claw API returned ${status}`;
}

export type PayPolicy = {
  enabled: boolean;
  maxUsd: string | null;
  dailyUsd: string | null;
  requirePasskey: boolean;
  recipients: string[];
};

/**
 * The buyer's payment policy as 1Claw holds it right now, read with the agent's
 * own token. The agent can see its limits; it cannot change them. Returns null
 * if 1Claw does not report them to this caller.
 */
export async function payPolicy(agent: AgentConfig): Promise<PayPolicy | null> {
  const token = await agentToken(agent);
  // Unset caps and an empty allowlist are simply absent from the response.
  const me = await call<Record<string, unknown>>("GET", `/v1/agents/${agent.id}`, undefined, token);
  if (!Object.keys(me).some((key) => key.startsWith("pay_"))) return null;
  const text = (value: unknown) => (value === null || value === undefined || value === "" ? null : String(value));
  return {
    enabled: me.pay_enabled === true,
    maxUsd: text(me.pay_max_usd),
    dailyUsd: text(me.pay_daily_limit_usd),
    requirePasskey: me.pay_require_passkey !== false,
    recipients: Array.isArray(me.pay_payto_allowlist) ? me.pay_payto_allowlist.map(String) : [],
  };
}
