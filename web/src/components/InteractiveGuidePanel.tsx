"use client";

import React, { useState } from "react";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Button from "@cloudscape-design/components/button";
import ProgressBar from "@cloudscape-design/components/progress-bar";
import Alert from "@cloudscape-design/components/alert";
import Tabs from "@cloudscape-design/components/tabs";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Box from "@cloudscape-design/components/box";
import Badge from "@cloudscape-design/components/badge";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Link from "@cloudscape-design/components/link";
import { DEMO_REPO } from "@/lib/api";

export type GuideMissionId =
  | "pr1"
  | "pr3"
  | "external"
  | "breakglass"
  | "stale_sha"
  | "race"
  | "roster_audit";

interface Props {
  completed: Record<GuideMissionId, boolean>;
  activeLeaseActive: boolean;
  evalLoading: boolean;
  onClose: () => void;
  onRunPr1: () => void;
  onRunPr3: () => void;
  onRunExternalPr: () => void;
  onStartBreakGlass: () => void;
  onRunOrJumpStaleSha: () => void;
  onJumpRaceTest: () => void;
  onJumpRosterAndAudit: () => void;
  onResetDefaults: () => void;
}

const MISSION_IDS: GuideMissionId[] = [
  "pr1",
  "pr3",
  "external",
  "breakglass",
  "stale_sha",
  "race",
  "roster_audit",
];

