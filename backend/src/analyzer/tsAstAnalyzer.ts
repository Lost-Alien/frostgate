import ts from "typescript";
import type { AstFinding } from "../types.js";

const CRITICAL_PATH_RE = /(payment|billing|checkout|charge|refund|ledger|auth|oauth|session|security|token|payout)/i;
const DESTRUCTIVE_DB_METHODS = new Set([
  "dropTable",
  "dropColumn",
  "dropDatabase",
  "truncate",
  "deleteMany",
  "$executeRawUnsafe",
  "$queryRawUnsafe",
]);
const NETWORK_OR_PAYMENT_CALLS = new Set([
  "fetch",
  "axios",
  "request",
  "charge",
  "chargeCard",
  "capturePayment",
  "processPayment",
  "retry",
  "post",
]);

function getSnippet(sourceText: string, line: number): string {
  const lines = sourceText.split(/\r?\n/);
  return (lines[line - 1] ?? "").trim().slice(0, 220);
}

function getCallName(expr: ts.Expression): string | null {
  if (ts.isIdentifier(expr)) {
    return expr.text;
  }
  if (ts.isPropertyAccessExpression(expr)) {
    return expr.name.text;
  }
  return null;
}

function hasLoopSafetyExit(node: ts.Statement): boolean {
  let bounded = false;
  const walk = (child: ts.Node) => {
    if (bounded) return;
    if (ts.isBreakStatement(child) || ts.isReturnStatement(child)) {
      bounded = true;
      return;
    }
    ts.forEachChild(child, walk);
  };
  walk(node);
  return bounded;
}

function conditionIsLiteralBoolean(expr: ts.Expression): boolean | null {
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isParenthesizedExpression(expr)) return conditionIsLiteralBoolean(expr.expression);
  return null;
}

