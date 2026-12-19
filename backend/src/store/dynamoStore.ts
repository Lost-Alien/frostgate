import crypto from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  DeleteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { BreakGlassLease, EvaluationResult, FreezeConfig } from "../types.js";

export interface LeaseAcquisitionResult {
  acquired: boolean;
  lease: BreakGlassLease | null;
  conflict: BreakGlassLease | null;
  errorCode: string | null;
  latencyMs: number;
  awsRequestId?: string;
}

export interface RaceContenderResult {
  contender: string;
  statusCode: 200 | 409;
  acquired: boolean;
  errorCode: string | null;
  latencyMs: number;
  ttlEpoch: number | null;
  pk: string;
  awsRequestId: string;
}

export interface RaceTestResult {
  raceId: string;
  repo: string;
  prNumber: number;
  headSha: string;
  pk: string;
  contenders: RaceContenderResult[];
  winnerCount: number;
  conflictCount: number;
  invariantHeld: boolean;
  ttlCleanupEpoch: number;
  executedAtIso: string;
}

export interface FrostGateStore {
  readonly mode: "dynamodb" | "memory";
  readonly tableName: string;
  getFreezeConfig(repo: string): Promise<FreezeConfig>;
  putFreezeConfig(config: FreezeConfig): Promise<FreezeConfig>;
  getActiveLease(repo: string, nowEpoch?: number): Promise<BreakGlassLease | null>;
  acquireBreakGlassLease(
    input: {
      repo: string;
      prNumber: number;
      headSha: string;
      holder: string;
      approver: string;
      incidentId: string;
      reason: string;
      ttlMinutes: number;
      snsMessageId?: string;
      awsRequestId?: string;
    },
    overridePk?: string,
    overrideTtlSeconds?: number
  ): Promise<LeaseAcquisitionResult>;
  revokeLease(repo: string): Promise<void>;
  runConcurrentLeaseRace(
    repo: string,
    prNumber: number,
    headSha: string,
    awsRequestId?: string
  ): Promise<RaceTestResult>;
  appendAuditRecord(evaluation: EvaluationResult): Promise<{ pk: string; sk: string }>;
  listAuditRecords(repo?: string, limit?: number): Promise<EvaluationResult[]>;
  claimWebhookDelivery(deliveryId: string, nowEpoch?: number): Promise<boolean>;
}

export function buildDefaultFreezeConfig(repo: string): FreezeConfig {
  return {
    repo,
    freezeActive: true,
    windowLabel: "Dec 18 – Jan 2",
    startsAtIso: "2026-12-18T00:00:00+05:30",
    endsAtIso: "2027-01-02T23:59:59+05:30",
    blastRadiusThreshold: 40,
    roster: [
      {
        id: "ananya",
        name: "Ananya Verma",
        role: "Staff Billing Engineer",
        status: "WINTER_OOO",
        ownsPaths: ["src/payments/**", "migrations/**"],
        oooWindow: "Dec 19 – Jan 1",
      },
      {
        id: "kabir",
        name: "Kabir Nair",
        role: "Database Reliability Lead",
        status: "WINTER_OOO",
        ownsPaths: ["migrations/**", "infra/**"],
        oooWindow: "Dec 20 – Jan 2",
      },
      {
        id: "meera",
        name: "Meera Kulkarni",
        role: "Checkout Security Owner",
        status: "WINTER_OOO",
        ownsPaths: ["src/payments/**", "src/auth/**", "infra/iam*"],
        oooWindow: "Dec 18 – Dec 31",
      },
      {
        id: "arjun",
        name: "Arjun Deshmukh",
        role: "Worker Platform Lead",
        status: "WINTER_OOO",
        ownsPaths: ["worker/**"],
        oooWindow: "Dec 19 – Jan 2",
      },
      {
        id: "rohan",
        name: "Rohan Mehta",
        role: "Holiday Skeleton On-Call",
        status: "ON_CALL",
        ownsPaths: ["src/ui/**", "docs/**"],
      },
    ],
    updatedAtIso: new Date().toISOString(),
  };
}

