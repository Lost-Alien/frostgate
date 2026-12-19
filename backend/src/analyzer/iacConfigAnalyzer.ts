import { parseDocument, isMap, isSeq, isPair, isScalar } from "yaml";
import type { AstFinding } from "../types.js";

function lineAt(source: string, offset: number): number {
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

function containsWildcard(val: unknown): boolean {
  if (val === "*" || val === "*:*") return true;
  if (Array.isArray(val)) return val.some((entry) => entry === "*" || entry === "*:*");
  return false;
}

function findLineForJsonToken(source: string, keyName: string, tokenValue: string): number {
  const lines = source.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!;
    if (line.includes(`"${keyName}"`) && line.includes(tokenValue)) {
      return idx + 1;
    }
  }
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!;
    if (line.includes(`"${keyName}"`)) {
      return idx + 1;
    }
  }
  return 1;
}

function walkIamObject(
  filename: string,
  source: string,
  node: unknown,
  parser: "json-ast" | "yaml-ast",
  findings: AstFinding[],
  seen: Set<string>,
  findLine: (key: string, value: string) => number
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      walkIamObject(filename, source, item, parser, findings, seen, findLine);
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  const effect = typeof obj.Effect === "string" ? obj.Effect.toLowerCase() : null;
  if (effect === "allow") {
    const actionWildcard = containsWildcard(obj.Action);
    const resourceWildcard = containsWildcard(obj.Resource);
    if (actionWildcard || resourceWildcard) {
      const targetKey = actionWildcard ? "Action" : "Resource";
      const line = findLine(targetKey, "*");
      const dedupeKey = `IAC-IAM-001:${filename}:${line}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        findings.push({
          ruleId: "IAC-IAM-001",
          category: "IAC_IAM_WILDCARD",
          severity: "CRITICAL",
          file: filename,
          line,
          astNode: actionWildcard ? "IAMPolicy.Statement.Action(*)" : "IAMPolicy.Statement.Resource(*)",
          parser,
          points: 35,
          summary: `Over-permissive IAM Allow grants wildcard \`${actionWildcard ? "Action: \"*\"" : "Resource: \"*\""}\`.`,
          snippet: getSnippet(source, line),
          metadata: { actionWildcard, resourceWildcard },
        });
      }
    }
  }

  // Detect disabled CI/branch protection checks inside YAML/JSON
  for (const [key, value] of Object.entries(obj)) {
    if (/(skip_checks|disable_freeze|bypass_review|required_approving_review_count)/i.test(key)) {
      if (value === true || value === 0 || value === "false" || value === false) {
        if (key === "required_approving_review_count" && value !== 0) continue;
        if (/(skip_checks|disable_freeze|bypass_review)/i.test(key) && value !== true) continue;
        const line = findLine(key, String(value));
        const dedupeKey = `IAC-PROT-001:${filename}:${line}`;
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey);
          findings.push({
            ruleId: "IAC-PROT-001",
            category: "IAC_PROTECTION_DISABLED",
            severity: "HIGH",
            file: filename,
            line,
            astNode: `ConfigProperty(${key})`,
            parser,
            points: 25,
            summary: `Deployment guard \`${key}\` is weakened/disabled (\`${String(value)}\`).`,
            snippet: getSnippet(source, line),
            metadata: { key, value: String(value) },
          });
        }
      }
    }
    walkIamObject(filename, source, value, parser, findings, seen, findLine);
  }
}

function collectYamlKeyLines(doc: ReturnType<typeof parseDocument>, source: string): Map<string, number> {
  const map = new Map<string, number>();
  const visit = (node: unknown) => {
    if (isMap(node)) {
      for (const item of node.items) {
        if (isPair(item) && isScalar(item.key) && typeof item.key.value === "string") {
          const offset = item.key.range?.[0] ?? 0;
          if (!map.has(item.key.value)) {
            map.set(item.key.value, lineAt(source, offset));
          }
        }
        visit(item.value);
      }
    } else if (isSeq(node)) {
      for (const item of node.items) {
        visit(item);
      }
    }
  };
  visit(doc.contents);
  return map;
}

/**
 * Strips `#`, `//`, and `/* *\/` comments while keeping string literals intact
 * so HCL Terraform checks never fire on comments.
 */
