import crypto from "node:crypto";
import { ZodError } from "zod";
import {
  AcquireLeaseRequestSchema,
  EvaluateRequestSchema,
  FreezeConfigSchema,
  RaceTestRequestSchema,
  RevokeLeaseRequestSchema,
  type EvaluationResult,
} from "./types.js";
import { analyzePullRequestFiles } from "./analyzer/index.js";
import { evaluateHolidayFreezePolicy } from "./policy/cedarEvaluator.js";
import {
  buildDefaultFreezeConfig,
  DynamoFrostGateStore,
  InMemoryFrostGateStore,
  type FrostGateStore,
} from "./store/dynamoStore.js";
import { SnsNotifier } from "./notify/snsNotifier.js";
import { fetchPullRequestContext, parseGitHubPrUrl, postPrComment } from "./github/client.js";
import { formatPrComment } from "./github/commentFormatter.js";
import { verifyGithubSignature } from "./github/webhookAuth.js";

export interface HttpRequestInput {
  method: string;
  path: string;
  query: Record<string, string | undefined>;
  headers: Record<string, string | undefined>;
  rawBody: string;
  awsRequestId: string;
}

export interface HttpResponseOutput {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface FrostGateRuntimeDeps {
  store: FrostGateStore;
  notifier: SnsNotifier;
  githubToken?: string;
  githubWebhookSecret?: string;
  allowedGithubRepo?: string;
  region: string;
}

const DEFAULT_DEMO_REPO = "Lost-Alien/frostgate-holiday-shop";

function jsonResponse(statusCode: number, payload: unknown): HttpResponseOutput {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Hub-Signature-256,X-GitHub-Event,X-GitHub-Delivery",
    },
    body: JSON.stringify(payload),
  };
}

function logStructured(level: "INFO" | "WARN" | "ERROR", event: string, fields: Record<string, unknown>): void {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      service: "frostgate",
      level,
      event,
      ...fields,
    })
  );
}

function getHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function parseJsonBody(rawBody: string): unknown {
  if (!rawBody || rawBody.trim().length === 0) return {};
  return JSON.parse(rawBody);
}

export function createRuntimeDepsFromEnv(): FrostGateRuntimeDeps {
  const region = process.env.AWS_REGION_NAME || process.env.AWS_REGION || "ap-south-1";
  const tableName = process.env.TABLE_NAME;
  const store: FrostGateStore = tableName
    ? new DynamoFrostGateStore(tableName, region)
    : new InMemoryFrostGateStore();
  const notifier = new SnsNotifier(process.env.SNS_TOPIC_ARN, region);
  return {
    store,
    notifier,
    githubToken: process.env.GITHUB_TOKEN,
    githubWebhookSecret: process.env.GITHUB_WEBHOOK_SECRET,
    allowedGithubRepo: process.env.ALLOWED_GITHUB_REPO || DEFAULT_DEMO_REPO,
    region,
  };
}