function isConditionalCheckFailed(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; Code?: string; __type?: string };
  return (
    e.name === "ConditionalCheckFailedException" ||
    e.Code === "ConditionalCheckFailedException" ||
    Boolean(e.__type && e.__type.includes("ConditionalCheckFailedException"))
  );
}

export class DynamoFrostGateStore implements FrostGateStore {
  public readonly mode = "dynamodb" as const;
  public readonly tableName: string;
  private readonly doc: DynamoDBDocumentClient;

  constructor(tableName: string, region: string) {
    this.tableName = tableName;
    const raw = new DynamoDBClient({ region });
    this.doc = DynamoDBDocumentClient.from(raw, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async getFreezeConfig(repo: string): Promise<FreezeConfig> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `CONFIG#${repo}`, sk: "FREEZE" },
      })
    );
    if (res.Item && res.Item.config) {
      return res.Item.config as FreezeConfig;
    }
    return buildDefaultFreezeConfig(repo);
  }

  async putFreezeConfig(config: FreezeConfig): Promise<FreezeConfig> {
    const saved: FreezeConfig = {
      ...config,
      updatedAtIso: new Date().toISOString(),
    };
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          pk: `CONFIG#${saved.repo}`,
          sk: "FREEZE",
          entityType: "FREEZE_CONFIG",
          config: saved,
          updatedAtIso: saved.updatedAtIso,
        },
      })
    );
    return saved;
  }

  async getActiveLease(repo: string, nowEpoch = Math.floor(Date.now() / 1000)): Promise<BreakGlassLease | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `LEASE#${repo}`, sk: "ACTIVE" },
        ConsistentRead: true,
      })
    );
    if (!res.Item) return null;
    const lease = res.Item.lease as BreakGlassLease | undefined;
    if (!lease) return null;
    if (nowEpoch >= lease.expiresAtEpoch) return null;
    return lease;
  }

  async acquireBreakGlassLease(
    input: {
      repo: string;
      prNumber: number;
      headSha: string;
      holder: string;
      approver: string;
      incidentId: string;
      reason: string;
      ttlMinutes: number;
      snsMessageId?: string;
      awsRequestId?: string;
    },
    overridePk?: string,
    overrideTtlSeconds?: number
  ): Promise<LeaseAcquisitionResult> {
    const started = performance.now();
    const nowEpoch = Math.floor(Date.now() / 1000);
    const expiresAtEpoch = nowEpoch + (overrideTtlSeconds ?? input.ttlMinutes * 60);
    const pk = overridePk ?? `LEASE#${input.repo}`;
    const sk = "ACTIVE";

    const lease: BreakGlassLease = {
      repo: input.repo,
      prNumber: input.prNumber,
      headSha: input.headSha.toLowerCase(),
      holder: input.holder,
      approver: input.approver,
      incidentId: input.incidentId,
      reason: input.reason,
      issuedAtIso: new Date(nowEpoch * 1000).toISOString(),
      issuedAtEpoch: nowEpoch,
      expiresAtEpoch,
      ttlEpoch: expiresAtEpoch,
      ttlMinutes: input.ttlMinutes,
      snsMessageId: input.snsMessageId,
      awsRequestId: input.awsRequestId,
      pk,
      sk,
    };

    try {
      const cmd = new PutCommand({
        TableName: this.tableName,
        Item: {
          pk,
          sk,
          entityType: overridePk ? "RACE_TEST_LEASE" : "BREAK_GLASS_LEASE",
          expires_at_epoch: expiresAtEpoch,
          ttl_epoch: expiresAtEpoch,
          lease,
        },
        ConditionExpression: "attribute_not_exists(pk) OR expires_at_epoch < :now",
        ExpressionAttributeValues: {
          ":now": nowEpoch,
        },
      });
      const resp = await this.doc.send(cmd);
      return {
        acquired: true,
        lease,
        conflict: null,
        errorCode: null,
        latencyMs: Math.round((performance.now() - started) * 10) / 10,
        awsRequestId: resp.$metadata.requestId,
      };
    } catch (err) {
      const latencyMs = Math.round((performance.now() - started) * 10) / 10;
      if (isConditionalCheckFailed(err)) {
        const conflictReqId = (err as { $metadata?: { requestId?: string } })?.$metadata?.requestId;
        const existing = await this.doc.send(
          new GetCommand({
            TableName: this.tableName,
            Key: { pk, sk },
            ConsistentRead: true,
          })
        );
        return {
          acquired: false,
          lease: null,
          conflict: (existing.Item?.lease as BreakGlassLease | undefined) ?? null,
          errorCode: "ConditionalCheckFailedException",
          latencyMs,
          awsRequestId: conflictReqId ?? existing.$metadata.requestId,
        };
      }
      throw err;
    }
  }

  async revokeLease(repo: string): Promise<void> {
    await this.doc.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: { pk: `LEASE#${repo}`, sk: "ACTIVE" },
      })
    );
  }

  async runConcurrentLeaseRace(
    repo: string,
    prNumber: number,
    headSha: string,
    awsRequestId = "local"
  ): Promise<RaceTestResult> {
    const raceId = crypto.randomBytes(4).toString("hex");
    const pk = `LEASE#RACE#${repo}#${raceId}`;
    const ttlSeconds = 300; // Auto-cleaned by DynamoDB TTL in 5 minutes
    const baseInput = {
      repo,
      prNumber,
      headSha,
      approver: "Automated-Race-Verifier",
      incidentId: `RACE-${raceId.toUpperCase()}`,
      reason: "Concurrent DynamoDB conditional-write mutex verification test",
      ttlMinutes: 5,
      awsRequestId,
    };

    const [resA, resB] = await Promise.all([
      this.acquireBreakGlassLease({ ...baseInput, holder: "oncall-engineer-A" }, pk, ttlSeconds),
      this.acquireBreakGlassLease({ ...baseInput, holder: "oncall-engineer-B" }, pk, ttlSeconds),
    ]);

    const contenders: RaceContenderResult[] = [
      {
        contender: "oncall-engineer-A",
        statusCode: resA.acquired ? 200 : 409,
        acquired: resA.acquired,
        errorCode: resA.errorCode,
        latencyMs: resA.latencyMs,
        ttlEpoch: resA.lease?.ttlEpoch ?? resA.conflict?.ttlEpoch ?? null,
        pk,
        awsRequestId: resA.awsRequestId ?? awsRequestId,
      },
      {
        contender: "oncall-engineer-B",
        statusCode: resB.acquired ? 200 : 409,
        acquired: resB.acquired,
        errorCode: resB.errorCode,
        latencyMs: resB.latencyMs,
        ttlEpoch: resB.lease?.ttlEpoch ?? resB.conflict?.ttlEpoch ?? null,
        pk,
        awsRequestId: resB.awsRequestId ?? awsRequestId,
      },
    ];

    const winnerCount = contenders.filter((c) => c.acquired).length;
    const conflictCount = contenders.filter((c) => c.statusCode === 409).length;

    return {
      raceId,
      repo,
      prNumber,
      headSha: headSha.toLowerCase(),
      pk,
      contenders,
      winnerCount,
      conflictCount,
      invariantHeld: winnerCount === 1 && conflictCount === 1,
      ttlCleanupEpoch: Math.floor(Date.now() / 1000) + ttlSeconds,
      executedAtIso: new Date().toISOString(),
    };
  }

  async appendAuditRecord(evaluation: EvaluationResult): Promise<{ pk: string; sk: string }> {
    const pk = `AUDIT#${evaluation.repo}`;
    const sk = `${evaluation.evaluatedAtIso}#${evaluation.evaluationId}`;
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          pk,
          sk,
          entityType: "AUDIT_RECORD",
          decision: evaluation.decision,
          prNumber: evaluation.prNumber,
          blastRadiusScore: evaluation.blastRadiusScore,
          evaluation,
        },
        ConditionExpression: "attribute_not_exists(pk) AND attribute_not_exists(sk)",
      })
    );
    return { pk, sk };
  }

  async listAuditRecords(repo = "Lost-Alien/frostgate-holiday-shop", limit = 25): Promise<EvaluationResult[]> {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: {
          ":pk": `AUDIT#${repo}`,
        },
        ScanIndexForward: false,
        Limit: safeLimit,
      })
    );
    return (res.Items ?? [])
      .map((item) => item.evaluation as EvaluationResult | undefined)
      .filter((x): x is EvaluationResult => Boolean(x));
  }

  async claimWebhookDelivery(deliveryId: string, nowEpoch = Math.floor(Date.now() / 1000)): Promise<boolean> {
    try {
      await this.doc.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            pk: `DELIVERY#${deliveryId}`,
            sk: "GITHUB",
            entityType: "WEBHOOK_DELIVERY",
            claimed_at_epoch: nowEpoch,
            ttl_epoch: nowEpoch + 86_400, // 24 hours
          },
          ConditionExpression: "attribute_not_exists(pk)",
        })
      );
      return true;
    } catch (err) {
      if (isConditionalCheckFailed(err)) {
        return false;
      }
      throw err;
    }
  }
}

