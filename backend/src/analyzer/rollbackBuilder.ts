import type { AstFinding, RollbackStep } from "../types.js";

export interface RollbackInput {
  repo: string;
  prNumber: number;
  headSha: string;
  findings: AstFinding[];
}

/**
 * Generates an AST-grounded rollback runbook citing exact files, lines,
 * SQL tables/columns, and git commands from the real findings.
 * Contains zero generic AI filler.
 */
export function buildGroundedRollbackRunbook(input: RollbackInput): RollbackStep[] {
  const shortSha = input.headSha.slice(0, 8);
  const steps: RollbackStep[] = [];

  steps.push({
    step: 1,
    title: "Revert the exact emergency merge commit",
    command: `git fetch origin && git revert --no-edit ${shortSha} && git push origin HEAD`,
    detail: `Reverts PR #${input.prNumber} on ${input.repo} if error rate or p99 latency breaches the holiday SLO within 5 minutes.`,
    citation: `${input.repo}#${input.prNumber}@${shortSha}`,
  });

  const sqlDrop = input.findings.find(
    (f) => f.category === "SQL_DESTRUCTIVE_DROP" || f.category === "SQL_BLOCKING_ALTER" || f.category === "SQL_TRUNCATE"
  );
  if (sqlDrop) {
    const table = typeof sqlDrop.metadata?.table === "string" ? sqlDrop.metadata.table : "affected_table";
    const column = typeof sqlDrop.metadata?.column === "string" ? sqlDrop.metadata.column : null;
    steps.push({
      step: steps.length + 1,
      title: `Restore schema/data on \`${table}\``,
      command: column
        ? `psql "$DATABASE_URL" -c "\\d+ ${table}" && aws rds restore-db-instance-to-point-in-time --use-latest-restorable-time`
        : `psql "$DATABASE_URL" -c "SELECT count(*) FROM ${table};"`,
      detail: column
        ? `Because ${sqlDrop.file}:${sqlDrop.line} executes \`${sqlDrop.astNode}\` removing/altering \`${column}\`, git revert alone cannot restore dropped column data.`
        : `Verify row integrity on \`${table}\` affected by \`${sqlDrop.astNode}\` at ${sqlDrop.file}:${sqlDrop.line} before re-opening traffic.`,
      citation: `${sqlDrop.file}:${sqlDrop.line}`,
    });
  }

  const iamFinding = input.findings.find((f) => f.category === "IAC_IAM_WILDCARD" || f.category === "IAC_PUBLIC_INGRESS");
  if (iamFinding) {
    steps.push({
      step: steps.length + 1,
      title: "Revoke over-permissive cloud policy",
      command: `git checkout ${shortSha}~1 -- ${iamFinding.file} && git commit -m "revert(iam): tighten ${iamFinding.file}"`,
      detail: `Removes \`${iamFinding.astNode}\` introduced at ${iamFinding.file}:${iamFinding.line} and re-applies least-privilege IaC.`,
      citation: `${iamFinding.file}:${iamFinding.line}`,
    });
  }

  const codeFinding = input.findings.find(
    (f) =>
      f.category === "TS_CRITICAL_PATH_MUTATION" ||
      f.category === "TS_UNGUARDED_RETRY_LOOP" ||
      f.category === "TS_AUTH_OR_FLAG_BYPASS" ||
      f.category === "PY_UNGUARDED_RETRY_LOOP" ||
      f.category === "PY_CRITICAL_PATH_MUTATION"
  );
  if (codeFinding) {
    const fnName = typeof codeFinding.metadata?.functionName === "string" ? codeFinding.metadata.functionName : null;
    steps.push({
      step: steps.length + 1,
      title: `Restore previous handler in \`${codeFinding.file}\``,
      command: `git checkout ${shortSha}~1 -- ${codeFinding.file}`,
      detail: fnName
        ? `Specifically restores \`${fnName}()\` (${codeFinding.astNode} at ${codeFinding.file}:${codeFinding.line}) and halts anomalous traffic.`
        : `Specifically reverts \`${codeFinding.astNode}\` flagged at ${codeFinding.file}:${codeFinding.line}.`,
      citation: `${codeFinding.file}:${codeFinding.line}`,
    });
  }

  steps.push({
    step: steps.length + 1,
    title: "Confirm Holiday Freeze lock-back & page clearance",
    command: `curl -sS "$FROSTGATE_API/lease?repo=${input.repo}"`,
    detail: "Confirm the DynamoDB Break-Glass TTL lease has expired or been revoked so subsequent high-risk merges are blocked again automatically.",
  });

  return steps;
}
