import type { EvaluationResult } from "../types.js";

export function formatPrComment(ev: EvaluationResult): string {
  const badge = ev.decision === "ALLOW" ? "ALLOWED" : "BLOCKED";
  const shortSha = ev.headSha.slice(0, 8);
  const protectedNames = ev.protectedEngineers.slice(0, 4).map((e) => `${e.name} (${e.role})`).join(", ");

  const lines: string[] = [
    "<!-- frostgate-comment -->",
    `## FrostGate Holiday Freeze Verdict: **${badge}**`,
    "",
    `**${ev.plainEnglishVerdict}**`,
    `> ${ev.plainEnglishSummary}`,
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Freeze Window | ${ev.freezeActive ? `ACTIVE (${ev.freezeWindowLabel})` : "Inactive"} |`,
    `| Blast-Radius Score | **${ev.blastRadiusScore} / 100** (limit: ${ev.threshold}) |`,
    `| Commit SHA | \`${shortSha}\` |`,
    `| Cedar Policy Decision | \`${ev.cedar.decision}\` (\`${ev.cedar.determiningPolicies.join(", ") || "default-deny"}\`) |`,
    `| Break-Glass Lease | \`${ev.breakGlassStatus}\` |`,
    `| Holiday Owners Protected | ${protectedNames || "None configured"} |`,
    "",
  ];

  if (ev.scoreBreakdown.length > 0) {
    lines.push("### Blast-Radius Score Breakdown");
    lines.push("| Rule | Category | Points | Evidence |");
    lines.push("| --- | --- | ---: | --- |");
    for (const row of ev.scoreBreakdown) {
      lines.push(`| \`${row.label}\` | \`${row.category}\` | **+${row.points}** | ${row.detail} |`);
    }
    lines.push("");
  }

  if (ev.findings.length > 0) {
    lines.push("### Deterministic AST Findings");
    for (const f of ev.findings) {
      lines.push(
        `- **\`${f.file}:${f.line}\`** · \`${f.astNode}\` (*${f.parser}*) — ${f.summary}`
      );
      if (f.snippet) {
        lines.push(`  \`\`\`\n  ${f.snippet}\n  \`\`\``);
      }
    }
    lines.push("");
  }

  if (ev.rollbackRunbook.length > 0) {
    lines.push("### AST-Grounded Rollback Runbook");
    for (const step of ev.rollbackRunbook) {
      lines.push(`${step.step}. **${step.title}** — ${step.detail}`);
      if (step.command) {
        lines.push(`   \`\`\`bash\n   ${step.command}\n   \`\`\``);
      }
    }
    lines.push("");
  }

  lines.push(
    `<sub>Evaluated by FrostGate on AWS Lambda (\`ap-south-1\`) · Request ID: \`${ev.awsRequestId}\` · Audit Key: \`${ev.auditKey.sk}\`</sub>`
  );

  return lines.join("\n");
}
