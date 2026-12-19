"use client";

import React, { useState } from "react";
import { motion } from "motion/react";
import { History, RefreshCw } from "lucide-react";
import type { EvaluationResult } from "@/lib/types";

type FilterMode = "ALL" | "ALLOW" | "DENY";

interface Props {
  records: EvaluationResult[];
  tableName: string;
  loading: boolean;
  onRefresh: () => void;
  onSelectRecord: (record: EvaluationResult) => void;
}

export function AuditLedgerTable({
  records,
  tableName,
  loading,
  onRefresh,
  onSelectRecord,
}: Props) {
  const [filter, setFilter] = useState<FilterMode>("ALL");

  const filtered = records.filter((r) => {
    if (filter === "ALL") return true;
    return r.decision === filter;
  });

  const filters: Array<{ id: FilterMode; label: string }> = [
    { id: "ALL", label: "All" },
    { id: "DENY", label: "Blocked" },
    { id: "ALLOW", label: "Allowed" },
  ];

  return (
    <section className="fg-card p-5 sm:p-6" aria-label="Immutable DynamoDB audit ledger">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-slate-950 flex items-center gap-2">
            <History className="h-4 w-4 text-[#0e6ba8]" />
            Append-only audit ledger
          </h2>
          <p className="mt-1 text-xs text-slate-600 font-mono">
            DynamoDB table: {tableName} · click any row to inspect full trace
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-900/6">
            {filters.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`relative px-2.5 py-1 text-xs font-medium rounded-md fg-focus ${
                    active ? "text-slate-950" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="auditFilterPill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-md bg-white shadow-sm border border-slate-900/6"
                    />
                  )}
                  <span className="relative z-10">{f.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh audit ledger"
            className="fg-btn-press fg-focus inline-flex items-center justify-center rounded-lg border border-slate-900/12 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-900/8">
        <table className="w-full text-left text-xs min-w-[660px]">
          <thead className="bg-slate-50 border-b border-slate-900/8 text-slate-600 font-medium">
            <tr>
              <th className="py-2.5 px-3.5">Evaluated (UTC)</th>
              <th className="py-2.5 px-3.5">PR / Commit</th>
              <th className="py-2.5 px-3.5">Verdict</th>
              <th className="py-2.5 px-3.5">Cedar Policy ID</th>
              <th className="py-2.5 px-3.5 text-right">Risk</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/6 bg-white">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 px-3.5 text-center text-slate-500">
                  No audit entries match this filter yet.
                </td>
              </tr>
            ) : (
              filtered.map((rec) => {
                const allow = rec.decision === "ALLOW";
                return (
                  <tr
                    key={`${rec.auditKey.sk}`}
                    onClick={() => onSelectRecord(rec)}
                    className="cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {rec.evaluatedAtIso.replace("T", " ").slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span className="font-mono font-medium text-slate-900">
                        #{rec.prNumber}
                      </span>
                      <span className="ml-2 font-mono text-slate-500">
                        {rec.headSha.slice(0, 8)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          allow
                            ? "bg-[#e7f6f1] text-[#0a634d]"
                            : "bg-[#fbecec] text-[#962222]"
                        }`}
                      >
                        {rec.decision}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-slate-700 truncate max-w-[260px]">
                      {rec.cedar.determiningPolicies.join(", ") || "default-deny"}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {rec.blastRadiusScore} / 100
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
