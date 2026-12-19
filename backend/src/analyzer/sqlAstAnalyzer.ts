import pkg from "node-sql-parser";
import type { AstFinding } from "../types.js";

const { Parser } = pkg;

interface StatementSlice {
  sql: string;
  startLine: number;
}

/**
 * Splits SQL into individual statements while respecting single/double quotes,
 * `--` line comments, and `/* ... *\/` block comments.
 * Preserves exact 1-indexed starting line numbers.
 */
function splitSqlStatements(source: string): StatementSlice[] {
  const statements: StatementSlice[] = [];
  let buf = "";
  let line = 1;
  let stmtStartLine: number | null = null;
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  const flush = () => {
    const trimmed = buf.trim();
    if (trimmed.length > 0 && stmtStartLine !== null) {
      statements.push({ sql: trimmed, startLine: stmtStartLine });
    }
    buf = "";
    stmtStartLine = null;
  };

  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        line++;
      }
      i++;
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 2;
        continue;
      }
      if (ch === "\n") line++;
      i++;
      continue;
    }

    if (!inSingle && !inDouble) {
      if (ch === "-" && next === "-") {
        inLineComment = true;
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i += 2;
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      if (stmtStartLine === null) stmtStartLine = line;
      buf += ch;
      if (inSingle && next === "'") {
        buf += next;
        i += 2;
        inSingle = true;
        continue;
      }
      i++;
      continue;
    }

    if (ch === "\"" && !inSingle) {
      inDouble = !inDouble;
      if (stmtStartLine === null) stmtStartLine = line;
      buf += ch;
      i++;
      continue;
    }

    if (ch === ";" && !inSingle && !inDouble) {
      flush();
      i++;
      continue;
    }

    if (ch === "\n") {
      line++;
    }

    if (!/\s/.test(ch) && stmtStartLine === null) {
      stmtStartLine = line;
    }
    buf += ch;
    i++;
  }
  flush();
  return statements;
}

function extractTableName(node: Record<string, unknown>): string {
  const tableField = node.table;
  if (typeof tableField === "string") return tableField;
  if (Array.isArray(tableField) && tableField[0] && typeof tableField[0] === "object") {
    const first = tableField[0] as Record<string, unknown>;
    if (typeof first.table === "string") return first.table;
  }
  if (tableField && typeof tableField === "object" && !Array.isArray(tableField)) {
    const obj = tableField as Record<string, unknown>;
    if (typeof obj.table === "string") return obj.table;
  }
  const nameField = node.name;
  if (Array.isArray(nameField) && nameField[0] && typeof nameField[0] === "object") {
    const first = nameField[0] as Record<string, unknown>;
    if (typeof first.table === "string") return first.table;
  }
  return "unknown_table";
}

function extractColumnName(expr: Record<string, unknown>): string {
  const unwrap = (val: unknown): string | null => {
    if (typeof val === "string" && val.length > 0) return val;
    if (val && typeof val === "object") {
      const obj = val as Record<string, unknown>;
      if (typeof obj.value === "string" && obj.value.length > 0) return obj.value;
      if (obj.expr) {
        const inner = unwrap(obj.expr);
        if (inner) return inner;
      }
      if (obj.column) {
        const inner = unwrap(obj.column);
        if (inner) return inner;
      }
    }
    return null;
  };
  return unwrap(expr.column) ?? "unknown_column";
}

function parseSqlStatement(sql: string): Record<string, unknown>[] {
  const sqlParser = new Parser();
  const dialects: Array<"postgresql" | "mysql"> = ["postgresql", "mysql"];
  for (const database of dialects) {
    try {
      const parsed = sqlParser.astify(sql, { database });
      return (Array.isArray(parsed) ? parsed : [parsed]) as unknown as Record<string, unknown>[];
    } catch {
      // Try next dialect
    }
  }
  return [];
}

/**
 * Real SQL AST analyzer powered by node-sql-parser.
 * Comments and string literals are completely stripped by the lexer/parser
 * before AST node evaluation.
 */
