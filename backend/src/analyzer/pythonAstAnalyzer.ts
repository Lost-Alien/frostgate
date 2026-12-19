import { parser } from "@lezer/python";
import type { SyntaxNode } from "@lezer/common";
import type { AstFinding } from "../types.js";

const CRITICAL_PATH_RE = /(payment|billing|checkout|charge|refund|ledger|auth|oauth|session|token|retry|worker)/i;
const RAW_SQL_TARGETS = new Set(["execute", "executemany", "raw", "exec_driver_sql"]);

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) line++;
  }
  return line;
}

function getSnippet(source: string, line: number): string {
  const lines = source.split(/\r?\n/);
  return (lines[line - 1] ?? "").trim().slice(0, 220);
}

function childText(source: string, node: SyntaxNode): string {
  return source.slice(node.from, node.to);
}

function hasSubtreeNodeType(node: SyntaxNode, targetType: string): boolean {
  const cursor = node.cursor();
  do {
    if (cursor.name === targetType) return true;
  } while (cursor.next() && cursor.from < node.to);
  return false;
}

function findFirstChild(node: SyntaxNode, typeName: string): SyntaxNode | null {
  let cur = node.firstChild;
  while (cur) {
    if (cur.name === typeName) return cur;
    cur = cur.nextSibling;
  }
  return null;
}

function getWhileTestIsTrue(node: SyntaxNode, source: string): boolean {
  let cur = node.firstChild;
  while (cur) {
    if (cur.name === "Boolean") {
      return childText(source, cur).trim() === "True";
    }
    if (cur.name === "Body") break;
    cur = cur.nextSibling;
  }
  return false;
}

/**
 * Parses Python source using @lezer/python into a full concrete syntax tree.
 * Comments and docstrings are distinct Comment/String tokens, never mistaken
 * for executable WhileStatement or CallExpression nodes.
 */
export function analyzePythonAst(filename: string, sourceText: string): AstFinding[] {
  const tree = parser.parse(sourceText);
  const findings: AstFinding[] = [];
  const isCriticalPath = CRITICAL_PATH_RE.test(filename);
  const seenKeys = new Set<string>();
  let reportedCriticalFn = false;

  const pushFinding = (finding: AstFinding) => {
    const key = `${finding.ruleId}:${finding.file}:${finding.line}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    findings.push(finding);
  };

  const cursor = tree.cursor();
  do {
    const node = cursor.node;
    const nodeType = cursor.name;

    // 1. Unbounded `while True:` retry loops without break/return
    if (nodeType === "WhileStatement") {
      const body = findFirstChild(node, "Body");
      const testIsTrue = getWhileTestIsTrue(node, sourceText);
      const hasExit = body ? (hasSubtreeNodeType(body, "BreakStatement") || hasSubtreeNodeType(body, "ReturnStatement")) : false;
      if (testIsTrue && !hasExit) {
        const line = lineNumberAt(sourceText, node.from);
        pushFinding({
          ruleId: "PY-RETRY-001",
          category: "PY_UNGUARDED_RETRY_LOOP",
          severity: "HIGH",
          file: filename,
          line,
          astNode: "WhileStatement",
          parser: "lezer-python-ast",
          points: 25,
          summary: "Unbounded `while True:` loop has no `break` or `return` exit guard.",
          snippet: getSnippet(sourceText, line),
        });
      }
    }

    // 2. Raw SQL execution via cursor.execute / session.execute
    if (nodeType === "CallExpression") {
      const callee = node.firstChild;
      if (callee) {
        let methodName = "";
        if (callee.name === "MemberExpression") {
          const prop = callee.lastChild;
          if (prop && prop.name === "PropertyName") {
            methodName = childText(sourceText, prop);
          }
        } else if (callee.name === "VariableName") {
          methodName = childText(sourceText, callee);
        }

        if (RAW_SQL_TARGETS.has(methodName)) {
          const argList = findFirstChild(node, "ArgList");
          const argText = argList ? childText(sourceText, argList) : "";
          const upper = argText.toUpperCase();
          const hasDestructive =
            /\bDROP\s+(TABLE|COLUMN|DATABASE)\b/.test(upper) ||
            /\bTRUNCATE\b/.test(upper) ||
            /\bALTER\s+TABLE\b[\s\S]*\bDROP\b/.test(upper);
          if (hasDestructive) {
            const line = lineNumberAt(sourceText, node.from);
            pushFinding({
              ruleId: "PY-DB-001",
              category: "SQL_DESTRUCTIVE_DROP",
              severity: "CRITICAL",
              file: filename,
              line,
              astNode: "CallExpression",
              parser: "lezer-python-ast",
              points: 40,
              summary: `Destructive SQL executed via Python \`${methodName}()\` call.`,
              snippet: getSnippet(sourceText, line),
              metadata: { callName: methodName },
            });
          } else if (argText.includes("f\"") || argText.includes("f'") || argText.includes(".format(")) {
            const line = lineNumberAt(sourceText, node.from);
            pushFinding({
              ruleId: "PY-DB-002",
              category: "PY_RAW_SQL_EXECUTION",
              severity: "HIGH",
              file: filename,
              line,
              astNode: "CallExpression",
              parser: "lezer-python-ast",
              points: 25,
              summary: `Interpolated SQL string passed to \`${methodName}()\` (injection & blast-radius risk).`,
              snippet: getSnippet(sourceText, line),
              metadata: { callName: methodName },
            });
          }
        }
      }
    }

    // 3. Critical path Python function mutation
    if (isCriticalPath && !reportedCriticalFn && nodeType === "FunctionDefinition") {
      const nameNode = findFirstChild(node, "VariableName");
      const fnName = nameNode ? childText(sourceText, nameNode) : "unknown";
      reportedCriticalFn = true;
      const line = lineNumberAt(sourceText, node.from);
      pushFinding({
        ruleId: "PY-PATH-001",
        category: "PY_CRITICAL_PATH_MUTATION",
        severity: "MEDIUM",
        file: filename,
        line,
        astNode: "FunctionDefinition",
        parser: "lezer-python-ast",
        points: 20,
        summary: `Modified critical worker/payment/auth function \`${fnName}()\` during holiday freeze.`,
        snippet: getSnippet(sourceText, line),
        metadata: { functionName: fnName },
      });
    }
  } while (cursor.next());

  return findings;
}
