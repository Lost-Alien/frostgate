"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  ExternalLink,
  ChevronDown,
  Copy,
  Check,
  Snowflake,
  Terminal,
  FileCode2,
  Database,
  Bell,
} from "lucide-react";
import type { EvaluationResult } from "@/lib/types";
import { InlineCodeText } from "./InlineCodeText";

const SEGMENT_COLORS: Record<string, string> = {
  SQL_DESTRUCTIVE_DROP: "#b92b2b",
  SQL_BLOCKING_ALTER: "#c83b2b",
  SQL_TRUNCATE: "#991b1b",
  SQL_UNGUARDED_MUTATION: "#d95b2b",
  SQL_NON_CONCURRENT_INDEX: "#d9822b",
  TS_DESTRUCTIVE_DB_CALL: "#b92b2b",
  TS_UNGUARDED_RETRY_LOOP: "#c26d1f",
  TS_CRITICAL_PATH_MUTATION: "#0e6ba8",
  TS_AUTH_OR_FLAG_BYPASS: "#a8325f",
  PY_RAW_SQL_EXECUTION: "#c83b2b",
  PY_UNGUARDED_RETRY_LOOP: "#c26d1f",
  PY_CRITICAL_PATH_MUTATION: "#0e6ba8",
  IAC_IAM_WILDCARD: "#9f1239",
  IAC_PUBLIC_INGRESS: "#c2410c",
  IAC_PROTECTION_DISABLED: "#a16207",
  HOLIDAY_OOO_EXPOSURE: "#3f6a8a",
};

interface Props {
  evaluation: EvaluationResult | null;
  loading: boolean;
  onJumpToBreakGlass: (ev: EvaluationResult) => void;
  onTestStaleSha: (ev: EvaluationResult) => void;
}