export function analyzeSqlAst(filename: string, sourceText: string): AstFinding[] {
  const statements = splitSqlStatements(sourceText);
  const findings: AstFinding[] = [];

  for (const stmt of statements) {
    const astNodes = parseSqlStatement(stmt.sql);
    const snippet = stmt.sql.replace(/\s+/g, " ").trim().slice(0, 220);

    for (const ast of astNodes) {
      const type = String(ast.type ?? "").toLowerCase();
      const table = extractTableName(ast);

      if (type === "drop") {
        const keyword = String(ast.keyword ?? "object").toUpperCase();
        findings.push({
          ruleId: "SQL-DROP-001",
          category: "SQL_DESTRUCTIVE_DROP",
          severity: "CRITICAL",
          file: filename,
          line: stmt.startLine,
          astNode: `DropStatement(${keyword})`,
          parser: "node-sql-parser-ast",
          points: 40,
          summary: `Destructive SQL \`DROP ${keyword}\` targeting \`${table}\` during holiday freeze.`,
          snippet,
          metadata: { table, keyword },
        });
        continue;
      }

      if (type === "truncate") {
        findings.push({
          ruleId: "SQL-TRUNC-001",
          category: "SQL_TRUNCATE",
          severity: "CRITICAL",
          file: filename,
          line: stmt.startLine,
          astNode: "TruncateStatement",
          parser: "node-sql-parser-ast",
          points: 40,
          summary: `SQL \`TRUNCATE\` wipes all rows from \`${table}\` immediately.`,
          snippet,
          metadata: { table },
        });
        continue;
      }

      if (type === "alter") {
        const exprs = Array.isArray(ast.expr) ? (ast.expr as Record<string, unknown>[]) : [];
        for (const expr of exprs) {
          const action = String(expr.action ?? "").toLowerCase();
          const resource = String(expr.resource ?? "").toLowerCase();
          const column = extractColumnName(expr);

          if (action === "drop" && resource === "column") {
            findings.push({
              ruleId: "SQL-ALTER-001",
              category: "SQL_BLOCKING_ALTER",
              severity: "CRITICAL",
              file: filename,
              line: stmt.startLine,
              astNode: "AlterTable.DropColumn",
              parser: "node-sql-parser-ast",
              points: 40,
              summary: `Destructive \`ALTER TABLE ${table} DROP COLUMN ${column}\` causes immediate rollback data loss.`,
              snippet,
              metadata: { table, column, action },
            });
          } else if (action === "alter" || action === "modify") {
            findings.push({
              ruleId: "SQL-ALTER-002",
              category: "SQL_BLOCKING_ALTER",
              severity: "HIGH",
              file: filename,
              line: stmt.startLine,
              astNode: "AlterTable.ModifyColumn",
              parser: "node-sql-parser-ast",
              points: 35,
              summary: `Blocking schema change \`ALTER TABLE ${table}\` modifies column \`${column}\`.`,
              snippet,
              metadata: { table, column, action },
            });
          } else if (action === "add" && resource === "column") {
            const nullable = expr.nullable as Record<string, unknown> | undefined;
            const isNotNull = String(nullable?.type ?? "").toLowerCase() === "not null";
            const hasDefault = Boolean(expr.default_val);
            if (isNotNull && !hasDefault) {
              findings.push({
                ruleId: "SQL-ALTER-003",
                category: "SQL_BLOCKING_ALTER",
                severity: "HIGH",
                file: filename,
                line: stmt.startLine,
                astNode: "AlterTable.AddColumnNotNull",
                parser: "node-sql-parser-ast",
                points: 35,
                summary: `\`ADD COLUMN ${column} NOT NULL\` without a default locks writes on \`${table}\`.`,
                snippet,
                metadata: { table, column, action },
              });
            }
          }
        }
        continue;
      }

      if (type === "delete" || type === "update") {
        if (ast.where === null || ast.where === undefined) {
          findings.push({
            ruleId: type === "delete" ? "SQL-MUT-001" : "SQL-MUT-002",
            category: "SQL_UNGUARDED_MUTATION",
            severity: "CRITICAL",
            file: filename,
            line: stmt.startLine,
            astNode: type === "delete" ? "DeleteStatement(noWhere)" : "UpdateStatement(noWhere)",
            parser: "node-sql-parser-ast",
            points: 30,
            summary: `Unguarded SQL \`${type.toUpperCase()}\` on \`${table}\` has no \`WHERE\` clause.`,
            snippet,
            metadata: { table },
          });
        }
        continue;
      }

      if (type === "create" && String(ast.keyword ?? "").toLowerCase() === "index") {
        const indexType = String(ast.index_type ?? "").toLowerCase();
        const isConcurrent =
          ast.concurrently !== null && ast.concurrently !== undefined
            ? Boolean(ast.concurrently)
            : indexType === "concurrently";
        if (!isConcurrent) {
          findings.push({
            ruleId: "SQL-IDX-001",
            category: "SQL_NON_CONCURRENT_INDEX",
            severity: "MEDIUM",
            file: filename,
            line: stmt.startLine,
            astNode: "CreateIndexStatement",
            parser: "node-sql-parser-ast",
            points: 20,
            summary: `Non-concurrent \`CREATE INDEX\` on \`${table}\` may lock writes during peak traffic.`,
            snippet,
            metadata: { table },
          });
        }
      }
    }
  }

  return findings;
}
