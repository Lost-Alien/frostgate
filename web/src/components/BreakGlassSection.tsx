"use client";

import React, { useEffect, useState } from "react";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Textarea from "@cloudscape-design/components/textarea";
import Button from "@cloudscape-design/components/button";
import Alert from "@cloudscape-design/components/alert";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Box from "@cloudscape-design/components/box";
import Badge from "@cloudscape-design/components/badge";
import {
  DEMO_REPO,
  acquireLease,
  revokeLease,
  runLeaseRaceTest,
} from "@/lib/api";
import type { BreakGlassLease, EvaluationResult, RaceTestResult } from "@/lib/types";

export const DEFAULT_PR2_NUMBER = 2;
export const DEFAULT_PR2_SHA = "996f479a43a38bd6b0aa2854eb761087584621af";

interface Props {
  activeLease: BreakGlassLease | null;
  targetPrNumber: number;
  targetHeadSha: string;
  currentEvaluation: EvaluationResult | null;
  webhookConfigured: boolean;
  snsConfigured: boolean;
  onSyncTarget: (prNumber: number, headSha: string) => void;
  onLeaseChanged: (lease: BreakGlassLease | null, message: string) => void;
  onReevaluateTarget: (prNumber: number) => void;
  onSimulateStaleSha: (prNumber: number, currentSha: string) => void;
  onRaceCompleted?: (result: RaceTestResult) => void;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function BreakGlassSection({
  activeLease,
  targetPrNumber,
  targetHeadSha,
  currentEvaluation,
  webhookConfigured,
  snsConfigured,
  onSyncTarget,
  onLeaseChanged,
  onReevaluateTarget,
  onSimulateStaleSha,
  onRaceCompleted,
}: Props) {
  const [holder, setHolder] = useState("rohan-oncall");
  const [approver, setApprover] = useState("ananya-billing-lead");
  const [incidentId, setIncidentId] = useState("SEV1-2041");
  const [reason, setReason] = useState(
    "Checkout returning 500 on NaN promo discount during winter peak"
  );
  const [ttlMinutes, setTtlMinutes] = useState("15");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snsReceipt, setSnsReceipt] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);

  const [raceBusy, setRaceBusy] = useState(false);
  const [raceResult, setRaceResult] = useState<RaceTestResult | null>(null);
  const [raceError, setRaceError] = useState<string | null>(null);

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

  const canSyncFromCurrent =
    Boolean(currentEvaluation) &&
    currentEvaluation!.breakGlassStatus !== "SHA_MISMATCH" &&
    (currentEvaluation!.prNumber !== targetPrNumber ||
      currentEvaluation!.headSha.toLowerCase() !== targetHeadSha.toLowerCase());

  const handleAcquire = async () => {
    setError(null);
    setBusy(true);
    try {
      const { data } = await acquireLease({
        repo: DEMO_REPO,
        prNumber: Number(targetPrNumber),
        headSha: targetHeadSha.trim(),
        holder: holder.trim(),
        approver: approver.trim(),
        incidentId: incidentId.trim(),
        reason: reason.trim(),
        ttlMinutes: Math.max(1, Math.min(60, Number(ttlMinutes) || 15)),
      });
      setSnsReceipt(data.sns.messageId);
      onLeaseChanged(
        data.lease,
        `Break-glass lease ${data.lease.incidentId} granted for PR #${data.lease.prNumber} (${data.lease.headSha.slice(0, 8)}).`
      );
      onReevaluateTarget(data.lease.prNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not acquire break-glass lease.");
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
      onLeaseChanged(null, "Break-glass lease revoked. Holiday freeze is locked again.");
      onReevaluateTarget(activeLease?.prNumber ?? targetPrNumber);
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
      const sha =
        targetHeadSha.trim().length >= 7 ? targetHeadSha.trim() : DEFAULT_PR2_SHA;
      const { data } = await runLeaseRaceTest({
        repo: DEMO_REPO,
        prNumber: Number(targetPrNumber) || DEFAULT_PR2_NUMBER,
        headSha: sha,
      });
      setRaceResult(data);
      onRaceCompleted?.(data);
    } catch (err) {
      setRaceError(err instanceof Error ? err.message : "Concurrent race test failed.");
    } finally {
      setRaceBusy(false);
    }
  };

  return (
    <ColumnLayout columns={2}>
      {/* Left: Emergency break-glass lease */}
      <div id="break-glass-leases" className="fg-section-anchor" style={{ height: "100%" }}>
        <Container
          fitHeight
          header={
            <Header
              variant="h2"
              description="Issues a time-boxed, SHA-pinned mutex lease bound strictly to (repo, PR #, commit SHA). DynamoDB TTL automatically re-locks the freeze."
              actions={
                activeLease && remainingSec > 0 ? (
                  <Badge color="severity-medium">
                    Auto-lock TTL: <span className="tabular-nums">{formatTimer(remainingSec)}</span>
                  </Badge>
                ) : !activeLease && canSyncFromCurrent && currentEvaluation ? (
                  <Button
                    onClick={() =>
                      onSyncTarget(currentEvaluation.prNumber, currentEvaluation.headSha)
                    }
                  >
                    Sync target to PR #{currentEvaluation.prNumber} (
                    {currentEvaluation.headSha.slice(0, 8)})
                  </Button>
                ) : undefined
              }
            >
              Emergency break-glass lease
            </Header>
          }
        >
          {activeLease ? (
            <SpaceBetween size="m">
              <Alert
                type="warning"
                header={`Active override: ${activeLease.incidentId}`}
              >
                <SpaceBetween size="xxs">
                  <div>
                    Scoped to PR #{activeLease.prNumber} at commit{" "}
                    <code className="fg-inline-code">{activeLease.headSha.slice(0, 8)}</code>.
                    Pushing a new commit invalidates this lease automatically.
                  </div>
                  <div className="fg-ttl-timer">{formatTimer(remainingSec)}</div>
                </SpaceBetween>
              </Alert>

              <KeyValuePairs
                columns={2}
                items={[
                  {
                    label: "Scoped Target",
                    value: (
                      <span className="fg-mono">
                        PR #{activeLease.prNumber} @ {activeLease.headSha.slice(0, 8)}
                      </span>
                    ),
                  },
                  {
                    label: "Holder / Approver",
                    value: `${activeLease.holder} / ${activeLease.approver}`,
                  },
                  {
                    label: "DynamoDB TTL Epoch",
                    value: <span className="fg-mono tabular-nums">{activeLease.ttlEpoch}</span>,
                  },
                  {
                    label: "SNS Escalation Receipt",
                    value:
                      snsReceipt || activeLease.snsMessageId ? (
                        <CopyToClipboard
                          variant="inline"
                          textToCopy={snsReceipt || activeLease.snsMessageId || ""}
                          copyButtonText="Copy SNS ID"
                          copySuccessText="Copied"
                          copyErrorText="Copy failed"
                          textToDisplay={snsReceipt || activeLease.snsMessageId || ""}
                        />
                      ) : (
                        <Box color="text-body-secondary">Not returned</Box>
                      ),
                  },
                  {
                    label: "Justification",
                    value: activeLease.reason,
                  },
                ]}
              />

              {error ? <Alert type="error">{error}</Alert> : null}

              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() => onReevaluateTarget(activeLease.prNumber)}
                >
                  Re-check PR #{activeLease.prNumber}
                </Button>
                <Button
                  onClick={() =>
                    onSimulateStaleSha(activeLease.prNumber, activeLease.headSha)
                  }
                >
                  Simulate stale SHA (post-override push)
                </Button>
                <Button loading={busy} onClick={handleRevoke}>
                  Revoke lease
                </Button>
              </SpaceBetween>
            </SpaceBetween>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAcquire();
              }}
            >
              <SpaceBetween size="s">
                <ColumnLayout columns={3}>
                  <FormField label="PR #">
                    <Input
                      type="number"
                      value={String(targetPrNumber)}
                      onChange={({ detail }) => {
                        const n = Number(detail.value);
                        if (Number.isFinite(n) && n >= 1) {
                          onSyncTarget(Math.trunc(n), targetHeadSha);
                        }
                      }}
                    />
                  </FormField>
                  <FormField label="Incident ID">
                    <Input
                      value={incidentId}
                      onChange={({ detail }) => setIncidentId(detail.value)}
                    />
                  </FormField>
                  <FormField label="TTL (minutes)">
                    <Input
                      type="number"
                      value={ttlMinutes}
                      onChange={({ detail }) => setTtlMinutes(detail.value)}
                    />
                  </FormField>
                </ColumnLayout>

                <FormField
                  label="Pinned commit SHA"
                  description="Defaults to live PR #2 (996f479a). Use Sync above to switch PR and SHA together."
                >
                  <Input
                    value={targetHeadSha}
                    onChange={({ detail }) => onSyncTarget(targetPrNumber, detail.value)}
                    placeholder={DEFAULT_PR2_SHA}
                  />
                </FormField>

                <ColumnLayout columns={2}>
                  <FormField label="On-call holder">
                    <Input
                      value={holder}
                      onChange={({ detail }) => setHolder(detail.value)}
                    />
                  </FormField>
                  <FormField label="Approver">
                    <Input
                      value={approver}
                      onChange={({ detail }) => setApprover(detail.value)}
                    />
                  </FormField>
                </ColumnLayout>

                <FormField label="Emergency justification">
                  <Textarea
                    rows={2}
                    value={reason}
                    onChange={({ detail }) => setReason(detail.value)}
                    placeholder="Describe the SEV-1 customer impact requiring an emergency override"
                  />
                </FormField>

                {error ? <Alert type="error">{error}</Alert> : null}

                <Button
                  variant="primary"
                  formAction="submit"
                  loading={busy}
                  disabled={!targetHeadSha.trim()}
                >
                  Acquire atomic break-glass lease
                </Button>
              </SpaceBetween>
            </form>
          )}
        </Container>
      </div>

      {/* Right: Concurrent lock verifier */}
      <div id="concurrent-lock-verifier" className="fg-section-anchor" style={{ height: "100%" }}>
        <Container
          fitHeight
          header={
            <Header
              variant="h2"
              description="Fires two simultaneous PutItem calls against live AWS DynamoDB using attribute_not_exists(pk) OR expires_at_epoch < :now."
            >
              Concurrent lock verifier
            </Header>
          }
          footer={
            <KeyValuePairs
              columns={3}
              items={[
                {
                  label: "HMAC-SHA256 Webhook",
                  value: webhookConfigured ? (
                    <StatusIndicator type="success">Active</StatusIndicator>
                  ) : (
                    <StatusIndicator type="stopped">Unset</StatusIndicator>
                  ),
                },
                {
                  label: "DynamoDB TTL Auto-Lock",
                  value: <StatusIndicator type="success">Enabled</StatusIndicator>,
                },
                {
                  label: "Amazon SNS Escalation",
                  value: snsConfigured ? (
                    <StatusIndicator type="success">Wired</StatusIndicator>
                  ) : (
                    <StatusIndicator type="stopped">Unset</StatusIndicator>
                  ),
                },
              ]}
            />
          }
        >
          <SpaceBetween size="m">
            <Button
              variant="primary"
              loading={raceBusy}
              onClick={() => void handleRace()}
            >
              Fire 2 simultaneous claims
            </Button>

            {raceError ? <Alert type="error">{raceError}</Alert> : null}

            {raceResult ? (
              <SpaceBetween size="s">
                <ColumnLayout columns={2}>
                  {raceResult.contenders.map((c) => {
                    const won = c.acquired;
                    return (
                      <Container
                        key={c.contender}
                        header={
                          <Header variant="h3">
                            <span className="fg-mono">{c.contender}</span>
                          </Header>
                        }
                      >
                        <SpaceBetween size="xs">
                          <div>
                            <StatusIndicator type={won ? "success" : "error"}>
                              HTTP {c.statusCode}{" "}
                              {won ? "Lock acquired" : "Conflict"}
                            </StatusIndicator>
                            {!won && c.errorCode ? (
                              <Box variant="small" color="text-status-error">
                                <span className="fg-mono" style={{ wordBreak: "break-word" }}>
                                  {c.errorCode}
                                </span>
                              </Box>
                            ) : null}
                          </div>

                          <KeyValuePairs
                            columns={1}
                            items={[
                              {
                                label: "DynamoDB latency",
                                value: (
                                  <span className="fg-mono tabular-nums">
                                    {c.latencyMs}ms
                                  </span>
                                ),
                              },
                              {
                                label: "DynamoDB Request ID",
                                value: (
                                  <span className="fg-req-id">
                                    <CopyToClipboard
                                      variant="inline"
                                      textToCopy={c.awsRequestId}
                                      copyButtonText="Copy ID"
                                      copySuccessText="Copied"
                                      copyErrorText="Copy failed"
                                    />
                                  </span>
                                ),
                              },
                            ]}
                          />
                        </SpaceBetween>
                      </Container>
                    );
                  })}
                </ColumnLayout>

                <Alert
                  type={raceResult.invariantHeld ? "success" : "error"}
                  header={`Mutex invariant: ${raceResult.winnerCount} winner / ${raceResult.conflictCount} conflict`}
                >
                  Partition key <code className="fg-inline-code">{raceResult.pk}</code>{" "}
                  auto-cleans via DynamoDB TTL at epoch{" "}
                  <span className="fg-mono tabular-nums">{raceResult.ttlCleanupEpoch}</span>.
                </Alert>
              </SpaceBetween>
            ) : (
              <Alert type="info" header="Ready to run live DynamoDB race test">
                Clicking <strong>Fire 2 simultaneous claims</strong> executes two concurrent
                conditional writes on isolated partition key{" "}
                <code className="fg-inline-code">LEASE#RACE#*</code> (auto-cleaned by TTL in 5
                minutes) and displays both full 52-character DynamoDB base32 Request IDs.
              </Alert>
            )}
          </SpaceBetween>
        </Container>
      </div>
    </ColumnLayout>
  );
}
