import { z } from "zod";

export const FindingCategorySchema = z.enum([
  "SQL_DESTRUCTIVE_DROP",
  "SQL_BLOCKING_ALTER",
  "SQL_TRUNCATE",
  "SQL_UNGUARDED_MUTATION",
  "SQL_NON_CONCURRENT_INDEX",
  "TS_DESTRUCTIVE_DB_CALL",
  "TS_UNGUARDED_RETRY_LOOP",
  "TS_CRITICAL_PATH_MUTATION",
  "TS_AUTH_OR_FLAG_BYPASS",
  "PY_RAW_SQL_EXECUTION",
  "PY_UNGUARDED_RETRY_LOOP",
  "PY_CRITICAL_PATH_MUTATION",
  "PY_GUARD_DECORATOR_CHANGED",
  "IAC_IAM_WILDCARD",
  "IAC_PUBLIC_INGRESS",
  "IAC_PROTECTION_DISABLED",
  "HOLIDAY_OOO_EXPOSURE",
]);

export type FindingCategory = z.infer<typeof FindingCategorySchema>;

export const AstFindingSchema = z.object({
  ruleId: z.string().min(1),
  category: FindingCategorySchema,
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
  file: z.string().min(1),
  line: z.number().int().min(1),
  astNode: z.string().min(1),
  parser: z.enum([
    "typescript-ast",
    "lezer-python-ast",
    "node-sql-parser-ast",
    "json-ast",
    "yaml-ast",
    "hcl-block-parser",
    "holiday-roster-check",
  ]),
  points: z.number().int().min(0).max(100),
  summary: z.string().min(1),
  snippet: z.string().max(400),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
});

export type AstFinding = z.infer<typeof AstFindingSchema>;

export const ScoreBreakdownItemSchema = z.object({
  label: z.string().min(1),
  category: FindingCategorySchema,
  points: z.number().int().min(0).max(100),
  detail: z.string().min(1),
});

export type ScoreBreakdownItem = z.infer<typeof ScoreBreakdownItemSchema>;

export const RosterStatusSchema = z.enum(["WINTER_OOO", "ON_CALL", "BACKUP"]);
export type RosterStatus = z.infer<typeof RosterStatusSchema>;

export const RosterMemberSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().min(1).max(80),
    role: z.string().min(1).max(80),
    status: RosterStatusSchema,
    ownsPaths: z.array(z.string().min(1).max(120)).min(1),
    oooWindow: z.string().max(64).optional(),
  })
  .strict();

export type RosterMember = z.infer<typeof RosterMemberSchema>;

export const FreezeConfigSchema = z
  .object({
    repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "Expected owner/repo format"),
    freezeActive: z.boolean(),
    windowLabel: z.string().min(1).max(80),
    startsAtIso: z.string().min(1).max(64),
    endsAtIso: z.string().min(1).max(64),
    blastRadiusThreshold: z.number().int().min(1).max(100),
    roster: z.array(RosterMemberSchema).min(1).max(30),
    updatedAtIso: z.string().optional(),
  })
  .strict();

export type FreezeConfig = z.infer<typeof FreezeConfigSchema>;

export const ChangedFileSchema = z.object({
  filename: z.string().min(1),
  status: z.enum(["added", "modified", "removed", "renamed", "changed", "copied", "unchanged"]).default("modified"),
  additions: z.number().int().min(0).default(0),
  deletions: z.number().int().min(0).default(0),
  content: z.string().max(300_000).optional(),
  patch: z.string().max(100_000).optional(),
});

export type ChangedFile = z.infer<typeof ChangedFileSchema>;

export const BreakGlassLeaseSchema = z.object({
  repo: z.string().min(1),
  prNumber: z.number().int().min(1),
  headSha: z.string().min(7).max(64),
  holder: z.string().min(1).max(80),
  approver: z.string().min(1).max(80),
  incidentId: z.string().min(1).max(64),
  reason: z.string().min(5).max(500),
  issuedAtIso: z.string(),
  issuedAtEpoch: z.number().int().positive(),
  expiresAtEpoch: z.number().int().positive(),
  ttlEpoch: z.number().int().positive(),
  ttlMinutes: z.number().int().min(1).max(60),
  snsMessageId: z.string().optional(),
  awsRequestId: z.string().optional(),
  pk: z.string(),
  sk: z.string(),
});

