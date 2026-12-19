"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Lock, Trash2, Zap, CheckCircle2, AlertTriangle, Copy, Check } from "lucide-react";
import {
  DEMO_REPO,
  acquireLease,
  revokeLease,
  runLeaseRaceTest,
} from "@/lib/api";
import type { BreakGlassLease, RaceTestResult } from "@/lib/types";

interface Props {
  activeLease: BreakGlassLease | null;
  targetPrNumber: number;
  targetHeadSha: string;
  onLeaseChanged: (lease: BreakGlassLease | null, message: string) => void;
  onReevaluateTarget: (prNumber: number) => void;
}

export function BreakGlassPanel({
  activeLease,
  targetPrNumber,
  targetHeadSha,
  onLeaseChanged,
  onReevaluateTarget,
}: Props) {
  const [prNumber, setPrNumber] = useState(targetPrNumber || 2);
  const [headSha, setHeadSha] = useState(targetHeadSha || "");
  const [holder, setHolder] = useState("rohan-oncall");
  const [approver, setApprover] = useState("ananya-billing-lead");
  const [incidentId, setIncidentId] = useState("SEV1-2041");
  const [reason, setReason] = useState("Checkout returning 500 on NaN promo discount during winter peak");
  const [ttlMinutes, setTtlMinutes] = useState(15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snsReceipt, setSnsReceipt] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);

  const [raceBusy, setRaceBusy] = useState(false);
  const [raceResult, setRaceResult] = useState<RaceTestResult | null>(null);
  const [raceError, setRaceError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyRequestId = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  useEffect(() => {
    if (targetPrNumber) setPrNumber(targetPrNumber);
    if (targetHeadSha) setHeadSha(targetHeadSha);
  }, [targetPrNumber, targetHeadSha]);

  useEffect(() => {
    if (!activeLease) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, activeLease.expiresAtEpoch - Math.floor(Date.now() / 1000));
      setRemainingSec(left);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeLease]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleAcquire = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { data } = await acquireLease({
        repo: DEMO_REPO,
        prNumber: Number(prNumber),
        headSha: headSha.trim(),
        holder: holder.trim(),
        approver: approver.trim(),
        incidentId: incidentId.trim(),
        reason: reason.trim(),
        ttlMinutes: Number(ttlMinutes),
      });
      setSnsReceipt(data.sns.messageId);
      onLeaseChanged(data.lease, `Break-glass lease ${data.lease.incidentId} granted for ${data.lease.headSha.slice(0, 8)}.`);
      onReevaluateTarget(data.lease.prNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not acquire lease.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setError(null);
    setBusy(true);
    try {
      await revokeLease(DEMO_REPO);
      setSnsReceipt(null);
      onLeaseChanged(null, "Break-glass lease revoked; winter freeze locked back.");
      onReevaluateTarget(prNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke lease.");
    } finally {
      setBusy(false);
    }
  };

  const handleRace = async () => {
    setRaceError(null);
    setRaceBusy(true);
    try {
      const sha = headSha.trim().length >= 7 ? headSha.trim() : "996f479a43a38bd6b0aa2854eb761087584621af";
      const { data } = await runLeaseRaceTest({
        repo: DEMO_REPO,
        prNumber: Number(prNumber) || 2,
        headSha: sha,
      });
      setRaceResult(data);
    } catch (err) {
      setRaceError(err instanceof Error ? err.message : "Race test failed.");
    } finally {
      setRaceBusy(false);
    }
  };

  return (
    <section
      id="break-glass-section"
      className="grid grid-cols-1 lg:grid-cols-2 gap-5"
      aria-label="Break-glass leases and concurrency verifier"
    >
      {/* Left: Single-use SHA-scoped Break-Glass Lease */}
      <div className="fg-card p-5 sm:p-6 flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-slate-950 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#a8560b]" />
              Emergency break-glass lease
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-[52ch]">
              Issues one time-boxed override bound to exact (repo, PR, commit SHA). DynamoDB TTL automatically re-locks the freeze when it expires.
            </p>
          </div>
          {activeLease && remainingSec > 0 && (
            <div className="shrink-0 rounded-xl bg-[#fdf3e6] border border-[#a8560b]/25 px-3 py-1.5 text-right">
              <div className="text-[10px] font-medium text-[#8a4507]">Auto-lock TTL</div>
              <div className="font-mono text-base font-semibold text-[#8a4507] tabular-nums">
                {formatTimer(remainingSec)}
              </div>
            </div>
          )}
        </div>

        {activeLease ? (
          <div className="mt-5 flex-1 flex flex-col justify-between gap-4">
            <div className="rounded-xl bg-[#fdf3e6]/70 border border-[#a8560b]/25 p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Incident</span>
                <span className="font-mono font-semibold text-slate-950">{activeLease.incidentId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Scoped target</span>
                <span className="font-mono text-slate-900">
                  PR #{activeLease.prNumber} @ {activeLease.headSha.slice(0, 8)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Holder / Approver</span>
                <span className="text-slate-900">
                  {activeLease.holder} / {activeLease.approver}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Reason</span>
                <span className="text-slate-800 text-right max-w-[260px]">{activeLease.reason}</span>
              </div>
              <div className="flex justify-between gap-2 pt-1.5 border-t border-[#a8560b]/15">
                <span className="text-slate-600">DynamoDB TTL epoch</span>
                <span className="font-mono text-slate-800 tabular-nums">{activeLease.ttlEpoch}</span>
              </div>
              {(snsReceipt || activeLease.snsMessageId) && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">SNS escalation ID</span>
                  <span className="font-mono text-[11px] text-slate-800 truncate max-w-[210px]">
                    {snsReceipt || activeLease.snsMessageId}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => onReevaluateTarget(activeLease.prNumber)}
                className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0e6ba8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0b5688] disabled:opacity-60"
              >
                Re-check PR #{activeLease.prNumber} with lease
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRevoke}
                className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-medium text-[#962222] border border-[#b92b2b]/25 hover:bg-[#fbecec] disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {busy ? "Revoking..." : "Revoke & re-lock freeze"}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAcquire} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">PR #</span>
                <input
                  type="number"
                  min={1}
                  value={prNumber}
                  onChange={(e) => setPrNumber(Number(e.target.value))}
                  required
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-[11px] font-medium text-slate-600">Pinned commit SHA</span>
                <input
                  type="text"
                  value={headSha}
                  onChange={(e) => setHeadSha(e.target.value)}
                  placeholder="996f479a..."
                  required
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">Incident ID</span>
                <input
                  type="text"
                  value={incidentId}
                  onChange={(e) => setIncidentId(e.target.value)}
                  required
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">Approver</span>
                <input
                  type="text"
                  value={approver}
                  onChange={(e) => setApprover(e.target.value)}
                  required
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">TTL (minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={ttlMinutes}
                  onChange={(e) => setTtlMinutes(Number(e.target.value))}
                  required
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">On-call holder</span>
                <input
                  type="text"
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                  required
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-[11px] font-medium text-slate-600">Emergency justification</span>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  minLength={10}
                  className="fg-focus mt-1 w-full rounded-lg border border-slate-900/15 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </label>
            </div>

            {error && (
              <div className="rounded-lg bg-[#fbecec] border border-[#b92b2b]/25 px-3 py-2 text-xs text-[#962222]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !headSha.trim()}
              className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {busy ? "Writing conditional lock..." : "Acquire atomic break-glass lease"}
            </button>
          </form>
        )}
      </div>

      {/* Right: Live DynamoDB Concurrency Race Verifier */}
      <div className="fg-card p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-slate-950 flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#0e6ba8]" />
            Concurrent lock verifier
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-[56ch]">
            Fires two simultaneous <code className="font-mono text-[11px] text-slate-800">PutItem</code> calls against live AWS DynamoDB using{" "}
            <code className="font-mono text-[11px] text-slate-800">attribute_not_exists(pk)</code>. Exactly one engineer acquires the lock; the second receives{" "}
            <code className="font-mono text-[11px] text-slate-800">409 Conflict</code>.
          </p>

          <button
            type="button"
            disabled={raceBusy}
            onClick={handleRace}
            className="fg-btn-press fg-focus mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0e6ba8] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b5688] disabled:opacity-60"
          >
            <Zap className="h-3.5 w-3.5" />
            {raceBusy ? "Racing DynamoDB ap-south-1..." : "Fire 2 simultaneous claims"}
          </button>

          {raceError && (
            <div className="mt-3 rounded-lg bg-[#fbecec] border border-[#b92b2b]/25 px-3 py-2 text-xs text-[#962222]">
              {raceError}
            </div>
          )}
        </div>

        {raceResult ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {raceResult.contenders.map((c) => {
                const won = c.acquired;
                return (
                  <div
                    key={c.contender}
                    className={`rounded-xl border p-3.5 ${
                      won
                        ? "bg-[#e7f6f1] border-[#0d7a5f]/25"
                        : "bg-[#fbecec] border-[#b92b2b]/25"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                        {c.contender}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                          won
                            ? "bg-white text-[#0a634d]"
                            : "bg-white text-[#962222]"
                        }`}
                      >
                        {won ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        HTTP {c.statusCode}
                      </span>
                    </div>
                    <div className="mt-2 text-xs font-medium text-slate-800">
                      {won ? "Lock acquired in DynamoDB" : c.errorCode || "Rejected cleanly"}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-600 tabular-nums">
                      <span>DynamoDB latency</span>
                      <span className="font-semibold text-slate-900">{c.latencyMs}ms</span>
                    </div>
                    <div className="mt-2 rounded-lg bg-white/75 border border-black/8 px-2 py-1.5 flex items-start justify-between gap-2">
                      <span className="font-mono text-[10px] leading-snug text-slate-700 break-all">
                        {c.awsRequestId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyRequestId(c.contender, c.awsRequestId)}
                        aria-label={`Copy Request ID for ${c.contender}`}
                        className="fg-focus shrink-0 text-slate-500 hover:text-slate-900 mt-0.5"
                      >
                        {copiedId === c.contender ? (
                          <Check className="h-3 w-3 text-[#0a634d]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-900/8 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600">
              <span>
                Invariant:{" "}
                <strong className={raceResult.invariantHeld ? "text-[#0a634d]" : "text-[#962222]"}>
                  {raceResult.winnerCount} winner / {raceResult.conflictCount} conflict
                </strong>
              </span>
              <span className="truncate max-w-[260px]">pk={raceResult.pk}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-900/15 p-5 text-xs text-slate-600">
            Click the button above to execute a real isolated race on DynamoDB (<code className="font-mono text-[11px]">LEASE#RACE#*</code>, auto-cleaned by TTL in 5 minutes).
          </div>
        )}
      </div>
    </section>
  );
}