/**
 * Strictly for offline unit tests and local dev without AWS credentials.
 * Replicates DynamoDB ConditionalCheckFailedException semantics atomically.
 */
export class InMemoryFrostGateStore implements FrostGateStore {
  public readonly mode = "memory" as const;
  public readonly tableName = "InMemoryFrostGateTable";
  private readonly configs = new Map<string, FreezeConfig>();
  private readonly leases = new Map<string, { expires_at_epoch: number; lease: BreakGlassLease }>();
  private readonly audits = new Map<string, EvaluationResult>();
  private readonly deliveries = new Map<string, number>();

  async getFreezeConfig(repo: string): Promise<FreezeConfig> {
    return this.configs.get(repo) ?? buildDefaultFreezeConfig(repo);
  }

  async putFreezeConfig(config: FreezeConfig): Promise<FreezeConfig> {
    const saved = { ...config, updatedAtIso: new Date().toISOString() };
    this.configs.set(saved.repo, saved);
    return saved;
  }

  async getActiveLease(repo: string, nowEpoch = Math.floor(Date.now() / 1000)): Promise<BreakGlassLease | null> {
    const entry = this.leases.get(`LEASE#${repo}`);
    if (!entry || nowEpoch >= entry.expires_at_epoch) return null;
    return entry.lease;
  }

