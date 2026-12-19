export type RosterStatus = "WINTER_OOO" | "ON_CALL" | "BACKUP";

export interface RosterMember {
  id: string;
  name: string;
  role: string;
  status: RosterStatus;
  ownsPaths: string[];
  oooWindow?: string;
}

export interface FreezeConfig {
  repo: string;
  freezeActive: boolean;
  windowLabel: string;
  startsAtIso: string;
  endsAtIso: string;
  blastRadiusThreshold: number;
  roster: RosterMember[];
  updatedAtIso?: string;
}

export interface AstFinding {
  ruleId: string;
  category: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  file: string;
  line: number;
  astNode: string;
  parser: string;
  points: number;
  summary: string;
  snippet: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface ScoreBreakdownItem {
  label: string;
  category: string;
  points: number;
  detail: string;
}

export interface RollbackStep {
  step: number;
  title: string;
  command?: string;
  detail: string;
  citation?: string;
}

export interface BreakGlassLease {
  repo: string;
  prNumber: number;
  headSha: string;
  holder: string;
  approver: string;
  incidentId: string;
  reason: string;
  issuedAtIso: string;
  issuedAtEpoch: number;
  expiresAtEpoch: number;
  ttlEpoch: number;
  ttlMinutes: number;
  snsMessageId?: string;
  awsRequestId?: string;
  pk: string;
  sk: string;
}

export interface CedarTrace {
  decision: "ALLOW" | "DENY";
  determiningPolicies: string[];
  reasons: string[];
  errors: string[];
  policySource: string;
  contextEvaluated: Record<string, string | number | boolean>;
}

export interface EvaluationResult {
  evaluationId: string;
  repo: string;
  prNumber: number;
  prTitle: string;
  prUrl: string;
  prAuthor: string;
  headSha: string;
  decision: "ALLOW" | "DENY";
  plainEnglishVerdict: string;
  plainEnglishSummary: string;
  blastRadiusScore: number;
  threshold: number;
  freezeActive: boolean;
  freezeWindowLabel: string;
  hasDestructiveDdl: boolean;
  hasIamWildcard: boolean;
  oooOwnerRatioPct: number;
  protectedEngineers: Array<{
    name: string;
    role: string;
    status: RosterStatus;
    oooWindow?: string;
  }>;
  onCallEngineers: Array<{
    name: string;
    role: string;
  }>;
  scoreBreakdown: ScoreBreakdownItem[];
  findings: AstFinding[];
  rollbackRunbook: RollbackStep[];
  cedar: CedarTrace;
  breakGlassStatus: "NONE" | "VALID_ACTIVE" | "SHA_MISMATCH" | "PR_MISMATCH" | "EXPIRED";
  activeLease: BreakGlassLease | null;
  filesAnalyzed: number;
  githubCommentUrl: string | null;
  snsMessageId: string | null;
  auditKey: { pk: string; sk: string };
  awsRequestId: string;
  evaluatedAtIso: string;
  latencyMs: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  region: string;
  storeMode: "dynamodb" | "memory";
  tableName: string;
  snsTopicConfigured: boolean;
  githubTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  awsRequestId: string;
  timestampIso: string;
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
  awsRequestId: string;
}
