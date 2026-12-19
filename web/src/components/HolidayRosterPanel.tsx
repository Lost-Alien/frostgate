"use client";

import React, { useState, useEffect } from "react";
import { Users, Save, Snowflake, RotateCcw } from "lucide-react";
import { DEMO_REPO, saveConfig, resetConfig } from "@/lib/api";
import type { FreezeConfig, RosterStatus } from "@/lib/types";

interface Props {
  config: FreezeConfig | null;
  onConfigSaved: (config: FreezeConfig) => void;
  onConfigReset?: (config: FreezeConfig) => void;
}

export function HolidayRosterPanel({ config, onConfigSaved, onConfigReset }: Props) {
  const [draft, setDraft] = useState<FreezeConfig | null>(config);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  if (!draft) {
    return (
      <div className="fg-card p-6 animate-pulse">
        <div className="h-5 w-48 rounded bg-slate-200" />
        <div className="mt-4 space-y-2">
          <div className="h-10 rounded bg-slate-100" />
          <div className="h-10 rounded bg-slate-100" />
        </div>
      </div>
    );
  }

  const toggleMemberStatus = (id: string) => {
    setSavedNotice(null);
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        roster: prev.roster.map((m) => {
          if (m.id !== id) return m;
          const next: RosterStatus = m.status === "WINTER_OOO" ? "ON_CALL" : "WINTER_OOO";
          return { ...m, status: next };
        }),
      };
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    try {
      const { updatedAtIso: _omit, ...payload } = draft;
      const { data } = await saveConfig(payload);
      onConfigSaved(data.config);
      setSavedNotice("Saved to DynamoDB. Re-run any PR check to see the updated score.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save freeze config.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!draft) return;
    setError(null);
    setSavedNotice(null);
    setResetting(true);
    try {
      const { data } = await resetConfig(draft.repo || DEMO_REPO);
      setDraft(data.config);
      if (onConfigReset) onConfigReset(data.config);
      else onConfigSaved(data.config);
      setSavedNotice("Sandbox restored to default winter freeze state and any active lease revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset sandbox config.");
    } finally {
      setResetting(false);
    }
  };

  return (
    <section className="fg-card p-5 sm:p-6" aria-label="Holiday freeze calendar and roster">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-slate-950 flex items-center gap-2">
            <Users className="h-4 w-4 text-[#0e6ba8]" />
            Holiday freeze calendar & roster
          </h2>
          <p className="mt-1 text-xs text-slate-600 max-w-[60ch]">
            Toggle owners between winter leave and on-call, or disable the freeze window. Persists directly to DynamoDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            disabled={saving || resetting}
            className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-900/15 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? "Resetting..." : "Reset defaults"}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || resetting}
            className="fg-btn-press fg-focus inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save to DynamoDB"}
          </button>
        </div>
      </div>

      {/* Window Controls */}
      <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 border border-slate-900/8 px-4 py-3">
        <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-900">
          <input
            type="checkbox"
            checked={draft.freezeActive}
            onChange={(e) => {
              setSavedNotice(null);
              setDraft({ ...draft, freezeActive: e.target.checked });
            }}
            className="h-4 w-4 rounded border-slate-300 accent-[#0e6ba8]"
          />
          <Snowflake className="h-3.5 w-3.5 text-[#0e6ba8]" />
          Winter Freeze Active ({draft.windowLabel})
        </label>

        <label className="flex items-center gap-2.5 text-xs text-slate-700">
          <span>Risk threshold</span>
          <input
            type="range"
            min={20}
            max={90}
            step={5}
            value={draft.blastRadiusThreshold}
            onChange={(e) => {
              setSavedNotice(null);
              setDraft({ ...draft, blastRadiusThreshold: Number(e.target.value) });
            }}
            className="accent-[#0e6ba8] w-28"
          />
          <span className="font-mono font-semibold text-slate-950 tabular-nums w-7">
            {draft.blastRadiusThreshold}
          </span>
        </label>
      </div>

      {/* Roster Rows */}
      <div className="mt-4 divide-y divide-slate-900/6 border border-slate-900/8 rounded-xl overflow-hidden">
        {draft.roster.map((member) => {
          const ooo = member.status === "WINTER_OOO";
          const handleReset = async () => {
    if (!draft) return;
    setError(null);
    setSavedNotice(null);
    setResetting(true);
    try {
      const { data } = await resetConfig(draft.repo || DEMO_REPO);
      setDraft(data.config);
      if (onConfigReset) onConfigReset(data.config);
      else onConfigSaved(data.config);
      setSavedNotice("Sandbox restored to default winter freeze state and any active lease revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset sandbox config.");
    } finally {
      setResetting(false);
    }
  };

  return (
            <div
              key={member.id}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3 bg-white"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">{member.name}</div>
                <div className="text-xs text-slate-600">
                  {member.role}
                  <span className="mx-1.5 text-slate-300">/</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {member.ownsPaths.join(", ")}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleMemberStatus(member.id)}
                className={`fg-btn-press fg-focus shrink-0 rounded-full px-3 py-1 text-xs font-medium border ${
                  ooo
                    ? "bg-[#eef5fa] text-[#0e6ba8] border-[#0e6ba8]/25 hover:bg-[#e1edf7]"
                    : "bg-[#e7f6f1] text-[#0a634d] border-[#0d7a5f]/25 hover:bg-[#d8f0e7]"
                }`}
              >
                {ooo ? `Winter leave (${member.oooWindow || "Dec 18–Jan 2"})` : "On-call active"}
              </button>
            </div>
          );
        })}
      </div>

      {savedNotice && (
        <p className="mt-3 text-xs font-medium text-[#0a634d]">{savedNotice}</p>
      )}
      {error && (
        <p className="mt-3 text-xs font-medium text-[#962222]">{error}</p>
      )}
    </section>
  );
}