  async acquireBreakGlassLease(
    input: {
      repo: string;
      prNumber: number;
      headSha: string;
      holder: string;
      approver: string;
      incidentId: string;
      reason: string;
      ttlMinutes: number;
      snsMessageId?: string;
      awsRequestId?: string;
    },
    overridePk?: string,
    overrideTtlSeconds?: number
  ): Promise<LeaseAcquisitionResult> {
    const started = performance.now();
    const nowEpoch = Math.floor(Date.now() / 1000);
    const pk = overridePk ?? `LEASE#${input.repo}`;
    const existing = this.leases.get(pk);
    if (existing && existing.expires_at_epoch >= nowEpoch) {
      return {
        acquired: false,
        lease: null,
        conflict: existing.lease,
        errorCode: "ConditionalCheckFailedException",
        latencyMs: Math.round((performance.now() - started) * 10) / 10,
        awsRequestId: `mem-${crypto.randomBytes(4).toString("hex")}`,
      };
    }

    const expiresAtEpoch = nowEpoch + (overrideTtlSeconds ?? input.ttlMinutes * 60);
    const lease: BreakGlassLease = {
      repo: input.repo,
      prNumber: input.prNumber,
      headSha: input.headSha.toLowerCase(),
      holder: input.holder,
      approver: input.approver,
      incidentId: input.incidentId,
      reason: input.reason,
      issuedAtIso: new Date(nowEpoch * 1000).toISOString(),
      issuedAtEpoch: nowEpoch,
      expiresAtEpoch,
      ttlEpoch: expiresAtEpoch,
      ttlMinutes: input.ttlMinutes,
      snsMessageId: input.snsMessageId,
      awsRequestId: input.awsRequestId,
      pk,
      sk: "ACTIVE",
    };
    this.leases.set(pk, { expires_at_epoch: expiresAtEpoch, lease });
    return {
      acquired: true,
      lease,
      conflict: null,
      errorCode: null,
      latencyMs: Math.round((performance.now() - started) * 10) / 10,
      awsRequestId: `mem-${crypto.randomBytes(4).toString("hex")}`,
    };
  }