async function runEvaluation(
  deps: FrostGateRuntimeDeps,
  repo: string,
  prNumber: number,
  options: { postComment: boolean; overrideHeadSha?: string; awsRequestId: string }
): Promise<EvaluationResult> {
  const started = performance.now();
  const allowedRepo = deps.allowedGithubRepo || DEFAULT_DEMO_REPO;
  const isAllowedRepo = repo.toLowerCase() === allowedRepo.toLowerCase();
  const [prCtx, config, activeLease] = await Promise.all([
    fetchPullRequestContext(repo, prNumber, isAllowedRepo ? deps.githubToken : undefined),
    deps.store.getFreezeConfig(repo),
    deps.store.getActiveLease(repo),
  ]);

  const effectiveHeadSha = options.overrideHeadSha ?? prCtx.headSha;
  const analysis = analyzePullRequestFiles(repo, prNumber, effectiveHeadSha, prCtx.files, config);
  const nowEpoch = Math.floor(Date.now() / 1000);

  const policyResult = evaluateHolidayFreezePolicy({
    repo,
    prNumber,
    prAuthor: prCtx.prAuthor,
    headSha: effectiveHeadSha,
    freezeActive: config.freezeActive,
    freezeWindowLabel: config.windowLabel,
    blastRadiusScore: analysis.blastRadiusScore,
    threshold: config.blastRadiusThreshold,
    hasDestructiveDdl: analysis.hasDestructiveDdl,
    hasIamWildcard: analysis.hasIamWildcard,
    oooOwnerRatioPct: analysis.oooOwnerRatioPct,
    protectedEngineerNames: analysis.protectedEngineers.map((e) => e.name),
    activeLease,
    nowEpoch,
    topFindings: analysis.findings,
  });

  const evaluationId = crypto.randomBytes(6).toString("hex");
  const evaluatedAtIso = new Date().toISOString();
  const pendingAuditKey = {
    pk: `AUDIT#${repo}`,
    sk: `${evaluatedAtIso}#${evaluationId}`,
  };

  let snsMessageId: string | null = null;
  if (policyResult.decision === "DENY" && analysis.blastRadiusScore >= 60) {
    const alert = await deps.notifier.publishEscalation(
      `[FrostGate BLOCKED] ${repo}#${prNumber} (Risk ${analysis.blastRadiusScore}/100)`,
      `${policyResult.plainEnglishVerdict}\n${policyResult.plainEnglishSummary}`,
      {
        repo,
        prNumber,
        headSha: effectiveHeadSha,
        blastRadiusScore: analysis.blastRadiusScore,
        awsRequestId: options.awsRequestId,
      }
    );
    snsMessageId = alert.messageId;
  }

  const evaluation: EvaluationResult = {
    evaluationId,
    repo,
    prNumber,
    prTitle: prCtx.prTitle,
    prUrl: prCtx.prUrl,
    prAuthor: prCtx.prAuthor,
    headSha: effectiveHeadSha,
    decision: policyResult.decision,
    plainEnglishVerdict: policyResult.plainEnglishVerdict,
    plainEnglishSummary: policyResult.plainEnglishSummary,
    blastRadiusScore: analysis.blastRadiusScore,
    threshold: config.blastRadiusThreshold,
    freezeActive: config.freezeActive,
    freezeWindowLabel: config.windowLabel,
    hasDestructiveDdl: analysis.hasDestructiveDdl,
    hasIamWildcard: analysis.hasIamWildcard,
    oooOwnerRatioPct: analysis.oooOwnerRatioPct,
    protectedEngineers: analysis.protectedEngineers,
    onCallEngineers: analysis.onCallEngineers,
    scoreBreakdown: analysis.scoreBreakdown,
    findings: analysis.findings,
    rollbackRunbook: analysis.rollbackRunbook,
    cedar: policyResult.cedar,
    breakGlassStatus: policyResult.breakGlassStatus,
    activeLease,
    filesAnalyzed: analysis.filesAnalyzed,
    githubCommentUrl: null,
    snsMessageId,
    auditKey: pendingAuditKey,
    awsRequestId: options.awsRequestId,
    evaluatedAtIso,
    latencyMs: Math.round((performance.now() - started) * 10) / 10,
  };

  if (options.postComment && deps.githubToken && isAllowedRepo) {
    try {
      const comment = await postPrComment(repo, prNumber, formatPrComment(evaluation), deps.githubToken);
      if (comment) evaluation.githubCommentUrl = comment.commentUrl;
    } catch (err) {
      logStructured("WARN", "github_comment_failed", {
        repo,
        prNumber,
        error: err instanceof Error ? err.message : "unknown",
        awsRequestId: options.awsRequestId,
      });
    }
  } else if (options.postComment && !isAllowedRepo) {
    logStructured("WARN", "github_comment_blocked_allowlist", {
      repo,
      prNumber,
      allowedRepo,
      awsRequestId: options.awsRequestId,
    });
  }

  const auditKey = await deps.store.appendAuditRecord(evaluation);
  evaluation.auditKey = auditKey;

  logStructured("INFO", "pr_evaluated", {
    repo,
    prNumber,
    headSha: effectiveHeadSha,
    decision: evaluation.decision,
    blastRadiusScore: evaluation.blastRadiusScore,
    policies: evaluation.cedar.determiningPolicies,
    breakGlassStatus: evaluation.breakGlassStatus,
    githubCommentPosted: Boolean(evaluation.githubCommentUrl),
    awsRequestId: options.awsRequestId,
    latencyMs: evaluation.latencyMs,
  });

  return evaluation;
}

