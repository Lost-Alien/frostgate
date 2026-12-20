"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import "@cloudscape-design/global-styles/index.css";
import { applyMode, Mode, setThemeClass, Theme } from "@cloudscape-design/global-styles";
import { I18nProvider } from "@cloudscape-design/components/i18n";
import enMessages from "@cloudscape-design/components/i18n/messages/all.en";
import TopNavigation, { type TopNavigationProps } from "@cloudscape-design/components/top-navigation";
import AppLayout from "@cloudscape-design/components/app-layout";
import SideNavigation, { type SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import BreadcrumbGroup, { type BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";
import Flashbar, { type FlashbarProps } from "@cloudscape-design/components/flashbar";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import {
  DEMO_REPO,
  PRESET_PRS,
  evaluatePr,
  fetchActiveLease,
  fetchAuditLedger,
  fetchConfig,
  fetchHealth,
  resetConfig,
} from "@/lib/api";
import type {
  BreakGlassLease,
  EvaluationResult,
  FreezeConfig,
  HealthResponse,
} from "@/lib/types";
import { HelpDrawerContent } from "./HelpDrawerContent";
import { PrGateEvaluator } from "./PrGateEvaluator";
import {
  BreakGlassSection,
  DEFAULT_PR2_NUMBER,
  DEFAULT_PR2_SHA,
} from "./BreakGlassSection";
import { HolidayRosterSection } from "./HolidayRosterSection";
import { AuditLedgerSection } from "./AuditLedgerSection";
import {
  InteractiveGuidePanel,
  type GuideMissionId,
} from "./InteractiveGuidePanel";

const EXTERNAL_SAMPLE_PR_URL = "https://github.com/cedar-policy/cedar/pull/2780";

export function FrostGateConsole() {
  const [mounted, setMounted] = useState(false);
  const [colorMode, setColorMode] = useState<Mode>(Mode.Light);
  const [navigationOpen, setNavigationOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [completedMissions, setCompletedMissions] = useState<
    Record<GuideMissionId, boolean>
  >({
    pr1: false,
    pr3: false,
    external: false,
    breakglass: false,
    stale_sha: false,
    race: false,
    roster_audit: false,
  });
  const [activeHref, setActiveHref] = useState("#pr-gate-evaluator");

  const markMission = useCallback((id: GuideMissionId) => {
    setCompletedMissions((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLatency, setHealthLatency] = useState<number | null>(null);
  const [config, setConfig] = useState<FreezeConfig | null>(null);
  const [activeLease, setActiveLease] = useState<BreakGlassLease | null>(null);
  const [auditRecords, setAuditRecords] = useState<EvaluationResult[]>([]);
  const [auditTable, setAuditTable] = useState("FrostGateTable-prod");
  const [auditLoading, setAuditLoading] = useState(false);

  const [selectedPreset, setSelectedPreset] = useState<string | null>("pr-1");
  const [customUrlSync, setCustomUrlSync] = useState({ value: "", version: 0 });
  const [customUrlError, setCustomUrlError] = useState<string | null>(null);
  const [postComment, setPostComment] = useState(false);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);

  const syncCustomUrl = useCallback((value: string) => {
    setCustomUrlSync((prev) => ({ value, version: prev.version + 1 }));
  }, []);

  const clearCustomUrlError = useCallback(() => {
    setCustomUrlError(null);
  }, []);

  const [leaseTargetPr, setLeaseTargetPr] = useState<number>(DEFAULT_PR2_NUMBER);
  const [leaseTargetSha, setLeaseTargetSha] = useState<string>(DEFAULT_PR2_SHA);
  const [resettingGlobal, setResettingGlobal] = useState(false);

  const [notifications, setNotifications] = useState<FlashbarProps.MessageDefinition[]>([]);

  // Render Cloudscape strictly after client hydration to prevent React #418 ID/measurement mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  // Apply Cloudscape Visual Refresh + Light/Dark mode safely on client
  useEffect(() => {
    if (!mounted) return;
    setThemeClass(Theme.VisualRefresh);
    applyMode(colorMode);
  }, [colorMode, mounted]);

  // Collapse left nav automatically on small viewports; support #guide / ?guide=1 deep link
  useEffect(() => {
    if (typeof window !== "undefined") {
      if (window.innerWidth < 960) {
        setNavigationOpen(false);
      }
      if (
        window.location.hash === "#guide" ||
        window.location.search.includes("guide=1")
      ) {
        setGuideOpen(true);
        setActiveHref("#interactive-guide");
      }
    }
  }, []);

  const pushFlash = useCallback(
    (type: FlashbarProps.Type, header: string, content?: string) => {
      const id = `flash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setNotifications((prev) => [
        {
          id,
          type,
          header,
          content,
          dismissible: true,
          dismissLabel: "Dismiss message",
          onDismiss: () => setNotifications((list) => list.filter((item) => item.id !== id)),
        },
        ...prev.slice(0, 2),
      ]);
    },
    []
  );

  const refreshAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const { data } = await fetchAuditLedger(DEMO_REPO, 30);
      setAuditRecords(data.records);
      setAuditTable(data.tableName);
    } catch {
      // Keep initial errors consolidated in main flashbar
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
        if (opts.overrideHeadSha && data.breakGlassStatus === "SHA_MISMATCH") {
          markMission("stale_sha");
        } else if (data.repo.toLowerCase() !== DEMO_REPO.toLowerCase()) {
          markMission("external");
        } else if (data.prNumber === 1) {
          markMission("pr1");
        } else if (data.prNumber === 3) {
          markMission("pr3");
        } else if (data.prNumber === 2 && data.breakGlassStatus === "VALID_ACTIVE") {
          markMission("breakglass");
        }
        if (data.repo.toLowerCase() === DEMO_REPO.toLowerCase()) {
          setActiveLease(data.activeLease);
        }
        void refreshAudit();
        if (opts.overrideHeadSha) {
          pushFlash(
            data.decision === "DENY" ? "warning" : "info",
            `Stale SHA simulation (${opts.overrideHeadSha.slice(0, 8)}): Cedar returned ${data.decision}`,
            data.plainEnglishSummary
          );
        } else if (data.githubCommentUrl) {
          pushFlash(
            "success",
            `Evaluated PR #${data.prNumber} and updated AST review comment on GitHub.`
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not reach FrostGate API on AWS.";
        if (opts.prUrl) {
          setCustomUrlError(msg);
        }
        pushFlash("error", "PR evaluation failed", msg);
      } finally {
        setEvalLoading(false);
      }
    },
    [markMission, pushFlash, refreshAudit]
  );

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [h, cfg, lease, audit] = await Promise.all([
          fetchHealth(),
          fetchConfig(DEMO_REPO),
          fetchActiveLease(DEMO_REPO),
          fetchAuditLedger(DEMO_REPO, 30),
        ]);
        if (cancelled) return;
        setHealth(h.data);
        setHealthLatency(h.latencyMs);
        setConfig(cfg.data.config);
        setActiveLease(lease.data.activeLease);
        setAuditRecords(audit.data.records);
        setAuditTable(audit.data.tableName);
        if (audit.data.records.length > 0) {
          const pr1 = audit.data.records.find((r) => r.prNumber === 1);
          setEvaluation(pr1 ?? audit.data.records[0]!);
        } else {
          void runCheck({ repo: DEMO_REPO, prNumber: 1 });
        }
      } catch (err) {
        if (!cancelled) {
          pushFlash(
            "error",
            "Could not reach FrostGate API",
            err instanceof Error ? err.message : "Check API Gateway status in ap-south-1."
          );
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [pushFlash, runCheck]);

  const handleGlobalReset = async () => {
    setResettingGlobal(true);
    try {
      const { data } = await resetConfig(DEMO_REPO);
      setConfig(data.config);
      setActiveLease(null);
      setLeaseTargetPr(DEFAULT_PR2_NUMBER);
      setLeaseTargetSha(DEFAULT_PR2_SHA);
      pushFlash(
        "success",
        "Sandbox restored to default winter freeze state",
        "Active break-glass leases were revoked and the freeze window/roster reset in DynamoDB."
      );
      void refreshAudit();
    } catch (err) {
      pushFlash(
        "error",
        "Reset failed",
        err instanceof Error ? err.message : "Could not reset defaults."
      );
    } finally {
      setResettingGlobal(false);
    }
  };

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      setCustomUrlError(null);
      setSelectedPreset(presetId);
      syncCustomUrl("");
      const found = PRESET_PRS.find((p) => p.id === presetId);
      if (found) {
        void runCheck({
          repo: DEMO_REPO,
          prNumber: found.prNumber,
          withComment: postComment,
        });
      }
    },
    [postComment, runCheck, syncCustomUrl]
  );

  const handleCustomSubmit = useCallback(
    (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        if (selectedPreset === "pr-1" || selectedPreset === "pr-2" || selectedPreset === "pr-3") {
          const found = PRESET_PRS.find((p) => p.id === selectedPreset);
          if (found) {
            setCustomUrlError(null);
            void runCheck({
              repo: DEMO_REPO,
              prNumber: found.prNumber,
              withComment: postComment,
            });
          }
        }
        return;
      }
      const prUrlPattern =
        /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+(\/.*)?$/i;
      if (!prUrlPattern.test(trimmed)) {
        setCustomUrlError(
          "Invalid GitHub PR URL. Expected https://github.com/<owner>/<repo>/pull/<number>."
        );
        return;
      }
      setCustomUrlError(null);
      setSelectedPreset(null);
      void runCheck({ prUrl: trimmed, withComment: postComment });
    },
    [postComment, runCheck, selectedPreset]
  );

  const handleSimulateStaleSha = (prNumber: number, currentSha: string) => {
    const mutated = currentSha.toLowerCase().startsWith("dead")
      ? "cafebabe99999999111122223333444455556666"
      : "deadbeef99999999111122223333444455556666";
    void runCheck({
      repo: DEMO_REPO,
      prNumber,
      overrideHeadSha: mutated,
    });
  };

  const protectedCount =
    config?.roster.filter((m) => m.status === "WINTER_OOO").length ?? 4;
  const onCallCount =
    config?.roster.filter((m) => m.status === "ON_CALL").length ?? 1;

  const freezeBanner = useMemo<FlashbarProps.MessageDefinition>(
    () =>
      config?.freezeActive !== false
        ? {
            id: "freeze-status-banner",
            type: "info",
            header: `Winter Code Freeze active: ${config?.windowLabel || "Dec 18 - Jan 2"}`,
            content: `${protectedCount} primary service ${protectedCount === 1 ? "owner is" : "owners are"} on winter leave and protected from unplanned 3 AM pages; ${onCallCount} skeleton ${onCallCount === 1 ? "engineer is" : "engineers are"} on call.`,
            dismissible: false,
          }
        : {
            id: "freeze-status-banner",
            type: "warning",
            header: "Winter Code Freeze is currently paused",
            content:
              "AWS Cedar allows pull requests through allow-outside-freeze. Toggle Freeze active below or click Reset defaults to re-enable.",
            dismissible: false,
          },
    [config?.freezeActive, config?.windowLabel, protectedCount, onCallCount]
  );

  const flashbarItems = useMemo<FlashbarProps.MessageDefinition[]>(
    () => [freezeBanner, ...notifications],
    [freezeBanner, notifications]
  );

  const liveBadgeText = health
    ? `Live · ${health.storeMode === "dynamodb" ? "DynamoDB" : "Memory"}${
        healthLatency !== null ? ` (${healthLatency}ms)` : ""
      }`
    : "Connecting...";

  const hasHealth = Boolean(health);

  const handleHealthClick = useCallback(() => {
    void fetchHealth().then((res) => {
      setHealth(res.data);
      setHealthLatency(res.latencyMs);
      pushFlash(
        "success",
        `Health OK (${res.latencyMs}ms)`,
        `Region ${res.data.region} · Table ${res.data.tableName}`
      );
    });
  }, [pushFlash]);

  const handleToggleColorMode = useCallback(() => {
    setColorMode((prev) => (prev === Mode.Light ? Mode.Dark : Mode.Light));
  }, []);

  const topNavIdentity = useMemo<TopNavigationProps.Identity>(
    () => ({
      href: "#pr-gate-evaluator",
      title: "FrostGate",
      logo: {
        src: "/frostgate-icon.svg",
        alt: "FrostGate shield icon",
      },
    }),
    []
  );

  const topNavUtilities = useMemo<TopNavigationProps.Utility[]>(
    () => [
      {
        type: "button",
        text: "ap-south-1 (Mumbai)",
        iconName: "globe",
        disableUtilityCollapse: true,
        ariaLabel: "Deployed AWS region: Asia Pacific (Mumbai) ap-south-1",
      },
      {
        type: "button",
        text: liveBadgeText,
        iconName: hasHealth ? "status-positive" : "status-in-progress",
        onClick: handleHealthClick,
      },
      {
        type: "button",
        text: colorMode === Mode.Light ? "Dark mode" : "Light mode",
        iconName: "settings",
        onClick: handleToggleColorMode,
      },
      {
        type: "button",
        text: "GitHub",
        href: "https://github.com/Lost-Alien/frostgate",
        external: true,
        externalIconAriaLabel: "Lost-Alien/frostgate opens in a new tab",
      },
    ],
    [liveBadgeText, hasHealth, colorMode, handleHealthClick, handleToggleColorMode]
  );

  const breadcrumbItems = useMemo<BreadcrumbGroupProps.Item[]>(
    () => [
      { text: "FrostGate", href: "#pr-gate-evaluator" },
      { text: "ap-south-1", href: "#pr-gate-evaluator" },
      { text: "Holiday Freeze Gatekeeper", href: "#pr-gate-evaluator" },
    ],
    []
  );

  const handleToggleGuide = useCallback(() => {
    setGuideOpen((prev) => {
      const next = !prev;
      if (next) {
        setActiveHref("#interactive-guide");
        requestAnimationFrame(() => {
          document
            .getElementById("interactive-guide")
            ?.scrollIntoView({ behavior: "smooth" });
        });
      }
      return next;
    });
  }, []);

  const handleOpenGuideFromHelp = useCallback(() => {
    setGuideOpen(true);
    setToolsOpen(false);
    setActiveHref("#interactive-guide");
    requestAnimationFrame(() => {
      document
        .getElementById("interactive-guide")
        ?.scrollIntoView({ behavior: "smooth" });
    });
  }, []);

  const handleStartBreakGlassTour = useCallback(() => {
    setCustomUrlError(null);
    setSelectedPreset("pr-2");
    syncCustomUrl("");
    setLeaseTargetPr(DEFAULT_PR2_NUMBER);
    setLeaseTargetSha(DEFAULT_PR2_SHA);
    void runCheck({ repo: DEMO_REPO, prNumber: DEFAULT_PR2_NUMBER });
    setActiveHref("#break-glass-leases");
    document
      .getElementById("break-glass-leases")
      ?.scrollIntoView({ behavior: "smooth" });
  }, [runCheck, syncCustomUrl]);

  const handleRunOrJumpStaleSha = useCallback(() => {
    if (activeLease) {
      handleSimulateStaleSha(activeLease.prNumber, activeLease.headSha);
      document
        .getElementById("pr-gate-evaluator")
        ?.scrollIntoView({ behavior: "smooth" });
    } else {
      pushFlash(
        "info",
        "Acquire a break-glass lease first",
        "Click Acquire atomic break-glass lease for PR #2 below, then click Simulate stale SHA (post-override push)."
      );
      setActiveHref("#break-glass-leases");
      document
        .getElementById("break-glass-leases")
        ?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeLease, pushFlash]);

  const sideNavItems = useMemo<SideNavigationProps.Item[]>(
    () => [
      {
        type: "link",
        text: "Interactive Guide & Tour",
        href: "#interactive-guide",
      },
      { type: "divider" },
      {
        type: "link",
        text: "PR Gate Evaluator",
        href: "#pr-gate-evaluator",
      },
      {
        type: "link",
        text: "Break-Glass Leases",
        href: "#break-glass-leases",
      },
      {
        type: "link",
        text: "Concurrent Lock Verifier",
        href: "#concurrent-lock-verifier",
      },
      {
        type: "link",
        text: "Holiday Freeze & Roster",
        href: "#holiday-freeze-roster",
      },
      {
        type: "link",
        text: "Append-Only Audit Ledger",
        href: "#audit-ledger",
      },
      { type: "divider" },
      {
        type: "section-group",
        title: "Live Demo PRs",
        items: [
          {
            type: "link",
            text: "PR #1 Critical block (100)",
            href: `https://github.com/${DEMO_REPO}/pull/1`,
            external: true,
          },
          {
            type: "link",
            text: "PR #2 Break-glass (45)",
            href: `https://github.com/${DEMO_REPO}/pull/2`,
            external: true,
          },
          {
            type: "link",
            text: "PR #3 Safe copy (0)",
            href: `https://github.com/${DEMO_REPO}/pull/3`,
            external: true,
          },
        ],
      },
    ],
    []
  );

  if (!mounted) {
    return null;
  }

  return (
    <I18nProvider locale="en" messages={[enMessages]}>
      <div id="fg-top-nav">
        <TopNavigation identity={topNavIdentity} utilities={topNavUtilities} />
      </div>

      <AppLayout
        headerSelector="#fg-top-nav"
        navigationOpen={navigationOpen}
        onNavigationChange={({ detail }) => setNavigationOpen(detail.open)}
        toolsOpen={toolsOpen}
        onToolsChange={({ detail }) => setToolsOpen(detail.open)}
        tools={<HelpDrawerContent onOpenGuide={handleOpenGuideFromHelp} />}
        breadcrumbs={
          <BreadcrumbGroup
            items={breadcrumbItems}
            onFollow={(e) => {
              e.preventDefault();
              document
                .getElementById("pr-gate-evaluator")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
          />
        }
        notifications={<Flashbar items={flashbarItems} />}
        navigation={
          <SideNavigation
            activeHref={activeHref}
            header={{ text: "Holiday Freeze", href: "#pr-gate-evaluator" }}
            onFollow={(e) => {
              if (e.detail.external) return;
              e.preventDefault();
              const href = e.detail.href;
              setActiveHref(href);
              if (href === "#interactive-guide") {
                setGuideOpen(true);
                requestAnimationFrame(() => {
                  document
                    .getElementById("interactive-guide")
                    ?.scrollIntoView({ behavior: "smooth" });
                });
                return;
              }
              const id = href.replace(/^#/, "");
              document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
            }}
            items={sideNavItems}
          />
        }
        content={
          <ContentLayout
            header={
              <Header
                variant="h1"
                description="Stop risky deploys before they wake someone on winter leave. Deterministic AST analysis, AWS Cedar authorization, and atomic DynamoDB break-glass leases."
                info={
                  <Link variant="info" onFollow={() => setToolsOpen(true)}>
                    Info
                  </Link>
                }
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant="primary"
                      iconName="status-info"
                      onClick={handleToggleGuide}
                    >
                      {guideOpen ? "Hide Guide" : "Interactive Guide"}
                    </Button>
                    <Button
                      loading={resettingGlobal}
                      onClick={() => void handleGlobalReset()}
                    >
                      Reset defaults
                    </Button>
                    <Button
                      external
                      href={`https://github.com/${DEMO_REPO}`}
                      iconAlign="right"
                    >
                      Inspect Demo Repo
                    </Button>
                  </SpaceBetween>
                }
              >
                FrostGate Holiday Code-Freeze Gatekeeper
              </Header>
            }
          >
            <SpaceBetween size="l">
              {guideOpen && (
                <InteractiveGuidePanel
                  completed={completedMissions}
                  activeLeaseActive={Boolean(activeLease)}
                  evalLoading={evalLoading}
                  onClose={() => setGuideOpen(false)}
                  onRunPr1={() => {
                    handleSelectPreset("pr-1");
                    document
                      .getElementById("pr-gate-evaluator")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  onRunPr3={() => {
                    handleSelectPreset("pr-3");
                    document
                      .getElementById("pr-gate-evaluator")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  onRunExternalPr={() => {
                    setCustomUrlError(null);
                    setSelectedPreset(null);
                    syncCustomUrl(EXTERNAL_SAMPLE_PR_URL);
                    void runCheck({ prUrl: EXTERNAL_SAMPLE_PR_URL, withComment: false });
                    document
                      .getElementById("pr-gate-evaluator")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  onStartBreakGlass={handleStartBreakGlassTour}
                  onRunOrJumpStaleSha={handleRunOrJumpStaleSha}
                  onJumpRaceTest={() => {
                    setActiveHref("#concurrent-lock-verifier");
                    document
                      .getElementById("concurrent-lock-verifier")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  onJumpRosterAndAudit={() => {
                    setActiveHref("#holiday-freeze-roster");
                    document
                      .getElementById("holiday-freeze-roster")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  onResetDefaults={() => void handleGlobalReset()}
                />
              )}

              <PrGateEvaluator
                evaluation={evaluation}
                loading={evalLoading}
                selectedPreset={selectedPreset}
                syncedCustomUrl={customUrlSync.value}
                syncedCustomUrlVersion={customUrlSync.version}
                customUrlError={customUrlError}
                postComment={postComment}
                onSelectPreset={handleSelectPreset}
                onClearCustomUrlError={clearCustomUrlError}
                onPostCommentChange={setPostComment}
                onEvaluateCustom={handleCustomSubmit}
                onSyncLeaseTarget={(ev) => {
                  setLeaseTargetPr(ev.prNumber);
                  setLeaseTargetSha(ev.headSha);
                }}
                onOpenHelp={() => setToolsOpen(true)}
              />

              <BreakGlassSection
                activeLease={activeLease}
                targetPrNumber={leaseTargetPr}
                targetHeadSha={leaseTargetSha}
                currentEvaluation={evaluation}
                webhookConfigured={Boolean(health?.webhookSecretConfigured)}
                snsConfigured={Boolean(health?.snsTopicConfigured)}
                onSyncTarget={(prNum, sha) => {
                  setLeaseTargetPr(prNum);
                  setLeaseTargetSha(sha);
                }}
                onLeaseChanged={(lease, msg) => {
                  setActiveLease(lease);
                  if (lease) {
                    markMission("breakglass");
                  }
                  pushFlash(lease ? "warning" : "success", msg);
                }}
                onRaceCompleted={() => markMission("race")}
                onReevaluateTarget={(prNum) => {
                  setSelectedPreset(`pr-${prNum}`);
                  void runCheck({ repo: DEMO_REPO, prNumber: prNum });
                }}
                onSimulateStaleSha={handleSimulateStaleSha}
              />

              <HolidayRosterSection
                config={config}
                onConfigSaved={(updated) => {
                  setConfig(updated);
                  markMission("roster_audit");
                  pushFlash(
                    "success",
                    "Freeze configuration saved to DynamoDB",
                    "Re-run any PR evaluation above to inspect updated risk scoring."
                  );
                }}
                onConfigReset={(updated) => {
                  setConfig(updated);
                  setActiveLease(null);
                  setLeaseTargetPr(DEFAULT_PR2_NUMBER);
                  setLeaseTargetSha(DEFAULT_PR2_SHA);
                  pushFlash(
                    "success",
                    "Sandbox reset to default winter freeze state"
                  );
                }}
              />

              <AuditLedgerSection
                records={auditRecords}
                tableName={auditTable}
                loading={auditLoading}
                onRefresh={() => void refreshAudit()}
                onSelectRecord={(rec) => {
                  markMission("roster_audit");
                  setCustomUrlError(null);
                  setEvaluation(rec);
                  if (
                    rec.repo.toLowerCase() === DEMO_REPO.toLowerCase() &&
                    [1, 2, 3].includes(rec.prNumber) &&
                    rec.breakGlassStatus !== "SHA_MISMATCH"
                  ) {
                    setSelectedPreset(`pr-${rec.prNumber}`);
                    syncCustomUrl("");
                  } else {
                    setSelectedPreset(null);
                    if (rec.repo.toLowerCase() !== DEMO_REPO.toLowerCase()) {
                      syncCustomUrl(rec.prUrl);
                    }
                  }
                  document
                    .getElementById("pr-gate-evaluator")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
              />

              <div>
                <StatusIndicator type="info">
                  FrostGate is a community hackathon project by Dev Kumar Sharma (Lost-Alien) for
                  WeMakeDevs x AWS Winter Hacks 2026. Not an official Amazon Web Services product.
                </StatusIndicator>
              </div>
            </SpaceBetween>
          </ContentLayout>
        }
      />
    </I18nProvider>
  );
}
