"use client";

import React, { useEffect, useState } from "react";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import Alert from "@cloudscape-design/components/alert";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Tabs from "@cloudscape-design/components/tabs";
import Table from "@cloudscape-design/components/table";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Grid from "@cloudscape-design/components/grid";
import Link from "@cloudscape-design/components/link";
import type { AstFinding, EvaluationResult } from "@/lib/types";
import { InlineCodeText } from "./InlineCodeText";

interface Props {
  evaluation: EvaluationResult | null;
  loading: boolean;
  selectedPreset: string | null;
  syncedCustomUrl: string;
  syncedCustomUrlVersion: number;
  customUrlError: string | null;
  postComment: boolean;
  onSelectPreset: (presetId: string) => void;
  onClearCustomUrlError: () => void;
  onPostCommentChange: (checked: boolean) => void;
  onEvaluateCustom: (rawUrl: string) => void;
  onSyncLeaseTarget: (ev: EvaluationResult) => void;
  onOpenHelp: () => void;
}

function severityIndicator(severity: AstFinding["severity"]) {
  if (severity === "CRITICAL") {
    return <StatusIndicator type="error">Critical</StatusIndicator>;
  }
  if (severity === "HIGH") {
    return <StatusIndicator type="warning">High</StatusIndicator>;
  }
  if (severity === "MEDIUM") {
    return <StatusIndicator type="pending">Medium</StatusIndicator>;
  }
  return <StatusIndicator type="info">Low</StatusIndicator>;
}