export async function handleHttpRequest(
  req: HttpRequestInput,
  deps: FrostGateRuntimeDeps
): Promise<HttpResponseOutput> {
  const method = req.method.toUpperCase();
  const normalizedPath = req.path.replace(/\/+$/, "") || "/";

  if (method === "OPTIONS") {
    return jsonResponse(204, {});
  }

  try {
    if (method === "GET" && normalizedPath === "/health") {
      return jsonResponse(200, {
        status: "ok",
        service: "frostgate-api",
        region: deps.region,
        storeMode: deps.store.mode,
        tableName: deps.store.tableName,
        snsTopicConfigured: Boolean(deps.notifier.topicArn),
        githubTokenConfigured: Boolean(deps.githubToken),
        allowedGithubRepo: deps.allowedGithubRepo || DEFAULT_DEMO_REPO,
        webhookSecretConfigured: Boolean(deps.githubWebhookSecret),
        awsRequestId: req.awsRequestId,
        timestampIso: new Date().toISOString(),
      });
    }

    if (method === "GET" && normalizedPath === "/config") {
      const repo = req.query.repo || DEFAULT_DEMO_REPO;
      const config = await deps.store.getFreezeConfig(repo);
      return jsonResponse(200, { config, awsRequestId: req.awsRequestId });
    }

    if (method === "PUT" && normalizedPath === "/config") {
      const parsed = FreezeConfigSchema.parse(parseJsonBody(req.rawBody));
      const saved = await deps.store.putFreezeConfig(parsed);
      logStructured("INFO", "config_updated", {
        repo: saved.repo,
        freezeActive: saved.freezeActive,
        threshold: saved.blastRadiusThreshold,
        awsRequestId: req.awsRequestId,
      });
      return jsonResponse(200, { config: saved, awsRequestId: req.awsRequestId });
    }

    if (method === "POST" && normalizedPath === "/config/reset") {
      const body = RevokeLeaseRequestSchema.partial().parse(parseJsonBody(req.rawBody));
      const repo = body.repo || DEFAULT_DEMO_REPO;
      const defaultConfig = buildDefaultFreezeConfig(repo);
      const saved = await deps.store.putFreezeConfig(defaultConfig);
      await deps.store.revokeLease(repo);
      logStructured("INFO", "config_reset", { repo, awsRequestId: req.awsRequestId });
      return jsonResponse(200, { config: saved, reset: true, awsRequestId: req.awsRequestId });
    }

    if (method === "POST" && normalizedPath === "/evaluate") {
      const body = EvaluateRequestSchema.parse(parseJsonBody(req.rawBody));
      let repo = body.repo;
      let prNumber = body.prNumber;
      if (body.prUrl) {
        const parsedUrl = parseGitHubPrUrl(body.prUrl);
        if (!parsedUrl) {
          return jsonResponse(422, {
            error: "Invalid GitHub PR URL. Expected https://github.com/<owner>/<repo>/pull/<number>.",
            awsRequestId: req.awsRequestId,
          });
        }
        repo = parsedUrl.repo;
        prNumber = parsedUrl.prNumber;
      }
      const evaluation = await runEvaluation(deps, repo!, prNumber!, {
        postComment: body.postComment,
        overrideHeadSha: body.overrideHeadSha,
        awsRequestId: req.awsRequestId,
      });
      return jsonResponse(200, evaluation);
    }

    if (method === "GET" && normalizedPath === "/lease") {
      const repo = req.query.repo || DEFAULT_DEMO_REPO;
      const lease = await deps.store.getActiveLease(repo);
      return jsonResponse(200, {
        repo,
        activeLease: lease,
        nowEpoch: Math.floor(Date.now() / 1000),
        awsRequestId: req.awsRequestId,
      });
    }

    if (method === "POST" && normalizedPath === "/lease/acquire") {
      const body = AcquireLeaseRequestSchema.parse(parseJsonBody(req.rawBody));
      const attempt = await deps.store.acquireBreakGlassLease({
        ...body,
        awsRequestId: req.awsRequestId,
      });

      if (!attempt.acquired) {
        logStructured("WARN", "lease_conflict", {
          repo: body.repo,
          prNumber: body.prNumber,
          errorCode: attempt.errorCode,
          existingHolder: attempt.conflict?.holder,
          awsRequestId: req.awsRequestId,
        });
        return jsonResponse(409, {
          acquired: false,
          errorCode: attempt.errorCode,
          message: "Break-glass lock already held for this repository during the holiday freeze.",
          conflict: attempt.conflict,
          latencyMs: attempt.latencyMs,
          awsRequestId: req.awsRequestId,
        });
      }

      const alert = await deps.notifier.publishEscalation(
        `[FrostGate BREAK-GLASS] ${body.incidentId} on ${body.repo}#${body.prNumber}`,
        `Emergency single-use lease granted to ${body.holder} (approved by ${body.approver}) for commit ${body.headSha.slice(0, 8)}. Auto-expires in ${body.ttlMinutes} min via DynamoDB TTL.\nReason: ${body.reason}`,
        {
          repo: body.repo,
          prNumber: body.prNumber,
          headSha: body.headSha,
          incidentId: body.incidentId,
          ttlEpoch: attempt.lease?.ttlEpoch ?? 0,
          awsRequestId: req.awsRequestId,
        }
      );

      if (attempt.lease && alert.messageId) {
        attempt.lease.snsMessageId = alert.messageId;
      }

      logStructured("INFO", "lease_acquired", {
        repo: body.repo,
        prNumber: body.prNumber,
        headSha: body.headSha,
        incidentId: body.incidentId,
        ttlEpoch: attempt.lease?.ttlEpoch,
        snsMessageId: alert.messageId,
        awsRequestId: req.awsRequestId,
      });

      return jsonResponse(200, {
        acquired: true,
        lease: attempt.lease,
        sns: alert,
        latencyMs: attempt.latencyMs,
        awsRequestId: req.awsRequestId,
      });
    }

    if (method === "POST" && normalizedPath === "/lease/revoke") {
      const body = RevokeLeaseRequestSchema.parse(parseJsonBody(req.rawBody));
      await deps.store.revokeLease(body.repo);
      logStructured("INFO", "lease_revoked", { repo: body.repo, awsRequestId: req.awsRequestId });
      return jsonResponse(200, {
        revoked: true,
        repo: body.repo,
        awsRequestId: req.awsRequestId,
      });
    }

    if (method === "POST" && normalizedPath === "/lease/race-test") {
      const body = RaceTestRequestSchema.parse(parseJsonBody(req.rawBody));
      const race = await deps.store.runConcurrentLeaseRace(
        body.repo,
        body.prNumber,
        body.headSha,
        req.awsRequestId
      );
      logStructured("INFO", "lease_race_verified", {
        repo: body.repo,
        raceId: race.raceId,
        winnerCount: race.winnerCount,
        conflictCount: race.conflictCount,
        invariantHeld: race.invariantHeld,
        awsRequestId: req.awsRequestId,
      });
      return jsonResponse(200, { ...race, awsRequestId: req.awsRequestId });
    }

    if (method === "GET" && normalizedPath === "/audit") {
      const repo = req.query.repo || DEFAULT_DEMO_REPO;
      const limitRaw = req.query.limit ? Number(req.query.limit) : 25;
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.trunc(limitRaw)), 50) : 25;
      const records = await deps.store.listAuditRecords(repo, limit);
      return jsonResponse(200, {
        repo,
        count: records.length,
        records,
        tableName: deps.store.tableName,
        awsRequestId: req.awsRequestId,
      });
    }

    if (method === "POST" && normalizedPath === "/webhooks/github") {
      const sig = getHeader(req.headers, "x-hub-signature-256");
      const verify = verifyGithubSignature(req.rawBody, sig, deps.githubWebhookSecret);
      if (!verify.valid) {
        logStructured("WARN", "webhook_signature_rejected", {
          reason: verify.reason,
          awsRequestId: req.awsRequestId,
        });
        return jsonResponse(401, {
          error: "Invalid GitHub webhook signature.",
          reason: verify.reason,
          awsRequestId: req.awsRequestId,
        });
      }

      const deliveryId = getHeader(req.headers, "x-github-delivery");
      if (deliveryId) {
        const claimed = await deps.store.claimWebhookDelivery(deliveryId);
        if (!claimed) {
          logStructured("INFO", "webhook_idempotent_replay", {
            deliveryId,
            awsRequestId: req.awsRequestId,
          });
          return jsonResponse(200, {
            idempotentReplay: true,
            deliveryId,
            message: "Duplicate GitHub delivery ignored safely.",
            awsRequestId: req.awsRequestId,
          });
        }
      }

      const eventName = getHeader(req.headers, "x-github-event") || "";
      const payload = parseJsonBody(req.rawBody) as {
        zen?: string;
        action?: string;
        number?: number;
        repository?: { full_name?: string };
        pull_request?: { number?: number };
      };

      if (eventName === "ping") {
        logStructured("INFO", "webhook_ping", {
          deliveryId: deliveryId ?? null,
          awsRequestId: req.awsRequestId,
        });
        return jsonResponse(200, {
          pong: true,
          zen: payload.zen ?? "ok",
          awsRequestId: req.awsRequestId,
        });
      }

      if (eventName !== "pull_request" || !["opened", "synchronize", "reopened"].includes(payload.action || "")) {
        return jsonResponse(200, {
          ignored: true,
          eventName,
          action: payload.action ?? null,
          awsRequestId: req.awsRequestId,
        });
      }

      const repo = payload.repository?.full_name;
      const prNumber = payload.pull_request?.number ?? payload.number;
      if (!repo || !prNumber) {
        return jsonResponse(422, {
          error: "Webhook payload missing repository.full_name or pull_request.number.",
          awsRequestId: req.awsRequestId,
        });
      }

      const evaluation = await runEvaluation(deps, repo, prNumber, {
        postComment: true,
        awsRequestId: req.awsRequestId,
      });
      return jsonResponse(200, {
        idempotentReplay: false,
        deliveryId: deliveryId ?? null,
        evaluation,
      });
    }

    return jsonResponse(404, {
      error: `Route not found: ${method} ${normalizedPath}`,
      awsRequestId: req.awsRequestId,
    });
  } catch (err) {
    if (err instanceof ZodError) {
      return jsonResponse(422, {
        error: "Validation failed",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        awsRequestId: req.awsRequestId,
      });
    }
    if (err instanceof SyntaxError) {
      return jsonResponse(400, {
        error: "Malformed JSON request body",
        awsRequestId: req.awsRequestId,
      });
    }
    const message = err instanceof Error ? err.message : "Internal server error";
    logStructured("ERROR", "unhandled_error", {
      path: normalizedPath,
      method,
      error: message,
      awsRequestId: req.awsRequestId,
    });
    return jsonResponse(500, {
      error: message.includes("GitHub") ? message : "Internal server error",
      awsRequestId: req.awsRequestId,
    });
  }
}
