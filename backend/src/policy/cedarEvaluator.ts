import fs from "node:fs";
import path from "node:path";
import * as cedar from "@cedar-policy/cedar-wasm/nodejs";
import type { AstFinding, BreakGlassLease, CedarTrace } from "../types.js";

function resolvePolicyPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "policies/holiday_freeze.cedar"),
    path.resolve(process.cwd(), "backend/policies/holiday_freeze.cedar"),
    "/var/task/policies/holiday_freeze.cedar",
  ];
  if (typeof __dirname === "string") {
    candidates.unshift(
      path.resolve(__dirname, "./policies/holiday_freeze.cedar"),
      path.resolve(__dirname, "../../policies/holiday_freeze.cedar")
    );
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Could not locate holiday_freeze.cedar. Checked: ${candidates.join(", ")}`);
}

let cachedPolicyText: string | null = null;
let cachedPolicyIdMap: Record<string, string> | null = null;

export function getHolidayFreezePolicySource(): string {
  if (cachedPolicyText !== null) return cachedPolicyText;
  cachedPolicyText = fs.readFileSync(resolvePolicyPath(), "utf8");
  return cachedPolicyText;
}

function getPolicyIdMap(policyText: string): Record<string, string> {
  if (cachedPolicyIdMap !== null) return cachedPolicyIdMap;
  const map: Record<string, string> = {};
  const parts = cedar.policySetTextToParts(policyText);
  if (parts.type === "success") {
    parts.policies.forEach((pText, idx) => {
      const idMatch = /@id\("([^"]+)"\)/.exec(pText);
      if (idMatch?.[1]) {
        map[`policy${idx}`] = idMatch[1];
      }
    });
  }
  cachedPolicyIdMap = map;
  return map;
}

export interface CedarEvaluationInput {
  repo: string;
  prNumber: number;
  prAuthor: string;
  headSha: string;
  freezeActive: boolean;
  freezeWindowLabel: string;
  blastRadiusScore: number;
  threshold: number;
  hasDestructiveDdl: boolean;
  hasIamWildcard: boolean;
  oooOwnerRatioPct: number;
  protectedEngineerNames: string[];
  activeLease: BreakGlassLease | null;
  nowEpoch: number;
  topFindings: AstFinding[];
}

export interface CedarEvaluationOutput {
  decision: "ALLOW" | "DENY";
  breakGlassStatus: "NONE" | "VALID_ACTIVE" | "SHA_MISMATCH" | "PR_MISMATCH" | "EXPIRED";
  plainEnglishVerdict: string;
  plainEnglishSummary: string;
  cedar: CedarTrace;
}

function classifyLease(
  lease: BreakGlassLease | null,
  repo: string,
  prNumber: number,
  headSha: string,
  nowEpoch: number
): CedarEvaluationOutput["breakGlassStatus"] {
  if (!lease) return "NONE";
  if (nowEpoch >= lease.expiresAtEpoch) return "EXPIRED";
  if (lease.repo !== repo || lease.prNumber !== prNumber) return "PR_MISMATCH";
  if (lease.headSha.toLowerCase() !== headSha.toLowerCase()) return "SHA_MISMATCH";
  return "VALID_ACTIVE";
}

function buildHumanSummary(
  decision: "ALLOW" | "DENY",
  input: CedarEvaluationInput,
  leaseStatus: CedarEvaluationOutput["breakGlassStatus"]
): { verdict: string; summary: string } {
  const leadFinding = [...input.topFindings]
    .filter((f) => f.category !== "HOLIDAY_OOO_EXPOSURE")
    .sort((a, b) => b.points - a.points)[0];
  const protectedLabel =
    input.protectedEngineerNames.length > 0
      ? `${input.protectedEngineerNames.slice(0, 2).join(" and ")} stay undisturbed on winter break`
      : "your holiday on-call rotation stays protected";

  if (!input.freezeActive) {
    return {
      verdict: "Allowed — Freeze Window Inactive",
      summary: `No holiday code freeze is active for ${input.repo}. Standard branch checks apply (Blast Radius ${input.blastRadiusScore}/100).`,
    };
  }

  if (decision === "ALLOW" && leaseStatus === "VALID_ACTIVE" && input.activeLease) {
    const minsLeft = Math.max(1, Math.ceil((input.activeLease.expiresAtEpoch - input.nowEpoch) / 60));
    return {
      verdict: "Allowed via Break-Glass Lease",
      summary: `Emergency lease ${input.activeLease.incidentId} approved by ${input.activeLease.approver} matches commit ${input.headSha.slice(0, 8)} and auto-locks back in ~${minsLeft} min.`,
    };
  }

  if (decision === "ALLOW") {
    return {
      verdict: "Allowed — Low Holiday Risk",
      summary: `Blast Radius ${input.blastRadiusScore}/100 is below the freeze threshold (${input.threshold}) with no destructive database or IAM changes. Safe to merge during ${input.freezeWindowLabel}.`,
    };
  }

  if (leaseStatus === "SHA_MISMATCH" && input.activeLease) {
    return {
      verdict: "Blocked — New Commit Invalidated Lease",
      summary: `Break-glass lease ${input.activeLease.incidentId} was scoped to commit ${input.activeLease.headSha.slice(0, 8)}, not ${input.headSha.slice(0, 8)}. Re-request emergency approval for the new code.`,
    };
  }

  if (leadFinding) {
    return {
      verdict: `Blocked — ${leadFinding.severity === "CRITICAL" ? "Critical Risk" : "High Blast Radius"} During Winter Freeze`,
      summary: `${leadFinding.summary} Blocked so ${protectedLabel}.`,
    };
  }

  return {
    verdict: "Blocked — Exceeds Winter Freeze Threshold",
    summary: `Blast Radius ${input.blastRadiusScore}/100 meets or exceeds the freeze limit (${input.threshold}). Wait until ${input.freezeWindowLabel} ends or request a single-use Break-Glass Lease.`,
  };
}

export function evaluateHolidayFreezePolicy(input: CedarEvaluationInput): CedarEvaluationOutput {
  const staticPolicies = getHolidayFreezePolicySource();
  const idMap = getPolicyIdMap(staticPolicies);
  const leaseStatus = classifyLease(input.activeLease, input.repo, input.prNumber, input.headSha, input.nowEpoch);

  const breakGlassValid = leaseStatus === "VALID_ACTIVE";
  const breakGlassShaMismatch = leaseStatus === "SHA_MISMATCH";

  const context: Record<string, string | number | boolean> = {
    freeze_active: input.freezeActive,
    blast_radius: input.blastRadiusScore,
    threshold: input.threshold,
    has_destructive_ddl: input.hasDestructiveDdl,
    has_iam_wildcard: input.hasIamWildcard,
    ooo_owner_ratio_pct: input.oooOwnerRatioPct,
    break_glass_valid: breakGlassValid,
    break_glass_sha_mismatch: breakGlassShaMismatch,
    pr_repo: input.repo,
    pr_number: input.prNumber,
    pr_sha: input.headSha.toLowerCase(),
    now_epoch: input.nowEpoch,
    lease_repo: input.activeLease?.repo ?? "",
    lease_pr: input.activeLease?.prNumber ?? 0,
    lease_sha: input.activeLease?.headSha.toLowerCase() ?? "",
    lease_expires_at_epoch: input.activeLease?.expiresAtEpoch ?? 0,
  };

  const authResult = cedar.isAuthorized({
    principal: { type: "User", id: input.prAuthor || "developer" },
    action: { type: "Action", id: "MergePullRequest" },
    resource: { type: "PullRequest", id: `${input.repo}#${input.prNumber}` },
    context,
    entities: [],
    policies: { staticPolicies },
  });

  if (authResult.type !== "success") {
    const errors = authResult.errors.map((e) => e.message);
    return {
      decision: "DENY",
      breakGlassStatus: leaseStatus,
      plainEnglishVerdict: "Blocked — Policy Evaluation Error (Fail Closed)",
      plainEnglishSummary: "FrostGate failed closed because the AWS Cedar policy engine returned an error.",
      cedar: {
        decision: "DENY",
        determiningPolicies: [],
        reasons: [],
        errors,
        policySource: staticPolicies,
        contextEvaluated: context,
      },
    };
  }

  const rawDecision = authResult.response.decision === "allow" ? "ALLOW" : "DENY";
  const mappedReasons = authResult.response.diagnostics.reason.map((rawId) => idMap[rawId] ?? rawId);
  const errors = authResult.response.diagnostics.errors.map((e) => `${e.policyId}: ${e.error.message}`);
  const human = buildHumanSummary(rawDecision, input, leaseStatus);

  return {
    decision: rawDecision,
    breakGlassStatus: leaseStatus,
    plainEnglishVerdict: human.verdict,
    plainEnglishSummary: human.summary,
    cedar: {
      decision: rawDecision,
      determiningPolicies: mappedReasons,
      reasons: mappedReasons,
      errors,
      policySource: staticPolicies,
      contextEvaluated: context,
    },
  };
}