export function InteractiveGuidePanel({
  completed,
  activeLeaseActive,
  evalLoading,
  onClose,
  onRunPr1,
  onRunPr3,
  onRunExternalPr,
  onStartBreakGlass,
  onRunOrJumpStaleSha,
  onJumpRaceTest,
  onJumpRosterAndAudit,
  onResetDefaults,
}: Props) {
  const [activeTabId, setActiveTabId] = useState("story");

  const doneCount = MISSION_IDS.filter((id) => completed[id]).length;
  const totalCount = MISSION_IDS.length;
  const progressPct = Math.round((doneCount / totalCount) * 100);
  const allDone = doneCount === totalCount;

  const missions: Array<{
    id: GuideMissionId;
    number: number;
    title: string;
    plainWhat: string;
    whatToWatch: string;
    buttonLabel: string;
    loading?: boolean;
    onAction: () => void;
  }> = [
    {
      id: "pr1",
      number: 1,
      title: "Catch a hidden database disaster (PR #1)",
      plainWhat:
        "Pretend a teammate says they only changed a winter banner, while sneaking a destructive SQL DROP COLUMN and an unguarded DELETE inside.",
      whatToWatch:
        "Watch the score hit 100 / 100 (limit 40). Open AST & Risk Findings to see the exact syntax-tree node names and line numbers, then check AWS Cedar Trace and Rollback Runbook.",
      buttonLabel: "Run PR #1 now",
      loading: evalLoading,
      onAction: onRunPr1,
    },
    {
      id: "pr3",
      number: 2,
      title: "Let a safe holiday edit sail right through (PR #3)",
      plainWhat:
        "A good gatekeeper never blocks harmless work. PR #3 only updates copy inside an active on-call engineer's folder.",
      whatToWatch:
        "Watch the verdict turn green immediately at 0 / 100 with policy allow-low-risk-during-freeze.",
      buttonLabel: "Run PR #3 now",
      loading: evalLoading,
      onAction: onRunPr3,
    },
    {
      id: "external",
      number: 3,
      title: "Scan any public GitHub PR on the internet",
      plainWhat:
        "FrostGate is not hardcoded to fake examples. Test a real public pull request from AWS Cedar's own GitHub repository in read-only mode.",
      whatToWatch:
        "It fetches cedar-policy/cedar #2780 without a broad token, parses the real diff, and never posts comments outside the allowlisted demo repo.",
      buttonLabel: "Scan cedar-policy/cedar #2780",
      loading: evalLoading,
      onAction: onRunExternalPr,
    },
    {
      id: "breakglass",
      number: 4,
      title: "Handle a 3 AM outage with a Break-Glass lease (PR #2)",
      plainWhat:
        "PR #2 is blocked at 45 / 100 because Billing owners are on winter leave. When checkout is actually broken, you grab a 15-minute visitor badge pinned to PR #2's exact commit ID.",
      whatToWatch:
        "Click Sync target if needed, fill a justification, and click Acquire atomic break-glass lease. Watch the live TTL countdown, SNS email receipt, and PR #2 flip green to Allowed.",
      buttonLabel: "Load PR #2 & open Break-Glass",
      onAction: onStartBreakGlass,
    },
    {
      id: "stale_sha",
      number: 5,
      title: "Stop a sneaky follow-up commit (Stale SHA attack)",
      plainWhat:
        "What if someone pushes a brand-new unreviewed commit onto PR #2 right after getting an emergency pass? The pass must stop working immediately.",
      whatToWatch:
        "Click Simulate stale SHA (post-override push) while a lease is active. AWS Cedar catches the changed commit hash and blocks it with forbid-stale-break-glass-sha.",
      buttonLabel: activeLeaseActive
        ? "Run Stale SHA check now"
        : "Open Break-Glass to acquire lease first",
      onAction: onRunOrJumpStaleSha,
    },
    {
      id: "race",
      number: 6,
      title: "Two engineers grab one key at the exact same millisecond",
      plainWhat:
        "If two on-call engineers click Break-Glass at the same moment, only one should win the lock so emergency changes never collide.",
      whatToWatch:
        "Click Fire 2 simultaneous claims. Compare HTTP 200 (winner) against HTTP 409 ConditionalCheckFailedException (loser) with both full 52-character DynamoDB Request IDs.",
      buttonLabel: "Go to 200 vs 409 Race Verifier",
      onAction: onJumpRaceTest,
    },
    {
      id: "roster_audit",
      number: 7,
      title: "Flip holiday leave switches & inspect the permanent logbook",
      plainWhat:
        "Move an engineer off winter leave to see how risk scores react, then inspect the append-only audit logbook where past decisions can never be erased.",
      whatToWatch:
        "Toggle a roster switch and click Save to DynamoDB, or click Inspect on any Audit Ledger row (and tap any IST time to see the UTC popover).",
      buttonLabel: "Go to Holiday Roster & Audit",
      onAction: onJumpRosterAndAudit,
    },
  ];

  return (
    <div id="interactive-guide" className="fg-section-anchor">
      <Container
        header={
          <Header
            variant="h2"
            description="Understand FrostGate in 30 seconds, then click through all 7 live AWS missions."
            actions={
              <Button iconName="close" onClick={onClose}>
                Hide guide
              </Button>
            }
          >
            Interactive FrostGate Guide & Live Tour
          </Header>
        }
      >
        <SpaceBetween size="m">
          <div style={{ fontVariantNumeric: "tabular-nums" }}>
            <ProgressBar
              value={progressPct}
              label="Live exploration progress"
              description={`${doneCount} of ${totalCount} missions completed`}
              additionalInfo={
                allDone
                  ? "All 7 missions complete. You have explored every FrostGate capability."
                  : "Every mission checks off automatically when you run it live on AWS."
              }
              status={allDone ? "success" : "in-progress"}
            />
          </div>

          {allDone && (
            <Alert
              type="success"
              header="All 7 missions completed"
              action={<Button onClick={onResetDefaults}>Reset defaults</Button>}
            >
              You just walked through AST code parsing, AWS Cedar authorization, SHA-pinned
              Break-Glass leases, DynamoDB concurrent locking, roster updates, and the
              append-only audit ledger running live in AWS ap-south-1.
            </Alert>
          )}

          <Tabs
            activeTabId={activeTabId}
            onChange={({ detail }) => setActiveTabId(detail.activeTabId)}
            tabs={[
              {
                id: "story",
                label: "1. Start Here (Plain English)",
                content: (
                  <SpaceBetween size="l">
                    <Alert type="info" header="The 30-second Holiday Bakery analogy">
                      Imagine a busy bakery during the last two weeks of December. Four out of
                      five head bakers are finally home on winter break, leaving{" "}
                      <strong>one junior baker</strong> watching the ovens at 3 AM. Someone
                      walks in saying, &ldquo;I just tweaked the cookie banner!&rdquo; while
                      hiding a line that throws out the oven racks. FrostGate is the smart
                      security guard at the door: it reads the actual grammar of the change (not
                      word-guessing), checks a strict rulebook (AWS Cedar), only hands out a{" "}
                      <strong>15-minute visitor badge glued to one exact commit ID</strong> for
                      real emergencies, and makes sure two hands grabbing the single locker key
                      at the same millisecond can never both win (HTTP 200 vs HTTP 409).
                    </Alert>

                    <div>
                      <Box variant="h3" padding={{ bottom: "xs" }}>
                        How every check works in 4 simple steps
                      </Box>
                      <ColumnLayout columns={4} variant="text-grid">
                        <div>
                          <SpaceBetween size="xxs">
                            <Badge color="blue">Step 1</Badge>
                            <Box variant="strong">Read Real Code (AST)</Box>
                            <Box variant="small" color="text-body-secondary">
                              Parses TypeScript, SQL, Python, JSON, YAML, and HCL syntax trees.
                              Comments and text strings never trigger false alarms.
                            </Box>
                          </SpaceBetween>
                        </div>
                        <div>
                          <SpaceBetween size="xxs">
                            <Badge color="blue">Step 2</Badge>
                            <Box variant="strong">Check Rulebook (AWS Cedar)</Box>
                            <Box variant="small" color="text-body-secondary">
                              Evaluates 5 formal allow and forbid rules in{" "}
                              <code>holiday_freeze.cedar</code> running inside AWS Lambda WASM.
                            </Box>
                          </SpaceBetween>
                        </div>
                        <div>
                          <SpaceBetween size="xxs">
                            <Badge color="blue">Step 3</Badge>
                            <Box variant="strong">Lock Emergencies (DynamoDB)</Box>
                            <Box variant="small" color="text-body-secondary">
                              Issues a 15-minute commit-SHA-pinned mutex lease using conditional
                              writes (HTTP 200 vs HTTP 409) and automatic TTL cleanup.
                            </Box>
                          </SpaceBetween>
                        </div>
                        <div>
                          <SpaceBetween size="xxs">
                            <Badge color="blue">Step 4</Badge>
                            <Box variant="strong">Alert & Log Forever (SNS + Audit)</Box>
                            <Box variant="small" color="text-body-secondary">
                              Sends Amazon SNS email alerts, writes append-only audit rows, and
                              posts an AST-cited review comment directly on GitHub.
                            </Box>
                          </SpaceBetween>
                        </div>
                      </ColumnLayout>
                    </div>

                    <div>
                      <Box variant="h3" padding={{ bottom: "xs" }}>
                        Plain-English Glossary
                      </Box>
                      <KeyValuePairs
                        columns={2}
                        items={[
                          {
                            label: "Winter Freeze",
                            value:
                              "A calendar rule (Dec 18 to Jan 2) stored in DynamoDB that raises the guard while primary owners are away on holiday leave.",
                          },
                          {
                            label: "Blast-Radius Score (0 to 100)",
                            value:
                              "Danger points added up from real findings. Anything above the limit (default 40) gets stopped unless a valid emergency lease matches.",
                          },
                          {
                            label: "AST Parser",
                            value:
                              "Reads code structure like a grammar teacher instead of hunting for scary words inside comments or notes.",
                          },
                          {
                            label: "Break-Glass Lease",
                            value:
                              "A 15-minute emergency pass bound strictly to one repo, one PR number, and one exact commit SHA.",
                          },
                          {
                            label: "Stale SHA",
                            value:
                              "A brand-new commit pushed after an emergency pass was granted. Because the ID no longer matches, AWS Cedar locks the door again.",
                          },
                          {
                            label: "Append-Only Audit",
                            value:
                              "A permanent DynamoDB logbook where new evaluations can be added but old records can never be overwritten.",
                          },
                        ]}
                      />
                    </div>

                    <Box>
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button
                          variant="primary"
                          onClick={() => setActiveTabId("missions")}
                        >
                          Start the 7-Mission Live Tour
                        </Button>
                        <Button onClick={() => setActiveTabId("architecture")}>
                          Jump to Under the Hood & FAQ
                        </Button>
                      </SpaceBetween>
                    </Box>
                  </SpaceBetween>
                ),
              },
              {
                id: "missions",
                label: `2. 7-Mission Live Tour (${doneCount}/${totalCount})`,
                content: (
                  <SpaceBetween size="m">
                    <Box variant="p" color="text-body-secondary">
                      Click each button below to run a real check against AWS Lambda, DynamoDB,
                      and GitHub. Checkmarks update automatically as you finish each mission.
                    </Box>

                    <ColumnLayout columns={2} borders="horizontal">
                      {missions.map((m) => {
                        const done = completed[m.id];
                        return (
                          <div key={m.id} style={{ padding: "12px 4px" }}>
                            <SpaceBetween size="xs">
                              <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                                <Badge color={done ? "green" : "blue"}>
                                  Mission {m.number}
                                </Badge>
                                <StatusIndicator type={done ? "success" : "pending"}>
                                  {done ? "Completed" : "Try it"}
                                </StatusIndicator>
                              </SpaceBetween>
                              <Box variant="h4">{m.title}</Box>
                              <Box variant="small">{m.plainWhat}</Box>
                              <Box variant="small" color="text-body-secondary">
                                <strong>What to watch:</strong> {m.whatToWatch}
                              </Box>
                              <Box>
                                <Button
                                  variant={done ? "normal" : "primary"}
                                  loading={m.loading}
                                  onClick={m.onAction}
                                >
                                  {m.buttonLabel}
                                </Button>
                              </Box>
                            </SpaceBetween>
                          </div>
                        );
                      })}
                    </ColumnLayout>
                  </SpaceBetween>
                ),
              },
              {
                id: "architecture",
                label: "3. Under the Hood & FAQ",
                content: (
                  <SpaceBetween size="m">
                    <KeyValuePairs
                      columns={3}
                      items={[
                        {
                          label: "AWS Region",
                          value: "Asia Pacific (Mumbai) ap-south-1",
                        },
                        {
                          label: "DynamoDB Table",
                          value: (
                            <span>
                              <code>FrostGateTable-prod</code> (TTL on <code>ttl_epoch</code>)
                            </span>
                          ),
                        },
                        {
                          label: "Lambda Function",
                          value: (
                            <span>
                              <code>frostgate-api-prod</code> (Node.js 22)
                            </span>
                          ),
                        },
                        {
                          label: "SNS Escalation Topic",
                          value: <code>frostgate-holiday-alerts-prod</code>,
                        },
                        {
                          label: "Policy Engine (OSS)",
                          value: (
                            <span>
                              <code>@cedar-policy/cedar-wasm</code> (Apache-2.0)
                            </span>
                          ),
                        },
                        {
                          label: "Console UI (OSS)",
                          value: "AWS Cloudscape Design System (Apache-2.0)",
                        },
                      ]}
                    />

                    <SpaceBetween size="xs">
                      <ExpandableSection headerText="Why isn't GitHub CODEOWNERS enough during winter holidays?">
                        <Box variant="p">
                          In plain English: <code>CODEOWNERS</code> only reads folder names. It
                          does not know who is away on vacation or whether the code inside is
                          dangerous. In engineering terms, it has no holiday calendar, no OOO
                          roster risk scoring (+20 when at least half of path owners are on
                          winter leave), no syntax-tree analysis, no SHA-pinned break-glass
                          mutex, and no automatic TTL re-lock.
                        </Box>
                      </ExpandableSection>

                      <ExpandableSection headerText="Why real AST parsers instead of regex or an LLM?">
                        <Box variant="p">
                          Regex searches get fooled by words inside comments or strings, and an
                          LLM can guess differently twice or approve a risky migration.
                          FrostGate walks real syntax trees (<code>typescript</code> Compiler
                          API, <code>node-sql-parser</code>, and <code>@lezer/python</code>) so
                          the exact same pull request always produces the exact same findings,
                          point score, and AWS Cedar verdict.
                        </Box>
                      </ExpandableSection>

                      <ExpandableSection headerText="Why check expires_at_epoch < :now when DynamoDB TTL is already enabled?">
                        <Box variant="p">
                          Think of TTL as a cleanup truck that comes by later: DynamoDB
                          background TTL deletion can lag up to 48 hours after an item expires.
                          Checking <code>expires_at_epoch &lt; :now</code> right inside the{" "}
                          <code>PutItem</code> <code>ConditionExpression</code> guarantees an
                          expired lease never blocks a new emergency request even before TTL
                          deletes the old row.
                        </Box>
                      </ExpandableSection>

                      <ExpandableSection headerText="How does FrostGate handle duplicate or spoofed GitHub webhooks?">
                        <Box variant="p">
                          Every webhook carries a secret signature (
                          <code>X-Hub-Signature-256</code>) checked with HMAC-SHA256 and{" "}
                          <code>crypto.timingSafeEqual</code>, failing closed with HTTP 401 if
                          the secret is missing or invalid. Each{" "}
                          <code>X-GitHub-Delivery</code> ID is claimed once in DynamoDB (
                          <code>DELIVERY#&lt;id&gt;</code>, 24-hour TTL) so retries never
                          double-process.
                        </Box>
                      </ExpandableSection>

                      <ExpandableSection headerText="Can someone use this public console to spam comments on random repos?">
                        <Box variant="p">
                          No. Lambda uses a Fine-Grained GitHub PAT scoped strictly to{" "}
                          <Link external href={`https://github.com/${DEMO_REPO}`}>
                            {DEMO_REPO}
                          </Link>{" "}
                          and enforces an explicit repository allowlist before posting any
                          review comment. External public PRs are fetched unauthenticated in
                          read-only mode.
                        </Box>
                      </ExpandableSection>
                    </SpaceBetween>
                  </SpaceBetween>
                ),
              },
            ]}
          />
        </SpaceBetween>
      </Container>
    </div>
  );
}