export function PrGateEvaluator({
  evaluation,
  loading,
  selectedPreset,
  syncedCustomUrl,
  syncedCustomUrlVersion,
  customUrlError,
  postComment,
  onSelectPreset,
  onClearCustomUrlError,
  onPostCommentChange,
  onEvaluateCustom,
  onSyncLeaseTarget,
  onOpenHelp,
}: Props) {
  const [activeTabId, setActiveTabId] = useState("findings");
  const [draftUrl, setDraftUrl] = useState(syncedCustomUrl);

  useEffect(() => {
    setDraftUrl(syncedCustomUrl);
  }, [syncedCustomUrl, syncedCustomUrlVersion]);

  const isAllow = evaluation?.decision === "ALLOW";
  const isBreakGlass = isAllow && evaluation?.breakGlassStatus === "VALID_ACTIVE";
  const isShaMismatch = evaluation?.breakGlassStatus === "SHA_MISMATCH";

  const filesLabel = evaluation
    ? `${evaluation.filesAnalyzed} ${evaluation.filesAnalyzed === 1 ? "file" : "files"} parsed (${evaluation.latencyMs}ms)`
    : "No evaluation yet";

  const protectedLabel = evaluation
    ? evaluation.protectedEngineers.length > 0
      ? evaluation.protectedEngineers
          .map((e) => `${e.name} (${e.oooWindow || "Winter leave"})`)
          .join(", ")
      : "None on leave for changed paths"
    : "-";

  return (
    <div id="pr-gate-evaluator" className="fg-section-anchor">
      <Container
        header={
          <Header
            variant="h2"
            info={
              <Link variant="info" onFollow={onOpenHelp}>
                Info
              </Link>
            }
            description="Inspect real GitHub pull requests with TypeScript, Python, SQL, and IAM/HCL syntax-tree parsers."
            actions={
              evaluation ? (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    external
                    href={evaluation.prUrl}
                    iconAlign="right"
                  >
                    Open PR #{evaluation.prNumber} on GitHub
                  </Button>
                  {evaluation.githubCommentUrl ? (
                    <Button
                      external
                      href={evaluation.githubCommentUrl}
                      iconAlign="right"
                    >
                      View posted AST comment
                    </Button>
                  ) : null}
                </SpaceBetween>
              ) : undefined
            }
          >
            PR Gate Evaluator
          </Header>
        }
      >
        <SpaceBetween size="l">
          {/* Controls bar */}
          <SpaceBetween size="s">
            <SegmentedControl
              selectedId={selectedPreset}
              onChange={({ detail }) => onSelectPreset(detail.selectedId)}
              label="Preset demo pull requests"
              options={[
                { id: "pr-1", text: "PR #1 Critical block (100)" },
                { id: "pr-2", text: "PR #2 Break-glass (45)" },
                { id: "pr-3", text: "PR #3 Safe copy (0)" },
              ]}
            />

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                onEvaluateCustom(draftUrl);
              }}
            >
              <Grid
                gridDefinition={[
                  { colspan: { default: 12, s: 9, m: 10 } },
                  { colspan: { default: 12, s: 3, m: 2 } },
                ]}
              >
                <FormField stretch errorText={customUrlError ?? undefined}>
                  <Input
                    type="text"
                    inputMode="url"
                    autoComplete={false}
                    invalid={Boolean(customUrlError)}
                    value={draftUrl}
                    onChange={({ detail }) => {
                      setDraftUrl(detail?.value ?? "");
                      if (customUrlError) onClearCustomUrlError();
                    }}
                    placeholder="https://github.com/owner/repo/pull/12"
                    ariaLabel="Custom GitHub pull request URL"
                  />
                </FormField>
                <Button
                  variant="primary"
                  formAction="submit"
                  fullWidth
                  loading={loading}
                >
                  Evaluate PR
                </Button>
              </Grid>
            </form>

            <Checkbox
              checked={postComment}
              onChange={({ detail }) => onPostCommentChange(detail.checked)}
            >
              Post updated AST review comment back to GitHub (allowlisted demo repo only)
            </Checkbox>

            {customUrlError ? (
              <Alert type="error" header="Invalid pull request URL">
                {customUrlError}
              </Alert>
            ) : null}
          </SpaceBetween>

          {loading && !evaluation ? (
            <Box padding="l" textAlign="center">
              <StatusIndicator type="loading">
                Evaluating pull request on AWS Lambda (ap-south-1)...
              </StatusIndicator>
            </Box>
          ) : !evaluation ? (
            <Alert type="info" header="Select a pull request to evaluate">
              Choose one of the 3 live demo pull requests above or paste any public GitHub PR URL.
            </Alert>
          ) : (
            <SpaceBetween size="m">
              {/* Plain-English Verdict Alert */}
              <Alert
                type={isBreakGlass ? "warning" : isAllow ? "success" : "error"}
                header={evaluation.plainEnglishVerdict}
                action={
                  <SpaceBetween direction="horizontal" size="xs">
                    {!isAllow && (
                      <Button
                        onClick={() => {
                          onSyncLeaseTarget(evaluation);
                          document
                            .getElementById("break-glass-leases")
                            ?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        Sync to Break-Glass form
                      </Button>
                    )}
                  </SpaceBetween>
                }
              >
                <InlineCodeText text={evaluation.plainEnglishSummary} />
              </Alert>

              {/* Key Metrics & AWS Telemetry Receipts */}
              <KeyValuePairs
                columns={4}
                items={[
                  {
                    label: "Verdict",
                    value: isBreakGlass ? (
                      <StatusIndicator type="warning">
                        Allowed (Break-Glass)
                      </StatusIndicator>
                    ) : isAllow ? (
                      <StatusIndicator type="success">
                        Merge allowed
                      </StatusIndicator>
                    ) : isShaMismatch ? (
                      <StatusIndicator type="error">
                        Blocked: stale SHA
                      </StatusIndicator>
                    ) : (
                      <StatusIndicator type="error">
                        Merge blocked
                      </StatusIndicator>
                    ),
                  },
                  {
                    label: "Blast-Radius Score",
                    value: (
                      <span className="tabular-nums">
                        <strong>{evaluation.blastRadiusScore} / 100</strong>{" "}
                        <Box color="text-body-secondary" display="inline">
                          · Limit {evaluation.threshold}
                        </Box>
                      </span>
                    ),
                  },
                  {
                    label: "Protected Holiday Owners",
                    value: protectedLabel,
                  },
                  {
                    label: "Files Parsed",
                    value: <span className="tabular-nums">{filesLabel}</span>,
                  },
                  {
                    label: "Commit SHA",
                    value: (
                      <CopyToClipboard
                        variant="inline"
                        textToCopy={evaluation.headSha}
                        copyButtonText="Copy SHA"
                        copySuccessText="SHA copied"
                        copyErrorText="Copy failed"
                        textToDisplay={evaluation.headSha.slice(0, 12)}
                      />
                    ),
                  },
                  {
                    label: "Lambda Request ID",
                    value: (
                      <CopyToClipboard
                        variant="inline"
                        textToCopy={evaluation.awsRequestId}
                        copyButtonText="Copy request ID"
                        copySuccessText="Copied"
                        copyErrorText="Copy failed"
                        textToDisplay={evaluation.awsRequestId}
                      />
                    ),
                  },
                  {
                    label: "DynamoDB Audit SK",
                    value: (
                      <CopyToClipboard
                        variant="inline"
                        textToCopy={evaluation.auditKey.sk}
                        copyButtonText="Copy audit key"
                        copySuccessText="Copied"
                        copyErrorText="Copy failed"
                        textToDisplay={evaluation.auditKey.sk}
                      />
                    ),
                  },
                  {
                    label: "SNS MessageId",
                    value: evaluation.snsMessageId ? (
                      <CopyToClipboard
                        variant="inline"
                        textToCopy={evaluation.snsMessageId}
                        copyButtonText="Copy SNS ID"
                        copySuccessText="Copied"
                        copyErrorText="Copy failed"
                        textToDisplay={evaluation.snsMessageId}
                      />
                    ) : (
                      <Box color="text-body-secondary">Not triggered</Box>
                    ),
                  },
                ]}
              />

              {/* Evidence Tabs */}
              <Tabs
                activeTabId={activeTabId}
                onChange={({ detail }) => setActiveTabId(detail.activeTabId)}
                tabs={[
                  {
                    id: "findings",
                    label: `AST & Risk Findings (${evaluation.findings.length})`,
                    content: (
                      <Table
                        variant="embedded"
                        wrapLines
                        items={evaluation.findings}
                        empty={
                          <Box textAlign="center" color="inherit" padding="m">
                            <b>Zero risk findings</b>
                            <Box variant="p" color="inherit">
                              No destructive SQL, IAM wildcards, unguarded retry loops, or
                              holiday-protected path changes detected.
                            </Box>
                          </Box>
                        }
                        columnDefinitions={[
                          {
                            id: "ruleId",
                            header: "Rule ID",
                            minWidth: 125,
                            cell: (f) => <span className="fg-mono fg-nowrap">{f.ruleId}</span>,
                          },
                          {
                            id: "severity",
                            header: "Severity",
                            minWidth: 112,
                            cell: (f) => <span className="fg-nowrap">{severityIndicator(f.severity)}</span>,
                          },
                          {
                            id: "location",
                            header: "File & Line",
                            minWidth: 195,
                            cell: (f) => (
                              <div>
                                <div className="fg-mono" style={{ wordBreak: "break-word" }}>
                                  {f.file}:{f.line}
                                </div>
                                <Box variant="small" color="text-body-secondary">
                                  {f.parser}
                                </Box>
                              </div>
                            ),
                          },
                          {
                            id: "astNode",
                            header: "AST Node",
                            minWidth: 155,
                            cell: (f) => <Badge>{f.astNode}</Badge>,
                          },
                          {
                            id: "points",
                            header: "Delta",
                            minWidth: 74,
                            cell: (f) => (
                              <Badge
                                color={
                                  f.points >= 35
                                    ? "red"
                                    : f.points >= 25
                                      ? "severity-high"
                                      : "blue"
                                }
                              >
                                +{f.points}
                              </Badge>
                            ),
                          },
                          {
                            id: "summary",
                            header: "Explanation",
                            minWidth: 260,
                            cell: (f) => (
                              <SpaceBetween size="xxs">
                                <div>
                                  <InlineCodeText text={f.summary} />
                                </div>
                                {f.snippet ? (
                                  <pre className="fg-code-block fg-code-block-wrap">
                                    {f.snippet}
                                  </pre>
                                ) : null}
                              </SpaceBetween>
                            ),
                          },
                        ]}
                      />
                    ),
                  },
                  {
                    id: "cedar",
                    label: "AWS Cedar Trace",
                    content: (
                      <SpaceBetween size="m">
                        <KeyValuePairs
                          columns={3}
                          items={[
                            {
                              label: "Policy Decision",
                              value:
                                evaluation.cedar.decision === "ALLOW" ? (
                                  <StatusIndicator type="success">ALLOW</StatusIndicator>
                                ) : (
                                  <StatusIndicator type="error">DENY</StatusIndicator>
                                ),
                            },
                            {
                              label: "Matched Policy ID",
                              value: (
                                <SpaceBetween direction="horizontal" size="xxs">
                                  {(evaluation.cedar.determiningPolicies.length > 0
                                    ? evaluation.cedar.determiningPolicies
                                    : ["default-deny"]
                                  ).map((pid) => (
                                    <Badge
                                      key={pid}
                                      color={
                                        evaluation.cedar.decision === "ALLOW" ? "green" : "red"
                                      }
                                    >
                                      {pid}
                                    </Badge>
                                  ))}
                                </SpaceBetween>
                              ),
                            },
                            {
                              label: "Break-Glass Status",
                              value: <span className="fg-mono">{evaluation.breakGlassStatus}</span>,
                            },
                          ]}
                        />

                        <div>
                          <Box variant="h4" padding={{ bottom: "xxs" }}>
                            Evaluated Cedar context JSON{" "}
                            <CopyToClipboard
                              variant="inline"
                              textToCopy={JSON.stringify(
                                evaluation.cedar.contextEvaluated,
                                null,
                                2
                              )}
                              copyButtonText="Copy JSON"
                              copySuccessText="Copied"
                              copyErrorText="Copy failed"
                            />
                          </Box>
                          <pre className="fg-code-block">
                            {JSON.stringify(evaluation.cedar.contextEvaluated, null, 2)}
                          </pre>
                        </div>

                        {evaluation.cedar.policySource ? (
                          <div>
                            <Box variant="h4" padding={{ bottom: "xxs" }}>
                              Active Cedar policy source (holiday_freeze.cedar){" "}
                              <CopyToClipboard
                                variant="inline"
                                textToCopy={evaluation.cedar.policySource}
                                copyButtonText="Copy policy"
                                copySuccessText="Copied"
                                copyErrorText="Copy failed"
                              />
                            </Box>
                            <pre className="fg-code-block fg-code-block-wrap">
                              {evaluation.cedar.policySource}
                            </pre>
                          </div>
                        ) : null}
                      </SpaceBetween>
                    ),
                  },
                  {
                    id: "runbook",
                    label: `Rollback Runbook (${evaluation.rollbackRunbook.length})`,
                    content: (
                      <SpaceBetween size="m">
                        {evaluation.rollbackRunbook.map((step) => (
                          <Container
                            key={step.step}
                            header={
                              <Header
                                variant="h3"
                                actions={
                                  step.citation ? (
                                    <Badge color="grey">{step.citation}</Badge>
                                  ) : undefined
                                }
                              >
                                Step {step.step}: <InlineCodeText text={step.title} />
                              </Header>
                            }
                          >
                            <SpaceBetween size="xs">
                              <Box variant="p">
                                <InlineCodeText text={step.detail} />
                              </Box>
                              {step.command ? (
                                <SpaceBetween size="xxs">
                                  <pre className="fg-code-block">{step.command}</pre>
                                  <CopyToClipboard
                                    variant="button"
                                    textToCopy={step.command}
                                    copyButtonText="Copy command"
                                    copySuccessText="Command copied"
                                    copyErrorText="Copy failed"
                                  />
                                </SpaceBetween>
                              ) : null}
                            </SpaceBetween>
                          </Container>
                        ))}
                      </SpaceBetween>
                    ),
                  },
                ]}
              />
            </SpaceBetween>
          )}
        </SpaceBetween>
      </Container>
    </div>
  );
}
