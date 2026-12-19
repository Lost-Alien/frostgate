import crypto from "node:crypto";
import { describe, it, expect } from "vitest";
import { InMemoryFrostGateStore } from "../src/store/dynamoStore.js";
import { SnsNotifier } from "../src/notify/snsNotifier.js";
import { verifyGithubSignature } from "../src/github/webhookAuth.js";
import { handleHttpRequest } from "../src/server.js";
import type { EvaluationResult } from "../src/types.js";

function makeDummyEvaluation(id: string, iso: string): EvaluationResult {
  return {
    evaluationId: id,
    repo: "Lost-Alien/frostgate-holiday-shop",
    prNumber: 1,
    prTitle: "Holiday banner tweak",
    prUrl: "https://github.com/Lost-Alien/frostgate-holiday-shop/pull/1",
    prAuthor: "Lost-Alien",
    headSha: "abcdef1234567890",
    decision: "DENY",
    plainEnglishVerdict: "Blocked",
    plainEnglishSummary: "Blocked destructive SQL drop.",
    blastRadiusScore: 85,
    threshold: 40,
    freezeActive: true,
    freezeWindowLabel: "Dec 18 – Jan 2",
    hasDestructiveDdl: true,
    hasIamWildcard: false,
    oooOwnerRatioPct: 100,
    protectedEngineers: [],
    onCallEngineers: [],
    scoreBreakdown: [],
    findings: [],
    rollbackRunbook: [],
    cedar: {
      decision: "DENY",
      determiningPolicies: ["forbid-high-risk-without-valid-lease"],
      reasons: ["forbid-high-risk-without-valid-lease"],
      errors: [],
      policySource: "",
      contextEvaluated: {},
    },
    breakGlassStatus: "NONE",
    activeLease: null,
    filesAnalyzed: 2,
    githubCommentUrl: null,
    snsMessageId: null,
    auditKey: { pk: "AUDIT#Lost-Alien/frostgate-holiday-shop", sk: `${iso}#${id}` },
    awsRequestId: "test-req-1",
    evaluatedAtIso: iso,
    latencyMs: 12,
  };
}