function stripHclCommentsPreservingLines(source: string): string {
  let out = "";
  let i = 0;
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];
    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += "\n";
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
      if (ch === "\n") out += "\n";
      i++;
      continue;
    }
    if (!inString) {
      if (ch === "#" || (ch === "/" && next === "/")) {
        inLineComment = true;
        i += ch === "#" ? 1 : 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i += 2;
        continue;
      }
    }
    if (ch === "\"" && source[i - 1] !== "\\") {
      inString = !inString;
    }
    out += ch;
    i++;
  }
  return out;
}

function analyzeTerraformHcl(filename: string, source: string): AstFinding[] {
  const cleaned = stripHclCommentsPreservingLines(source);
  const lines = cleaned.split(/\r?\n/);
  const findings: AstFinding[] = [];
  let blockDepth = 0;
  let inIngressBlock = false;
  let ingressDepth = 0;
  let ingressHasPublicCidr = false;
  let ingressCidrLine = 1;
  let ingressPort: number | null = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!;
    const lineNo = idx + 1;

    if (/\bingress\s*\{/.test(line)) {
      inIngressBlock = true;
      ingressDepth = blockDepth + 1;
      ingressHasPublicCidr = false;
      ingressPort = null;
    }

    if (inIngressBlock) {
      if (/cidr_blocks\s*=\s*\[[^\]]*"0\.0\.0\.0\/0"/.test(line)) {
        ingressHasPublicCidr = true;
        ingressCidrLine = lineNo;
      }
      const fromPortMatch = /from_port\s*=\s*(\d+)/.exec(line);
      if (fromPortMatch) {
        ingressPort = Number(fromPortMatch[1]);
      }
    }

    if (/\bactions?\s*=\s*\[\s*"\*"\s*\]/.test(line) || /\bresources?\s*=\s*\[\s*"\*"\s*\]/.test(line)) {
      findings.push({
        ruleId: "IAC-TF-001",
        category: "IAC_IAM_WILDCARD",
        severity: "CRITICAL",
        file: filename,
        line: lineNo,
        astNode: "HCLBlock.IAMStatement(*)",
        parser: "hcl-block-parser",
        points: 35,
        summary: "Terraform IAM statement grants wildcard `*` permission.",
        snippet: getSnippet(source, lineNo),
      });
    }

    for (const ch of line) {
      if (ch === "{") blockDepth++;
      if (ch === "}") {
        if (inIngressBlock && blockDepth === ingressDepth) {
          if (ingressHasPublicCidr && ingressPort !== 80 && ingressPort !== 443) {
            findings.push({
              ruleId: "IAC-TF-002",
              category: "IAC_PUBLIC_INGRESS",
              severity: "HIGH",
              file: filename,
              line: ingressCidrLine,
              astNode: "HCLBlock.Ingress(0.0.0.0/0)",
              parser: "hcl-block-parser",
              points: 30,
              summary: `Public ingress \`0.0.0.0/0\` opened on non-HTTP port${ingressPort !== null ? ` ${ingressPort}` : ""}.`,
              snippet: getSnippet(source, ingressCidrLine),
              metadata: { port: ingressPort },
            });
          }
          inIngressBlock = false;
        }
        blockDepth = Math.max(0, blockDepth - 1);
      }
    }
  }

  return findings;
}

export function analyzeIacConfig(filename: string, sourceText: string): AstFinding[] {
  const lower = filename.toLowerCase();
  const findings: AstFinding[] = [];
  const seen = new Set<string>();

  if (lower.endsWith(".json")) {
    try {
      const parsed: unknown = JSON.parse(sourceText);
      walkIamObject(filename, sourceText, parsed, "json-ast", findings, seen, (k, v) =>
        findLineForJsonToken(sourceText, k, v)
      );
    } catch {
      // Invalid JSON is skipped safely
    }
    return findings;
  }

  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) {
    try {
      const doc = parseDocument(sourceText);
      if (doc.errors.length === 0) {
        const keyLines = collectYamlKeyLines(doc, sourceText);
        const parsed: unknown = doc.toJSON();
        walkIamObject(filename, sourceText, parsed, "yaml-ast", findings, seen, (k) => keyLines.get(k) ?? 1);
      }
    } catch {
      // Invalid YAML is skipped safely
    }
    return findings;
  }

  if (lower.endsWith(".tf")) {
    return analyzeTerraformHcl(filename, sourceText);
  }

  return findings;
}
