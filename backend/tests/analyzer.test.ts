import { describe, it, expect } from "vitest";
import { analyzeTypeScriptAst } from "../src/analyzer/tsAstAnalyzer.js";
import { analyzePythonAst } from "../src/analyzer/pythonAstAnalyzer.js";
import { analyzeSqlAst } from "../src/analyzer/sqlAstAnalyzer.js";
import { analyzeIacConfig } from "../src/analyzer/iacConfigAnalyzer.js";
import { analyzePullRequestFiles } from "../src/analyzer/index.js";
import type { FreezeConfig } from "../src/types.js";

describe("Deterministic AST Analyzers (Zero Regex Pretense)", () => {
  it("detects destructive SQL DDL and unguarded mutations with exact AST node names and line numbers", () => {
    const sql = [
      "-- Holiday cleanup migration",
      "CREATE INDEX idx_orders_created ON orders (created_at);",
      "ALTER TABLE orders DROP COLUMN legacy_tax_code;",
      "DELETE FROM promo_cache;",
    ].join("\n");

    const findings = analyzeSqlAst("migrations/004_holiday_promo.sql", sql);
    expect(findings.length).toBe(3);
    expect(findings[0]).toMatchObject({
      ruleId: "SQL-IDX-001",
      astNode: "CreateIndexStatement",
      line: 2,
      points: 20,
      metadata: { table: "orders" },
    });
    expect(findings[1]).toMatchObject({
      ruleId: "SQL-ALTER-001",
      astNode: "AlterTable.DropColumn",
      line: 3,
      points: 40,
    });
    expect(findings[2]).toMatchObject({
      ruleId: "SQL-MUT-001",
      astNode: "DeleteStatement(noWhere)",
      line: 4,
      points: 30,
    });
  });

  it("ignores SQL keywords inside comments and string literals (zero false positives)", () => {
    const sql = [
      "-- Do not DROP TABLE orders or TRUNCATE sessions during winter freeze",
      "/* ALTER TABLE billing DROP COLUMN secret_key; */",
      "SELECT 'DROP TABLE orders; DELETE FROM users;' AS warning_note FROM health_check WHERE id = 1;",
    ].join("\n");

    const findings = analyzeSqlAst("migrations/005_safe_check.sql", sql);
    expect(findings).toHaveLength(0);
  });

  it("detects real TS/JS AST risks and ignores comments/strings containing dangerous text", () => {
    const safeTs = `
      // Never run db.dropTable() or while (true) { charge(); } in production!
      export const warningMessage = "DROP TABLE orders; ALTER TABLE payments DROP COLUMN card";
      export function formatBanner(title: string) {
        return \`Winter Sale: \${title}\`;
      }
    `;
    expect(analyzeTypeScriptAst("src/ui/banner.ts", safeTs)).toHaveLength(0);

    const riskyTs = `
      export async function chargeCheckout(db: any, cardId: string) {
        await db.$executeRawUnsafe("DROP TABLE temp_ledger");
        while (true) {
          await charge(cardId);
        }
      }
    `;
    const findings = analyzeTypeScriptAst("src/payments/checkout.ts", riskyTs);
    expect(findings.some((f) => f.ruleId === "TS-DB-001" && f.astNode === "CallExpression")).toBe(true);
    expect(findings.some((f) => f.ruleId === "TS-RETRY-001" && f.astNode === "WhileStatement")).toBe(true);
    expect(findings.some((f) => f.ruleId === "TS-PATH-001" && f.astNode === "FunctionDeclaration")).toBe(true);
  });

  it("detects Python unguarded while True retry loops and ignores comments/docstrings", () => {
    const safePy = `
      """Docstring mentions while True: and DROP TABLE orders safely."""
      # while True: cursor.execute("DROP TABLE orders")
      def health_ok():
          return "DROP TABLE never runs"
    `;
    expect(analyzePythonAst("utils/docs.py", safePy)).toHaveLength(0);

    const riskyPy = `
def retry_webhook(cursor):
    while True:
        cursor.execute("DROP TABLE failed_events")
`;
    const findings = analyzePythonAst("worker/retry_jobs.py", riskyPy);
    expect(findings.some((f) => f.ruleId === "PY-RETRY-001" && f.astNode === "WhileStatement")).toBe(true);
    expect(findings.some((f) => f.ruleId === "PY-DB-001" && f.astNode === "CallExpression")).toBe(true);
  });

  it("detects IAM wildcard permissions in JSON and ignores comments in Terraform HCL", () => {
    const iamJson = JSON.stringify(
      {
        Version: "2012-10-17",
        Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }],
      },
      null,
      2
    );
    const jsonFindings = analyzeIacConfig("infra/iam-policy.json", iamJson);
    expect(jsonFindings).toHaveLength(1);
    expect(jsonFindings[0]?.category).toBe("IAC_IAM_WILDCARD");

    const safeTf = `
      # cidr_blocks = ["0.0.0.0/0"] on port 22 is forbidden!
      resource "aws_security_group" "web" {
        ingress {
          from_port = 443
          to_port   = 443
          cidr_blocks = ["0.0.0.0/0"]
        }
      }
    `;
    expect(analyzeIacConfig("infra/sg.tf", safeTf)).toHaveLength(0);
  });

  it("computes transparent score breakdown and Holiday OOO exposure", () => {
    const config: FreezeConfig = {
      repo: "Lost-Alien/frostgate-holiday-shop",
      freezeActive: true,
      windowLabel: "Dec 18 – Jan 2",
      startsAtIso: "2026-12-18T00:00:00Z",
      endsAtIso: "2027-01-02T23:59:59Z",
      blastRadiusThreshold: 40,
      roster: [
        {
          id: "ananya",
          name: "Ananya Verma",
          role: "Billing Lead",
          status: "WINTER_OOO",
          ownsPaths: ["src/payments/**", "migrations/**"],
          oooWindow: "Dec 19 – Jan 1",
        },
        {
          id: "rohan",
          name: "Rohan Mehta",
          role: "Holiday On-Call",
          status: "ON_CALL",
          ownsPaths: ["src/ui/**"],
        },
      ],
    };

    const result = analyzePullRequestFiles(
      config.repo,
      1,
      "abc1234567890",
      [
        {
          filename: "migrations/004_holiday_promo.sql",
          status: "added",
          additions: 2,
          deletions: 0,
          content: "ALTER TABLE orders DROP COLUMN legacy_tax_code;",
        },
      ],
      config
    );

    expect(result.hasDestructiveDdl).toBe(true);
    expect(result.oooOwnerRatioPct).toBe(100);
    expect(result.blastRadiusScore).toBe(60); // 40 SQL drop + 20 OOO exposure
    expect(result.scoreBreakdown.reduce((a, b) => a + b.points, 0)).toBe(60);
    expect(result.rollbackRunbook.some((s) => s.detail.includes("legacy_tax_code"))).toBe(true);
  });
});