describe("Concurrency, Idempotency, Append-Only Audit & HMAC Security", () => {
  it("grants exactly ONE winner (200) and ONE conflict (409) under concurrent Break-Glass race", async () => {
    const store = new InMemoryFrostGateStore();
    const race = await store.runConcurrentLeaseRace(
      "Lost-Alien/frostgate-holiday-shop",
      2,
      "deadbeef12345678",
      "test-race"
    );
    expect(race.winnerCount).toBe(1);
    expect(race.conflictCount).toBe(1);
    expect(race.invariantHeld).toBe(true);
    expect(race.contenders.some((c) => c.errorCode === "ConditionalCheckFailedException")).toBe(true);
  });

  it("enforces append-only immutability on audit ledger records", async () => {
    const store = new InMemoryFrostGateStore();
    const ev = makeDummyEvaluation("abc123", "2026-12-20T01:00:00.000Z");
    await store.appendAuditRecord(ev);
    await expect(store.appendAuditRecord(ev)).rejects.toThrow(/ConditionalCheckFailedException/);
  });

  it("blocks duplicate GitHub webhook deliveries idempotently", async () => {
    const store = new InMemoryFrostGateStore();
    expect(await store.claimWebhookDelivery("deliv-001")).toBe(true);
    expect(await store.claimWebhookDelivery("deliv-001")).toBe(false);
    expect(await store.claimWebhookDelivery("deliv-002")).toBe(true);
  });

  it("verifies HMAC-SHA256 webhook signatures and rejects tampered payloads with 401", async () => {
    const secret = "winter-freeze-test-secret";
    const body = JSON.stringify({ action: "opened", number: 1 });
    const goodSig = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");

    expect(verifyGithubSignature(body, goodSig, secret).valid).toBe(true);
    expect(verifyGithubSignature(body + " ", goodSig, secret).valid).toBe(false);

    const store = new InMemoryFrostGateStore();
    const notifier = new SnsNotifier(undefined, "ap-south-1");
    const res = await handleHttpRequest(
      {
        method: "POST",
        path: "/webhooks/github",
        query: {},
        headers: { "x-hub-signature-256": "sha256=0000" },
        rawBody: body,
        awsRequestId: "req-sec-1",
      },
      { store, notifier, githubWebhookSecret: secret, region: "ap-south-1" }
    );
    expect(res.statusCode).toBe(401);
  });

  it("fails closed when the GitHub webhook secret is missing or empty", async () => {
    const body = JSON.stringify({ action: "opened", number: 1 });
    expect(verifyGithubSignature(body, undefined, undefined)).toEqual({
      valid: false,
      reason: "webhook_secret_not_configured",
    });
    expect(verifyGithubSignature(body, "sha256=abc", "   ")).toEqual({
      valid: false,
      reason: "webhook_secret_not_configured",
    });

    const store = new InMemoryFrostGateStore();
    const notifier = new SnsNotifier(undefined, "ap-south-1");
    const res = await handleHttpRequest(
      {
        method: "POST",
        path: "/webhooks/github",
        query: {},
        headers: { "x-hub-signature-256": "sha256=0000" },
        rawBody: body,
        awsRequestId: "req-sec-empty",
      },
      { store, notifier, githubWebhookSecret: "", region: "ap-south-1" }
    );
    expect(res.statusCode).toBe(401);
    expect(JSON.parse(res.body)).toMatchObject({ reason: "webhook_secret_not_configured" });
  });

  it("rejects malformed Break-Glass lease inputs with HTTP 422", async () => {
    const store = new InMemoryFrostGateStore();
    const notifier = new SnsNotifier(undefined, "ap-south-1");
    const res = await handleHttpRequest(
      {
        method: "POST",
        path: "/lease/acquire",
        query: {},
        headers: { "content-type": "application/json" },
        rawBody: JSON.stringify({ repo: "bad-format", prNumber: -1, ttlMinutes: 999 }),
        awsRequestId: "req-val-1",
      },
      { store, notifier, region: "ap-south-1" }
    );
    expect(res.statusCode).toBe(422);
  });

  it("responds 200 pong to HMAC-verified GitHub webhook ping events", async () => {
    const secret = "winter-freeze-ping-secret";
    const body = JSON.stringify({ zen: "Keep holidays quiet." });
    const goodSig = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
    const store = new InMemoryFrostGateStore();
    const notifier = new SnsNotifier(undefined, "ap-south-1");
    const res = await handleHttpRequest(
      {
        method: "POST",
        path: "/webhooks/github",
        query: {},
        headers: {
          "x-hub-signature-256": goodSig,
          "x-github-event": "ping",
          "x-github-delivery": "ping-001",
        },
        rawBody: body,
        awsRequestId: "req-ping-1",
      },
      { store, notifier, githubWebhookSecret: secret, region: "ap-south-1" }
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ pong: true, zen: "Keep holidays quiet." });
  });

  it("resets freeze config defaults and revokes any active lease via POST /config/reset", async () => {
    const store = new InMemoryFrostGateStore();
    const notifier = new SnsNotifier(undefined, "ap-south-1");
    const repo = "Lost-Alien/frostgate-holiday-shop";
    const cfg = await store.getFreezeConfig(repo);
    await store.putFreezeConfig({ ...cfg, freezeActive: false, blastRadiusThreshold: 99 });
    await store.acquireBreakGlassLease({
      repo,
      prNumber: 2,
      headSha: "996f479a43a38bd6b0aa2854eb761087584621af",
      holder: "rohan-oncall",
      approver: "ananya-lead",
      incidentId: "SEV1-2041",
      reason: "Test lease before sandbox reset",
      ttlMinutes: 15,
    });

    const res = await handleHttpRequest(
      {
        method: "POST",
        path: "/config/reset",
        query: {},
        headers: { "content-type": "application/json" },
        rawBody: JSON.stringify({ repo }),
        awsRequestId: "req-reset-1",
      },
      { store, notifier, region: "ap-south-1" }
    );
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { reset: boolean; config: { freezeActive: boolean; blastRadiusThreshold: number } };
    expect(body.reset).toBe(true);
    expect(body.config.freezeActive).toBe(true);
    expect(body.config.blastRadiusThreshold).toBe(40);
    expect(await store.getActiveLease(repo)).toBeNull();
  });
});
