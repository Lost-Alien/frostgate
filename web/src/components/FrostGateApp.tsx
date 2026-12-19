"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  Shield,
  Snowflake,
  ArrowUpRight,
  Search,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  DEMO_REPO,
  PRESET_PRS,
  evaluatePr,
  fetchActiveLease,
  fetchAuditLedger,
  fetchConfig,
  fetchHealth,
} from "@/lib/api";
import type {
  BreakGlassLease,
  EvaluationResult,
  FreezeConfig,
  HealthResponse,
} from "@/lib/types";
import { PrGateEvaluator } from "./PrGateEvaluator";
import { BreakGlassPanel } from "./BreakGlassPanel";
import { HolidayRosterPanel } from "./HolidayRosterPanel";
import { AuditLedgerTable } from "./AuditLedgerTable";

export function FrostGateApp() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLatency, setHealthLatency] = useState<number | null>(null);
  const [config, setConfig] = useState<FreezeConfig | null>(null);
  const [activeLease, setActiveLease] = useState<BreakGlassLease | null>(null);
  const [auditRecords, setAuditRecords] = useState<EvaluationResult[]>([]);
  const [auditTable, setAuditTable] = useState("FrostGateTable-prod");
  const [auditLoading, setAuditLoading] = useState(false);

  const [selectedPreset, setSelectedPreset] = useState<string>("pr-1");
  const [customUrl, setCustomUrl] = useState("");
  const [postComment, setPostComment] = useState(false);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [toast, setToast] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const [leaseTargetPr, setLeaseTargetPr] = useState(2);
  const [leaseTargetSha, setLeaseTargetSha] = useState("");

  const showToast = useCallback((tone: "ok" | "error", text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => setToast(null), 4200);
  }, []);

  const refreshAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const { data } = await fetchAuditLedger(DEMO_REPO, 20);
      setAuditRecords(data.records);
      setAuditTable(data.tableName);
    } catch {
      // Surface initial errors in main toast only
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const runCheck = useCallback(
    async (opts: {
      repo?: string;
      prNumber?: number;
      prUrl?: string;
      overrideHeadSha?: string;
      withComment?: boolean;
    }) => {
      setEvalLoading(true);
      try {
        const { data } = await evaluatePr({
          repo: opts.repo,
          prNumber: opts.prNumber,
          prUrl: opts.prUrl,
          overrideHeadSha: opts.overrideHeadSha,
          postComment: Boolean(opts.withComment),
        });
        setEvaluation(data);
        if (data.activeLease) setActiveLease(data.activeLease);
        if (data.prNumber === 2 && !opts.overrideHeadSha) {
          setLeaseTargetPr(2);
          setLeaseTargetSha(data.headSha);
        }
        void refreshAudit();
        if (opts.overrideHeadSha) {
          showToast(
            "ok",
            `Tested mutated SHA ${opts.overrideHeadSha.slice(0, 8)}: Cedar returned ${data.decision}.`
          );
        } else if (data.githubCommentUrl) {
          showToast("ok", `Evaluated PR #${data.prNumber} and updated GitHub comment.`);
        }
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "Gate evaluation failed.");
      } finally {
        setEvalLoading(false);
      }
    },
    [refreshAudit, showToast]
  );

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [h, cfg, lease, audit] = await Promise.all([
          fetchHealth(),
          fetchConfig(DEMO_REPO),
          fetchActiveLease(DEMO_REPO),
          fetchAuditLedger(DEMO_REPO, 20),
        ]);
        if (cancelled) return;
        setHealth(h.data);
        setHealthLatency(h.latencyMs);
        setConfig(cfg.data.config);
        setActiveLease(lease.data.activeLease);
        setAuditRecords(audit.data.records);
        setAuditTable(audit.data.tableName);
        if (audit.data.records.length > 0) {
          const pr2Real = audit.data.records.find(
            (r) => r.prNumber === 2 && r.breakGlassStatus !== "SHA_MISMATCH"
          );
          if (pr2Real) {
            setLeaseTargetPr(2);
            setLeaseTargetSha(pr2Real.headSha);
          }
          const pr1 = audit.data.records.find((r) => r.prNumber === 1);
          setEvaluation(pr1 ?? audit.data.records[0]!);
        } else {
          void runCheck({ repo: DEMO_REPO, prNumber: 1 });
        }
      } catch (err) {
        if (!cancelled) {
          showToast(
            "error",
            err instanceof Error ? err.message : "Could not reach FrostGate API on AWS."
          );
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [runCheck, showToast]);

  const protectedCount =
    config?.roster.filter((m) => m.status === "WINTER_OOO").length ?? 4;
  const onCallCount =
    config?.roster.filter((m) => m.status === "ON_CALL").length ?? 1;

  const handlePresetClick = (preset: (typeof PRESET_PRS)[number]) => {
    setSelectedPreset(preset.id);
    setCustomUrl("");
    void runCheck({
      repo: DEMO_REPO,
      prNumber: preset.prNumber,
      withComment: postComment,
    });
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    setSelectedPreset("custom");
    void runCheck({ prUrl: trimmed, withComment: postComment });
  };

  const handleJumpToBreakGlass = (ev: EvaluationResult) => {
    setLeaseTargetPr(ev.prNumber);
    setLeaseTargetSha(ev.headSha);
    document.getElementById("break-glass-section")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleTestStaleSha = (ev: EvaluationResult) => {
    const mutated = ev.headSha.startsWith("dead") ? "cafebabe99999999111122223333444455556666" : "deadbeef99999999111122223333444455556666";
    void runCheck({
      repo: ev.repo,
      prNumber: ev.prNumber,
      overrideHeadSha: mutated,
    });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#f4f6f9]">
        {/* Arctic Obsidian Command Header */}
        <header className="bg-[#0a0f14] text-slate-100 border-b border-white/10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            {/* Top utility bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0e6ba8]/25 border border-sky-400/30 text-sky-300">
                  <Shield className="h-4 w-4" />
                </span>
                <span className="font-display text-lg font-semibold tracking-[-0.02em] text-white">
                  FrostGate
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/8 border border-white/12 px-3 py-1 text-slate-200 tabular-nums">
                  <Snowflake className="h-3.5 w-3.5 text-sky-300" />
                  {config?.freezeActive !== false
                    ? `${config?.windowLabel || "Dec 18 – Jan 2"} · ${protectedCount} protected · ${onCallCount} on-call`
                    : "Freeze window paused"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 px-3 py-1 font-mono text-[11px] text-emerald-200 tabular-nums">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {health
                    ? `AWS ${health.region}${healthLatency !== null ? ` · ${healthLatency}ms` : ""}`
                    : "Connecting AWS..."}
                </span>
              </div>
            </div>

            {/* Hero Control Band */}
            <div className="py-8 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7">
                <h1 className="font-display text-3xl sm:text-[40px] font-semibold tracking-[-0.035em] leading-[1.08] text-white">
                  Stop risky deploys before they wake someone on winter leave.
                </h1>
                <p className="mt-3 text-sm sm:text-[15px] text-slate-300 max-w-[58ch] leading-relaxed">
                  FrostGate inspects real GitHub pull requests with AST parsers, enforces holiday rules in AWS Cedar, and locks emergency overrides with DynamoDB TTL leases.
                </p>
              </div>

              {/* Quick PR Picker */}
              <div className="lg:col-span-5 flex flex-col gap-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {PRESET_PRS.map((preset) => {
                    const active = selectedPreset === preset.id;
                    const dotColor =
                      preset.expectedTone === "block"
                        ? "bg-rose-400"
                        : preset.expectedTone === "amber"
                          ? "bg-amber-400"
                          : "bg-emerald-400";
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handlePresetClick(preset)}
                        className={`fg-btn-press fg-focus-dark relative rounded-xl px-2.5 py-2.5 text-left border ${
                          active
                            ? "bg-white/14 border-sky-300/60 text-white"
                            : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotColor}`} />
                          <span className="truncate">PR #{preset.prNumber}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                          {preset.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleCustomSubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="url"
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://github.com/owner/repo/pull/12"
                      aria-label="Custom GitHub pull request URL"
                      className="fg-focus-dark w-full rounded-xl bg-white/8 border border-white/14 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-400 font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={evalLoading}
                    className="fg-btn-press fg-focus-dark shrink-0 rounded-xl bg-[#0e6ba8] hover:bg-[#1279bd] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {evalLoading ? "Checking..." : "Check PR"}
                  </button>
                </form>

                <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={postComment}
                    onChange={(e) => setPostComment(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-white/20 accent-[#0e6ba8]"
                  />
                  Post updated AST review comment back to GitHub
                </label>
              </div>
            </div>
          </div>
        </header>

        {/* Operational Main Canvas */}
        <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-7 sm:py-9 space-y-6 flex-1">
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              role="status"
              className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center gap-2 ${
                toast.tone === "ok"
                  ? "bg-[#e7f6f1] border-[#0d7a5f]/25 text-[#0a634d]"
                  : "bg-[#fbecec] border-[#b92b2b]/25 text-[#962222]"
              }`}
            >
              {toast.tone === "ok" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </motion.div>
          )}

          {/* 1. Primary PR Gate Verdict & Transparent Breakdown */}
          <PrGateEvaluator
            evaluation={evaluation}
            loading={evalLoading}
            onJumpToBreakGlass={handleJumpToBreakGlass}
            onTestStaleSha={handleTestStaleSha}
          />

          {/* 2. Break-Glass Lease & Concurrency Verifier */}
          <BreakGlassPanel
            activeLease={activeLease}
            targetPrNumber={leaseTargetPr}
            targetHeadSha={leaseTargetSha}
            onLeaseChanged={(lease, msg) => {
              setActiveLease(lease);
              showToast("ok", msg);
            }}
            onReevaluateTarget={(prNum) => {
              setSelectedPreset(`pr-${prNum}`);
              void runCheck({ repo: DEMO_REPO, prNumber: prNum });
            }}
          />

          {/* 3. Holiday Roster + Immutable Audit Ledger */}
          <HolidayRosterPanel
            config={config}
            onConfigSaved={(updated) => {
              setConfig(updated);
              showToast("ok", "Freeze config updated in DynamoDB.");
            }}
            onConfigReset={(updated) => {
              setConfig(updated);
              setActiveLease(null);
              showToast("ok", "Sandbox reset to default winter freeze state.");
            }}
          />

          <AuditLedgerTable
            records={auditRecords}
            tableName={auditTable}
            loading={auditLoading}
            onRefresh={() => void refreshAudit()}
            onSelectRecord={(rec) => {
              setEvaluation(rec);
              window.scrollTo({ top: 180, behavior: "smooth" });
            }}
          />
        </main>

        {/* Clean Footer */}
        <footer className="border-t border-slate-900/8 bg-white">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-600">
            <div>
              © 2026 Dev Kumar Sharma (<span className="font-mono">Lost-Alien</span>) · Built for WeMakeDevs × AWS Winter Hacks
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href={`https://github.com/${DEMO_REPO}`}
                target="_blank"
                rel="noreferrer"
                className="fg-focus inline-flex items-center gap-1 hover:text-slate-950 font-medium"
              >
                Demo repo
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://github.com/Lost-Alien/frostgate"
                target="_blank"
                rel="noreferrer"
                className="fg-focus inline-flex items-center gap-1 hover:text-slate-950 font-medium"
              >
                FrostGate source
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
              <span className="font-mono text-[11px] text-slate-500">
                ap-south-1 · Cedar WASM · DynamoDB TTL
              </span>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