  async revokeLease(repo: string): Promise<void> {
    this.leases.delete(`LEASE#${repo}`);
  }

  async runConcurrentLeaseRace(
    repo: string,
    prNumber: number,
    headSha: string,
    awsRequestId = "mem-race"
  ): Promise<RaceTestResult> {
    const raceId = crypto.randomBytes(4).toString("hex");
    const pk = `LEASE#RACE#${repo}#${raceId}`;
    const [resA, resB] = await Promise.all([
      this.acquireBreakGlassLease(
        {
          repo,
          prNumber,
          headSha,
          holder: "oncall-engineer-A",
          approver: "Automated-Race-Verifier",
          incidentId: `RACE-${raceId.toUpperCase()}`,
          reason: "Concurrent mutex test",
          ttlMinutes: 5,
          awsRequestId,
        },
        pk,
        300
      ),
      this.acquireBreakGlassLease(
        {
          repo,
          prNumber,
          headSha,
          holder: "oncall-engineer-B",
          approver: "Automated-Race-Verifier",
          incidentId: `RACE-${raceId.toUpperCase()}`,
          reason: "Concurrent mutex test",
          ttlMinutes: 5,
          awsRequestId,
        },
        pk,
        300
      ),
    ]);

    const contenders: RaceContenderResult[] = [
      {
        contender: "oncall-engineer-A",
        statusCode: resA.acquired ? 200 : 409,
        acquired: resA.acquired,
        errorCode: resA.errorCode,
        latencyMs: resA.latencyMs,
        ttlEpoch: resA.lease?.ttlEpoch ?? resA.conflict?.ttlEpoch ?? null,
        pk,
        awsRequestId: resA.awsRequestId ?? awsRequestId,
      },
      {
        contender: "oncall-engineer-B",
        statusCode: resB.acquired ? 200 : 409,
        acquired: resB.acquired,
        errorCode: resB.errorCode,
        latencyMs: resB.latencyMs,
        ttlEpoch: resB.lease?.ttlEpoch ?? resB.conflict?.ttlEpoch ?? null,
        pk,
        awsRequestId: resB.awsRequestId ?? awsRequestId,
      },
    ];
    const winnerCount = contenders.filter((c) => c.acquired).length;
    const conflictCount = contenders.filter((c) => c.statusCode === 409).length;
    return {
      raceId,
      repo,
      prNumber,
      headSha: headSha.toLowerCase(),
      pk,
      contenders,
      winnerCount,
      conflictCount,
      invariantHeld: winnerCount === 1 && conflictCount === 1,
      ttlCleanupEpoch: Math.floor(Date.now() / 1000) + 300,
      executedAtIso: new Date().toISOString(),
    };
  }

  async appendAuditRecord(evaluation: EvaluationResult): Promise<{ pk: string; sk: string }> {
    const pk = `AUDIT#${evaluation.repo}`;
    const sk = `${evaluation.evaluatedAtIso}#${evaluation.evaluationId}`;
    const key = `${pk}||${sk}`;
    if (this.audits.has(key)) {
      const err = new Error("ConditionalCheckFailedException: audit record already exists");
      err.name = "ConditionalCheckFailedException";
      throw err;
    }
    this.audits.set(key, evaluation);
    return { pk, sk };
  }

  async listAuditRecords(repo = "Lost-Alien/frostgate-holiday-shop", limit = 25): Promise<EvaluationResult[]> {
    const prefix = `AUDIT#${repo}||`;
    return [...this.audits.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, limit)
      .map(([, v]) => v);
  }

  async claimWebhookDelivery(deliveryId: string, nowEpoch = Math.floor(Date.now() / 1000)): Promise<boolean> {
    if (this.deliveries.has(deliveryId)) return false;
    this.deliveries.set(deliveryId, nowEpoch + 86_400);
    return true;
  }
}
