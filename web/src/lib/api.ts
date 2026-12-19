import type {
  BreakGlassLease,
  EvaluationResult,
  FreezeConfig,
  HealthResponse,
  RaceTestResult,
} from "./types";

export const DEMO_REPO = "Lost-Alien/frostgate-holiday-shop";

export const PRESET_PRS = [
  {
    id: "pr-1",
    prNumber: 1,
    shortLabel: "PR #1",
    subtitle: "SQL drop risk",
    url: `https://github.com/${DEMO_REPO}/pull/1`,
    expectedTone: "block" as const,
  },
  {
    id: "pr-2",
    prNumber: 2,
    shortLabel: "PR #2",
    subtitle: "Break-glass",
    url: `https://github.com/${DEMO_REPO}/pull/2`,
    expectedTone: "amber" as const,
  },
  {
    id: "pr-3",
    prNumber: 3,
    shortLabel: "PR #3",
    subtitle: "Safe copy",
    url: `https://github.com/${DEMO_REPO}/pull/3`,
    expectedTone: "allow" as const,
  },
];

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8787";
  return raw.replace(/\/+$/, "");
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<{ data: T; latencyMs: number }> {
  const base = getApiBaseUrl();
  const started = performance.now();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const latencyMs = Math.round(performance.now() - started);
  const body = (await res.json()) as T & { error?: string; message?: string };
  if (!res.ok) {
    const err = new Error(body.message || body.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = body;
    throw err;
  }
  return { data: body, latencyMs };
}

export async function fetchHealth() {
  return apiFetch<HealthResponse>("/health");
}

export async function fetchConfig(repo = DEMO_REPO) {
  return apiFetch<{ config: FreezeConfig; awsRequestId: string }>(
    `/config?repo=${encodeURIComponent(repo)}`
  );
}

export async function saveConfig(config: FreezeConfig) {
  return apiFetch<{ config: FreezeConfig; awsRequestId: string }>("/config", {
    method: "PUT",
    body: JSON.stringify(config),
  });
}

export async function resetConfig(repo = DEMO_REPO) {
  return apiFetch<{ config: FreezeConfig; reset: boolean; awsRequestId: string }>("/config/reset", {
    method: "POST",
    body: JSON.stringify({ repo }),
  });
}

export async function evaluatePr(payload: {
  repo?: string;
  prNumber?: number;
  prUrl?: string;
  postComment?: boolean;
  overrideHeadSha?: string;
}) {
  return apiFetch<EvaluationResult>("/evaluate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchActiveLease(repo = DEMO_REPO) {
  return apiFetch<{
    repo: string;
    activeLease: BreakGlassLease | null;
    nowEpoch: number;
    awsRequestId: string;
  }>(`/lease?repo=${encodeURIComponent(repo)}`);
}

export async function acquireLease(payload: {
  repo: string;
  prNumber: number;
  headSha: string;
  holder: string;
  approver: string;
  incidentId: string;
  reason: string;
  ttlMinutes: number;
}) {
  return apiFetch<{
    acquired: boolean;
    lease: BreakGlassLease;
    sns: { published: boolean; messageId: string | null; topicArn: string | null };
    latencyMs: number;
    awsRequestId: string;
  }>("/lease/acquire", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function revokeLease(repo = DEMO_REPO) {
  return apiFetch<{ revoked: boolean; repo: string; awsRequestId: string }>("/lease/revoke", {
    method: "POST",
    body: JSON.stringify({ repo }),
  });
}

export async function runLeaseRaceTest(payload: {
  repo: string;
  prNumber: number;
  headSha: string;
}) {
  return apiFetch<RaceTestResult>("/lease/race-test", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAuditLedger(repo = DEMO_REPO, limit = 20) {
  return apiFetch<{
    repo: string;
    count: number;
    records: EvaluationResult[];
    tableName: string;
    awsRequestId: string;
  }>(`/audit?repo=${encodeURIComponent(repo)}&limit=${limit}`);
}