export function PrGateEvaluator({
  evaluation,
  loading,
  onJumpToBreakGlass,
  onTestStaleSha,
}: Props) {
  const [proofOpen, setProofOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  if (loading && !evaluation) {
    return (
      <div className="fg-card p-6 sm:p-8 animate-pulse">
        <div className="h-5 w-44 rounded bg-slate-200" />
        <div className="mt-4 h-9 w-2/3 rounded bg-slate-200" />
        <div className="mt-3 h-4 w-full max-w-xl rounded bg-slate-100" />
        <div className="mt-8 h-4 w-full rounded-full bg-slate-100" />
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="h-16 rounded-xl bg-slate-100" />
          <div className="h-16 rounded-xl bg-slate-100" />
          <div className="h-16 rounded-xl bg-slate-100" />
        </div>
      </div>
    );
  }

  if (!evaluation) {
    return (
      <div className="fg-card p-8 text-center">
        <p className="font-display text-lg font-semibold text-slate-900">
          Choose a pull request to inspect
        </p>
        <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
          Run a check against one of the live demo PRs above or paste any public GitHub pull request URL.
        </p>
      </div>
    );
  }

  const isAllow = evaluation.decision === "ALLOW";
  const isBreakGlass = isAllow && evaluation.breakGlassStatus === "VALID_ACTIVE";
  const isShaMismatch = evaluation.breakGlassStatus === "SHA_MISMATCH";

  const toneBg = isBreakGlass
    ? "bg-[#fdf3e6] border-[#a8560b]/25"
    : isAllow
      ? "bg-[#e7f6f1] border-[#0d7a5f]/25"
      : "bg-[#fbecec] border-[#b92b2b]/25";
  const toneText = isBreakGlass
    ? "text-[#8a4507]"
    : isAllow
      ? "text-[#0a634d]"
      : "text-[#962222]";
  const BadgeIcon = isBreakGlass ? KeyRound : isAllow ? ShieldCheck : ShieldAlert;

  const totalRaw = evaluation.scoreBreakdown.reduce((acc, item) => acc + item.points, 0);
  const scaleMax = Math.max(100, totalRaw);

  return (
    <motion.section
      key={evaluation.evaluationId}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="fg-card overflow-hidden"
      aria-label="Pull request freeze verdict"
    >
      {/* Verdict Header Band */}
      <div className={`border-b px-5 py-5 sm:px-7 sm:py-6 ${toneBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0 max-w-[65ch]">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${toneText} bg-white/80 border border-black/8`}
              >
                <BadgeIcon className="h-3.5 w-3.5 shrink-0" />
                {isBreakGlass
                  ? "Allowed via Break-Glass"
                  : isAllow
                    ? "Merge allowed"
                    : isShaMismatch
                      ? "Blocked: stale lease SHA"
                      : "Merge blocked"}
              </span>
              <span className="font-mono text-xs text-slate-700 bg-white/75 rounded-full px-2.5 py-1 border border-black/8 tabular-nums">
                {evaluation.repo}#{evaluation.prNumber}
              </span>
              <span className="font-mono text-xs text-slate-600 bg-white/60 rounded-full px-2 py-1 border border-black/8 tabular-nums">
                {evaluation.headSha.slice(0, 8)}
              </span>
            </div>

            <h2 className="mt-3 font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.03em] text-slate-950 leading-tight">
              {evaluation.plainEnglishVerdict}
            </h2>
            <p className="mt-2 text-sm sm:text-[15px] text-slate-700 leading-relaxed">
              <InlineCodeText text={evaluation.plainEnglishSummary} />
            </p>

            {/* Human-first links */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href={evaluation.prUrl}
                target="_blank"
                rel="noreferrer"
                className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Open PR #{evaluation.prNumber} on GitHub
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {evaluation.githubCommentUrl && (
                <a
                  href={evaluation.githubCommentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-900 border border-slate-900/15 hover:bg-slate-50"
                >
                  View posted AST comment
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {!isAllow && !evaluation.hasDestructiveDdl && !evaluation.hasIamWildcard && (
                <button
                  type="button"
                  onClick={() => onJumpToBreakGlass(evaluation)}
                  className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-[#a8560b] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#8c4709]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Request 15-min break-glass lease
                </button>
              )}
              {evaluation.activeLease && (
                <button
                  type="button"
                  onClick={() => onTestStaleSha(evaluation)}
                  className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-[#962222] border border-[#b92b2b]/25 hover:bg-[#fbecec]"
                >
                  Test stale commit SHA rejection
                </button>
              )}
            </div>
          </div>

          {/* Right Score Numeral */}
          <div className="shrink-0 rounded-2xl bg-white/90 border border-black/8 px-5 py-4 min-w-[172px]">
            <div className="text-xs font-medium text-slate-600">Blast-radius score</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span
                className={`font-display text-4xl font-bold tracking-[-0.04em] tabular-nums ${toneText}`}
              >
                {evaluation.blastRadiusScore}
              </span>
              <span className="font-mono text-sm text-slate-500 tabular-nums">/ 100</span>
            </div>
            <div className="mt-2 text-xs text-slate-600 tabular-nums">
              Freeze limit: <strong className="text-slate-900">{evaluation.threshold}</strong>
              {totalRaw > 100 && (
                <span className="ml-1 text-slate-500">(raw {totalRaw})</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 sm:p-7 space-y-6">
        {/* Transparent Score Formula Bar */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              How this score was calculated
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {evaluation.filesAnalyzed} {evaluation.filesAnalyzed === 1 ? "file" : "files"} parsed in {evaluation.latencyMs}ms
            </span>
          </div>

          <div className="relative h-4 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-900/6">
            <div className="flex h-full w-full">
              {evaluation.scoreBreakdown.map((item, idx) => {
                const pct = (item.points / scaleMax) * 100;
                const color = SEGMENT_COLORS[item.category] || "#475569";
                return (
                  <div
                    key={`${item.label}-${idx}`}
                    title={`${item.label}: +${item.points} (${item.detail})`}
                    style={{ width: `${pct}%`, backgroundColor: color }}
                    className="h-full border-r border-white/60 last:border-r-0"
                  />
                );
              })}
            </div>
            {/* Freeze Threshold Line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-slate-950"
              style={{ left: `${Math.min(100, (evaluation.threshold / scaleMax) * 100)}%` }}
              title={`Freeze threshold: ${evaluation.threshold}`}
            />
          </div>

          {evaluation.scoreBreakdown.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {evaluation.scoreBreakdown.map((item, idx) => (
                <span
                  key={`${item.label}-chip-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-900/8 px-2.5 py-1 text-xs text-slate-700"
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: SEGMENT_COLORS[item.category] || "#475569" }}
                  />
                  <span className="font-mono text-[11px] font-medium text-slate-900">
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-950 tabular-nums">
                    +{item.points}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-2.5 text-sm text-slate-600">
              No destructive SQL, IAM wildcards, unguarded retry loops, or holiday-protected path changes detected.
            </p>
          )}
        </div>

        {/* Protected Winter-Break Engineers */}
        {evaluation.protectedEngineers.length > 0 && (
          <div className="rounded-xl bg-slate-50 border border-slate-900/8 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Snowflake className="h-4 w-4 text-[#0e6ba8] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Holiday owners protected from 3 AM pages
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  {evaluation.protectedEngineers
                    .map((e) => `${e.name} (${e.oooWindow || "Winter leave"})`)
                    .join(", ")}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-600 shrink-0 tabular-nums">
              Active on-call:{" "}
              <strong className="text-slate-900">
                {evaluation.onCallEngineers.map((e) => e.name).join(", ") || "Skeleton rotation"}
              </strong>
            </div>
          </div>
        )}

        {/* Deterministic AST Findings Table */}
        {evaluation.findings.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <FileCode2 className="h-4 w-4 text-slate-700" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Syntax-tree findings ({evaluation.findings.length})
              </h3>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-900/8">
              <table className="w-full text-left text-sm min-w-[640px]">
                <thead className="bg-slate-50 border-b border-slate-900/8 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3.5">Location</th>
                    <th className="py-2.5 px-3.5">AST node</th>
                    <th className="py-2.5 px-3.5">Evidence</th>
                    <th className="py-2.5 px-3.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/6 bg-white">
                  {evaluation.findings.map((f, idx) => (
                    <tr key={`${f.ruleId}-${f.file}-${f.line}-${idx}`} className="align-top">
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900">
                          {f.file}:{f.line}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
                          {f.parser}
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-800 border border-slate-900/6">
                          {f.astNode}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 max-w-md">
                        <div className="text-xs text-slate-800 leading-relaxed">
                          <InlineCodeText text={f.summary} />
                        </div>
                        {f.snippet && (
                          <code className="mt-1.5 block rounded-md bg-[#0a0f14] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 overflow-x-auto">
                            {f.snippet}
                          </code>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-right whitespace-nowrap font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        +{f.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Expandable Engineering Proof Drawer (Keeps non-dev view calm, gives SDEs full AWS + Cedar evidence) */}
        <div className="border-t border-slate-900/8 pt-4">
          <button
            type="button"
            onClick={() => setProofOpen((v) => !v)}
            aria-expanded={proofOpen}
            className="fg-focus fg-btn-press w-full flex items-center justify-between rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-900/8 px-4 py-3 text-left"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <Database className="h-4 w-4 text-[#0e6ba8]" />
              <span className="font-display text-sm font-semibold text-slate-900">
                AWS engineering proof, Cedar policy trace, and rollback runbook
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {evaluation.cedar.determiningPolicies.join(", ") || "default-deny"}
              </span>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-600 transition-transform duration-200 ${
                proofOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <AnimatePresence initial={false}>
            {proofOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="pt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left: AWS Receipt + Cedar Context */}
                  <div className="min-w-0 rounded-xl bg-[#0a0f14] text-slate-100 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-medium text-sky-300">
                        AWS Cedar WASM trace
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {evaluation.cedar.decision}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-xs font-mono">
                      <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
                        <span className="text-slate-400">Lambda requestId</span>
                        <span className="text-slate-100 truncate">{evaluation.awsRequestId}</span>
                      </div>
                      <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
                        <span className="text-slate-400">DynamoDB audit SK</span>
                        <span className="text-slate-100 truncate">{evaluation.auditKey.sk}</span>
                      </div>
                      <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
                        <span className="text-slate-400">Matching @id</span>
                        <span className="text-emerald-300 truncate">
                          {evaluation.cedar.determiningPolicies.join(", ")}
                        </span>
                      </div>
                      {evaluation.snsMessageId && (
                        <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
                          <span className="text-slate-400 inline-flex items-center gap-1">
                            <Bell className="h-3 w-3" /> SNS MessageId
                          </span>
                          <span className="text-amber-300 truncate">{evaluation.snsMessageId}</span>
                        </div>
                      )}
                    </div>

                    <pre className="rounded-lg bg-black/40 border border-white/10 p-3 font-mono text-[11px] leading-relaxed text-slate-200 overflow-x-auto max-h-56">
                      {JSON.stringify(evaluation.cedar.contextEvaluated, null, 2)}
                    </pre>
                  </div>

                  {/* Right: AST-Grounded Rollback Runbook */}
                  <div className="min-w-0 rounded-xl bg-slate-50 border border-slate-900/8 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Terminal className="h-4 w-4 text-slate-800" />
                      <span className="font-display text-sm font-semibold text-slate-900">
                        Rollback runbook grounded in AST citations
                      </span>
                    </div>
                    <ol className="space-y-3">
                      {evaluation.rollbackRunbook.map((step) => (
                        <li key={step.step} className="rounded-lg bg-white border border-slate-900/8 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-900">
                              {step.step}. <InlineCodeText text={step.title} />
                            </div>
                            {step.citation && (
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {step.citation}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                            <InlineCodeText text={step.detail} />
                          </p>
                          {step.command && (
                            <div className="mt-2 flex items-center gap-2 rounded-md bg-[#0a0f14] px-2.5 py-2 min-w-0">
                              <code className="font-mono text-[11px] text-sky-200 overflow-x-auto flex-1 min-w-0 whitespace-nowrap pb-0.5">
                                {step.command}
                              </code>
                              <button
                                type="button"
                                onClick={() => copyText(`cmd-${step.step}`, step.command!)}
                                className="fg-focus-dark text-slate-400 hover:text-white shrink-0"
                                aria-label="Copy rollback command"
                              >
                                {copiedKey === `cmd-${step.step}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.section>
  );
}