function hasMaxAttemptsCondition(expr: ts.Expression): boolean {
  let foundLimit = false;
  const walk = (n: ts.Node) => {
    if (foundLimit) return;
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      if (
        op === ts.SyntaxKind.LessThanToken ||
        op === ts.SyntaxKind.LessThanEqualsToken ||
        op === ts.SyntaxKind.GreaterThanToken ||
        op === ts.SyntaxKind.GreaterThanEqualsToken
      ) {
        foundLimit = true;
        return;
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(expr);
  return foundLimit;
}

function inspectRawSqlLiteral(sqlLiteral: string): string | null {
  const upper = sqlLiteral.toUpperCase();
  if (/\bDROP\s+(TABLE|COLUMN|DATABASE|INDEX)\b/.test(upper)) return "DROP statement inside raw DB call";
  if (/\bTRUNCATE\s+(TABLE\s+)?[A-Z_]/i.test(upper)) return "TRUNCATE inside raw DB call";
  if (/\bALTER\s+TABLE\b[\s\S]*\bDROP\s+COLUMN\b/.test(upper)) return "ALTER TABLE DROP COLUMN inside raw DB call";
  if (/\bDELETE\s+FROM\s+[A-Z0-9_."]+/i.test(upper) && !/\bWHERE\b/.test(upper)) {
    return "DELETE without WHERE clause inside raw DB call";
  }
  return null;
}

function looksLikeSecurityOrFlagBlock(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  const text = node.getText(sourceFile);
  return /(auth|verify|token|permission|isAdmin|allow|freeze|featureFlag|flag|guard)/i.test(text);
}

/**
 * Traverses a genuine TypeScript/JavaScript AST produced by the TypeScript Compiler API.
 * Comments and plain string literals containing words like "DROP TABLE" or "while (true)"
 * are completely ignored because only executable AST syntax nodes are inspected.
 */
export function analyzeTypeScriptAst(filename: string, sourceText: string): AstFinding[] {
  const scriptKind = filename.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : filename.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : filename.endsWith(".js") || filename.endsWith(".mjs") || filename.endsWith(".cjs")
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;

  const sourceFile = ts.createSourceFile(filename, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
  const findings: AstFinding[] = [];
  const isCriticalPath = CRITICAL_PATH_RE.test(filename);
  const seenKeys = new Set<string>();

  const pushFinding = (finding: AstFinding) => {
    const key = `${finding.ruleId}:${finding.file}:${finding.line}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    findings.push(finding);
  };

  let criticalPathFunctionReported = false;

  const visit = (node: ts.Node) => {
    const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    const line = pos.line + 1;

    // 1. Destructive ORM / DB method calls
    if (ts.isCallExpression(node)) {
      const name = getCallName(node.expression);
      if (name && DESTRUCTIVE_DB_METHODS.has(name)) {
        const isDeleteAll = name === "deleteMany" && (
          node.arguments.length === 0 ||
          (ts.isObjectLiteralExpression(node.arguments[0]!) && node.arguments[0]!.properties.length === 0)
        );
        if (name !== "deleteMany" || isDeleteAll) {
          pushFinding({
            ruleId: "TS-DB-001",
            category: "TS_DESTRUCTIVE_DB_CALL",
            severity: "CRITICAL",
            file: filename,
            line,
            astNode: ts.SyntaxKind[node.kind],
            parser: "typescript-ast",
            points: 35,
            summary: `Destructive database call \`${name}()\` invoked directly in application code.`,
            snippet: getSnippet(sourceText, line),
            metadata: { callName: name },
          });
        }
      }

      // Raw SQL passed to query/execute calls (inspect string literal / template head AST nodes only)
      if (name === "query" || name === "execute" || name === "raw" || name === "$executeRaw") {
        const firstArg = node.arguments[0];
        let sqlText: string | null = null;
        if (firstArg && (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg))) {
          sqlText = firstArg.text;
        } else if (firstArg && ts.isTemplateExpression(firstArg)) {
          sqlText = firstArg.head.text + firstArg.templateSpans.map((s) => ` ? ${s.literal.text}`).join("");
        }
        if (sqlText) {
          const reason = inspectRawSqlLiteral(sqlText);
          if (reason) {
            pushFinding({
              ruleId: "TS-DB-002",
              category: "SQL_DESTRUCTIVE_DROP",
              severity: "CRITICAL",
              file: filename,
              line,
              astNode: `${ts.SyntaxKind[node.kind]} -> ${ts.SyntaxKind[firstArg!.kind]}`,
              parser: "typescript-ast",
              points: 40,
              summary: reason,
              snippet: getSnippet(sourceText, line),
              metadata: { callName: name },
            });
          }
        }
      }
    }

    // 2. Unguarded retry / infinite loops calling network or payment APIs
    if (ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isForStatement(node)) {
      let containsRiskyCall: string | null = null;
      const walkLoopBody = (child: ts.Node) => {
        if (containsRiskyCall) return;
        if (ts.isCallExpression(child)) {
          const callName = getCallName(child.expression);
          if (callName && NETWORK_OR_PAYMENT_CALLS.has(callName)) {
            containsRiskyCall = callName;
            return;
          }
        }
        ts.forEachChild(child, walkLoopBody);
      };
      walkLoopBody(node.statement);

      const isUnboundedWhile =
        (ts.isWhileStatement(node) || ts.isDoStatement(node)) &&
        conditionIsLiteralBoolean(node.expression) === true &&
        !hasLoopSafetyExit(node.statement);

      const isUnboundedFor =
        ts.isForStatement(node) &&
        (!node.condition || (!hasMaxAttemptsCondition(node.condition) && !hasLoopSafetyExit(node.statement)));

      const isUnboundedRetryWhile =
        ts.isWhileStatement(node) &&
        Boolean(containsRiskyCall) &&
        !hasMaxAttemptsCondition(node.expression) &&
        !hasLoopSafetyExit(node.statement);

      if ((isUnboundedWhile || isUnboundedFor || isUnboundedRetryWhile) && containsRiskyCall) {
        pushFinding({
          ruleId: "TS-RETRY-001",
          category: "TS_UNGUARDED_RETRY_LOOP",
          severity: "HIGH",
          file: filename,
          line,
          astNode: ts.SyntaxKind[node.kind],
          parser: "typescript-ast",
          points: 25,
          summary: `Unguarded loop calling \`${containsRiskyCall}()\` without an explicit retry bound or exit guard.`,
          snippet: getSnippet(sourceText, line),
          metadata: { riskyCall: containsRiskyCall },
        });
      } else if (isUnboundedWhile && isCriticalPath) {
        pushFinding({
          ruleId: "TS-RETRY-002",
          category: "TS_UNGUARDED_RETRY_LOOP",
          severity: "HIGH",
          file: filename,
          line,
          astNode: ts.SyntaxKind[node.kind],
          parser: "typescript-ast",
          points: 20,
          summary: `Unbounded \`while (true)\` loop without break/return exit inside critical path.`,
          snippet: getSnippet(sourceText, line),
        });
      }
    }

    // 3. Literal-boolean auth or feature-flag bypass (e.g. if (false) { verifyAuth() } or if (true) { return true; })
    if (ts.isIfStatement(node)) {
      const lit = conditionIsLiteralBoolean(node.expression);
      if (lit !== null && looksLikeSecurityOrFlagBlock(node, sourceFile)) {
        pushFinding({
          ruleId: "TS-AUTH-001",
          category: "TS_AUTH_OR_FLAG_BYPASS",
          severity: "HIGH",
          file: filename,
          line,
          astNode: ts.SyntaxKind[node.kind],
          parser: "typescript-ast",
          points: 30,
          summary: `Hardcoded literal boolean (${String(lit)}) branch alters an auth/feature-flag guard.`,
          snippet: getSnippet(sourceText, line),
          metadata: { hardcodedCondition: lit },
        });
      }
    }

    // 4. Critical payment/billing/auth function modified (counted once per file so score stays calibrated)
    if (
      isCriticalPath &&
      !criticalPathFunctionReported &&
      (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isArrowFunction(node))
    ) {
      let fnName = "anonymous";
      if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name) {
        fnName = node.name.getText(sourceFile);
      } else if (ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
        fnName = node.parent.name.text;
      }
      criticalPathFunctionReported = true;
      pushFinding({
        ruleId: "TS-PATH-001",
        category: "TS_CRITICAL_PATH_MUTATION",
        severity: "MEDIUM",
        file: filename,
        line,
        astNode: ts.SyntaxKind[node.kind],
        parser: "typescript-ast",
        points: 25,
        summary: `Modified critical checkout/payment/auth function \`${fnName}()\` during holiday freeze.`,
        snippet: getSnippet(sourceText, line),
        metadata: { functionName: fnName },
      });
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return findings;
}
