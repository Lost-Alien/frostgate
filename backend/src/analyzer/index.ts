import type { AstFinding, ChangedFile, FreezeConfig, RosterMember, ScoreBreakdownItem } from "../types.js";
import { analyzeTypeScriptAst } from "./tsAstAnalyzer.js";
import { analyzePythonAst } from "./pythonAstAnalyzer.js";
import { analyzeSqlAst } from "./sqlAstAnalyzer.js";
import { analyzeIacConfig } from "./iacConfigAnalyzer.js";
import { buildGroundedRollbackRunbook } from "./rollbackBuilder.js";

const TS_JS_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/i;
const PY_EXT = /\.py$/i;
const SQL_EXT = /\.sql$/i;
const IAC_EXT = /\.(json|yaml|yml|tf)$/i;

function normalizePath(p: string): string {
  return p.replace(/^\/+/, "").replace(/\\/g, "/");
}

function pathMatchesPattern(filepath: string, pattern: string): boolean {
  const normFile = normalizePath(filepath).toLowerCase();
  const normPat = normalizePath(pattern).toLowerCase();
  if (normPat.endsWith("/**")) {
    return normFile.startsWith(normPat.slice(0, -3));
  }
  if (normPat.endsWith("/*")) {
    return normFile.startsWith(normPat.slice(0, -2));
  }
  return normFile.includes(normPat);
}

/**
 * Reconstructs added lines from a unified git diff patch when full file contents
 * are unavailable (e.g., deleted files or large files).
 */
function extractAddedLinesFromPatch(patch: string): string {
  const out: string[] = [];
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      out.push(line.slice(1));
    }
  }
  return out.join("\n");
}

function computeHolidayOooExposure(files: ChangedFile[], roster: RosterMember[]) {
  const matchedOwners = new Map<string, RosterMember>();
  for (const file of files) {
    for (const member of roster) {
      if (member.ownsPaths.some((pat) => pathMatchesPattern(file.filename, pat))) {
        matchedOwners.set(member.id, member);
      }
    }
  }

  const protectedOwners = [...matchedOwners.values()].filter((m) => m.status === "WINTER_OOO");
  const allMatched = [...matchedOwners.values()];
  const onCallEngineers = roster
    .filter((m) => m.status === "ON_CALL")
    .map((m) => ({ name: m.name, role: m.role }));

  // If no specific owner matches changed paths, consider overall team OOO ratio softly only when critical findings occur
  const oooOwnerRatioPct =
    allMatched.length > 0
      ? Math.round((protectedOwners.length / allMatched.length) * 100)
      : 0;

  return {
    protectedEngineers: (protectedOwners.length > 0 ? protectedOwners : roster.filter((m) => m.status === "WINTER_OOO")).map((m) => ({
      name: m.name,
      role: m.role,
      status: m.status,
      oooWindow: m.oooWindow,
    })),
    matchedOooCount: protectedOwners.length,
    matchedTotalCount: allMatched.length,
    oooOwnerRatioPct,
    onCallEngineers,
  };
}

export interface AnalysisOutput {
  findings: AstFinding[];
  scoreBreakdown: ScoreBreakdownItem[];
  blastRadiusScore: number;
  hasDestructiveDdl: boolean;
  hasIamWildcard: boolean;
  oooOwnerRatioPct: number;
  protectedEngineers: Array<{
    name: string;
    role: string;
    status: "WINTER_OOO" | "ON_CALL" | "BACKUP";
    oooWindow?: string;
  }>;
  onCallEngineers: Array<{ name: string; role: string }>;
  rollbackRunbook: ReturnType<typeof buildGroundedRollbackRunbook>;
  filesAnalyzed: number;
}

export function analyzePullRequestFiles(
  repo: string,
  prNumber: number,
  headSha: string,
  files: ChangedFile[],
  config: FreezeConfig
): AnalysisOutput {
  const allFindings: AstFinding[] = [];
  let filesAnalyzed = 0;

  for (const file of files) {
    if (file.status === "removed") continue;
    const text = file.content ?? (file.patch ? extractAddedLinesFromPatch(file.patch) : "");
    if (!text.trim()) continue;
    filesAnalyzed++;

    if (SQL_EXT.test(file.filename)) {
      allFindings.push(...analyzeSqlAst(file.filename, text));
    } else if (TS_JS_EXT.test(file.filename)) {
      allFindings.push(...analyzeTypeScriptAst(file.filename, text));
    } else if (PY_EXT.test(file.filename)) {
      allFindings.push(...analyzePythonAst(file.filename, text));
    } else if (IAC_EXT.test(file.filename)) {
      allFindings.push(...analyzeIacConfig(file.filename, text));
    }
  }

  const ooo = computeHolidayOooExposure(files, config.roster);

  // Add transparent Holiday OOO exposure points when code owners for changed paths are on winter break
  if (config.freezeActive && ooo.matchedOooCount > 0 && ooo.oooOwnerRatioPct >= 50) {
    const names = ooo.protectedEngineers.slice(0, 3).map((e) => e.name).join(", ");
    allFindings.push({
      ruleId: "OOO-HOLIDAY-001",
      category: "HOLIDAY_OOO_EXPOSURE",
      severity: "MEDIUM",
      file: files[0]?.filename ?? "repository",
      line: 1,
      astNode: "HolidayRosterCheck",
      parser: "holiday-roster-check",
      points: 20,
      summary: `${ooo.matchedOooCount}/${ooo.matchedTotalCount} owners for these paths are on winter break (${names}).`,
      snippet: `Freeze window: ${config.windowLabel} | Active on-call: ${ooo.onCallEngineers.map((e) => e.name).join(", ") || "skeleton rotation"}`,
      metadata: {
        oooOwnerRatioPct: ooo.oooOwnerRatioPct,
        matchedOooCount: ooo.matchedOooCount,
        matchedTotalCount: ooo.matchedTotalCount,
      },
    });
  }

  // Build itemized transparent breakdown (capped at 100)
  const scoreBreakdown: ScoreBreakdownItem[] = allFindings.map((f) => ({
    label: f.ruleId,
    category: f.category,
    points: f.points,
    detail: `${f.file}:${f.line}: ${f.summary}`,
  }));

  const rawSum = allFindings.reduce((acc, item) => acc + item.points, 0);
  const blastRadiusScore = Math.min(100, rawSum);

  const hasDestructiveDdl = allFindings.some(
    (f) =>
      f.category === "SQL_DESTRUCTIVE_DROP" ||
      f.category === "SQL_BLOCKING_ALTER" ||
      f.category === "SQL_TRUNCATE" ||
      f.category === "SQL_UNGUARDED_MUTATION" ||
      f.category === "TS_DESTRUCTIVE_DB_CALL"
  );

  const hasIamWildcard = allFindings.some((f) => f.category === "IAC_IAM_WILDCARD");

  const rollbackRunbook = buildGroundedRollbackRunbook({
    repo,
    prNumber,
    headSha,
    findings: allFindings,
  });

  return {
    findings: allFindings,
    scoreBreakdown,
    blastRadiusScore,
    hasDestructiveDdl,
    hasIamWildcard,
    oooOwnerRatioPct: ooo.oooOwnerRatioPct,
    protectedEngineers: ooo.protectedEngineers,
    onCallEngineers: ooo.onCallEngineers,
    rollbackRunbook,
    filesAnalyzed,
  };
}