export type BreakGlassLease = z.infer<typeof BreakGlassLeaseSchema>;

export const RollbackStepSchema = z.object({
  step: z.number().int().min(1),
  title: z.string().min(1),
  command: z.string().optional(),
  detail: z.string().min(1),
  citation: z.string().optional(),
});

export type RollbackStep = z.infer<typeof RollbackStepSchema>;

export const CedarTraceSchema = z.object({
  decision: z.enum(["ALLOW", "DENY"]),
  determiningPolicies: z.array(z.string()),
  reasons: z.array(z.string()),
  errors: z.array(z.string()),
  policySource: z.string(),
  contextEvaluated: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

export type CedarTrace = z.infer<typeof CedarTraceSchema>;

export const EvaluationResultSchema = z.object({
  evaluationId: z.string(),
  repo: z.string(),
  prNumber: z.number().int().min(1),
  prTitle: z.string(),
  prUrl: z.string(),
  prAuthor: z.string(),
  headSha: z.string(),
  decision: z.enum(["ALLOW", "DENY"]),
  plainEnglishVerdict: z.string(),
  plainEnglishSummary: z.string(),
  blastRadiusScore: z.number().int().min(0).max(100),
  threshold: z.number().int().min(1).max(100),
  freezeActive: z.boolean(),
  freezeWindowLabel: z.string(),
  hasDestructiveDdl: z.boolean(),
  hasIamWildcard: z.boolean(),
  oooOwnerRatioPct: z.number().int().min(0).max(100),
  protectedEngineers: z.array(z.object({
    name: z.string(),
    role: z.string(),
    status: RosterStatusSchema,
    oooWindow: z.string().optional(),
  })),
  onCallEngineers: z.array(z.object({
    name: z.string(),
    role: z.string(),
  })),
  scoreBreakdown: z.array(ScoreBreakdownItemSchema),
  findings: z.array(AstFindingSchema),
  rollbackRunbook: z.array(RollbackStepSchema),
  cedar: CedarTraceSchema,
  breakGlassStatus: z.enum(["NONE", "VALID_ACTIVE", "SHA_MISMATCH", "PR_MISMATCH", "EXPIRED"]),
  activeLease: BreakGlassLeaseSchema.nullable(),
  filesAnalyzed: z.number().int().min(0),
  githubCommentUrl: z.string().nullable(),
  snsMessageId: z.string().nullable(),
  auditKey: z.object({ pk: z.string(), sk: z.string() }),
  awsRequestId: z.string(),
  evaluatedAtIso: z.string(),
  latencyMs: z.number().min(0),
});

export type EvaluationResult = z.infer<typeof EvaluationResultSchema>;

export const EvaluateRequestSchema = z
  .object({
    repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/).optional(),
    prNumber: z.number().int().min(1).max(999999).optional(),
    prUrl: z.string().url().max(300).optional(),
    postComment: z.boolean().optional().default(false),
    overrideHeadSha: z.string().regex(/^[0-9a-fA-F]{7,40}$/).optional(),
  })
  .strict()
  .refine(
    (data) => Boolean(data.prUrl || (data.repo && data.prNumber)),
    { message: "Provide either prUrl or both repo and prNumber." }
  );

export const AcquireLeaseRequestSchema = z
  .object({
    repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
    prNumber: z.number().int().min(1).max(999999),
    headSha: z.string().regex(/^[0-9a-fA-F]{7,40}$/),
    holder: z.string().min(2).max(80),
    approver: z.string().min(2).max(80),
    incidentId: z.string().regex(/^[A-Za-z0-9_-]{3,40}$/, "Use format like SEV1-2041"),
    reason: z.string().min(10).max(500),
    ttlMinutes: z.number().int().min(1).max(60).default(15),
  })
  .strict();

export const RaceTestRequestSchema = z
  .object({
    repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
    prNumber: z.number().int().min(1).max(999999),
    headSha: z.string().regex(/^[0-9a-fA-F]{7,40}$/),
  })
  .strict();

export const RevokeLeaseRequestSchema = z
  .object({
    repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  })
  .strict();
