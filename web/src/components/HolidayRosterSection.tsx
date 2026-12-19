"use client";

import React, { useEffect, useState } from "react";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Button from "@cloudscape-design/components/button";
import Toggle from "@cloudscape-design/components/toggle";
import Slider from "@cloudscape-design/components/slider";
import Table from "@cloudscape-design/components/table";
import Badge from "@cloudscape-design/components/badge";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import { DEMO_REPO, resetConfig, saveConfig } from "@/lib/api";
import type { FreezeConfig, RosterStatus } from "@/lib/types";

interface Props {
  config: FreezeConfig | null;
  onConfigSaved: (config: FreezeConfig) => void;
  onConfigReset: (config: FreezeConfig) => void;
}

function serializeForDirtyCheck(cfg: FreezeConfig | null): string {
  if (!cfg) return "";
  return JSON.stringify({
    freezeActive: cfg.freezeActive,
    blastRadiusThreshold: cfg.blastRadiusThreshold,
    roster: cfg.roster.map((m) => ({ id: m.id, status: m.status })),
  });
}

export function HolidayRosterSection({
  config,
  onConfigSaved,
  onConfigReset,
}: Props) {
  const [draft, setDraft] = useState<FreezeConfig | null>(config);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const isDirty =
    Boolean(draft && config) &&
    serializeForDirtyCheck(draft) !== serializeForDirtyCheck(config);

  const toggleMember = (id: string) => {
    setError(null);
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
    setSaving(true);
    try {
      const { updatedAtIso: _omit, ...payload } = draft;
      const { data } = await saveConfig(payload);
      onConfigSaved(data.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save freeze config.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!draft) return;
    setError(null);
    setResetting(true);
    try {
      const { data } = await resetConfig(draft.repo || DEMO_REPO);
      setDraft(data.config);
      onConfigReset(data.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset defaults.");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div id="holiday-freeze-roster" className="fg-section-anchor">
      <Container
        header={
          <Header
            variant="h2"
            description="Toggle holiday freeze status, adjust the blast-radius threshold, and manage winter-leave vs. on-call ownership. Persisted in DynamoDB."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                {isDirty ? <Badge color="severity-medium">Unsaved changes</Badge> : null}
                <Button
                  loading={resetting}
                  disabled={saving}
                  onClick={() => void handleReset()}
                >
                  Reset defaults
                </Button>
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={resetting || !draft}
                  onClick={() => void handleSave()}
                >
                  Save to DynamoDB
                </Button>
              </SpaceBetween>
            }
          >
            Holiday Freeze Calendar & On-Call Roster
          </Header>
        }
      >
        {!draft ? (
          <Box padding="m">
            <StatusIndicator type="loading">Loading roster from DynamoDB...</StatusIndicator>
          </Box>
        ) : (
          <SpaceBetween size="m">
            <ColumnLayout columns={2}>
              <FormField
                label={`Winter Freeze Window (${draft.windowLabel})`}
                description="When paused, AWS Cedar permits merges via allow-outside-freeze."
              >
                <Toggle
                  checked={draft.freezeActive}
                  onChange={({ detail }) => {
                    setError(null);
                    setDraft({ ...draft, freezeActive: detail.checked });
                  }}
                >
                  {draft.freezeActive ? "Freeze active" : "Freeze paused"}
                </Toggle>
              </FormField>

              <FormField
                label={
                  <span>
                    Blast-radius threshold:{" "}
                    <strong className="fg-mono tabular-nums">
                      {draft.blastRadiusThreshold} / 100
                    </strong>
                  </span>
                }
                description="PRs meeting or exceeding this score are blocked during winter freeze."
              >
                <Slider
                  value={draft.blastRadiusThreshold}
                  min={20}
                  max={90}
                  step={5}
                  valueFormatter={(val) => `${val}`}
                  onChange={({ detail }) => {
                    setError(null);
                    setDraft({ ...draft, blastRadiusThreshold: detail.value });
                  }}
                />
              </FormField>
            </ColumnLayout>

            {error ? <Alert type="error">{error}</Alert> : null}

            <Table
              variant="embedded"
              wrapLines
              items={draft.roster}
              columnDefinitions={[
                {
                  id: "name",
                  header: "Engineer",
                  cell: (m) => <strong>{m.name}</strong>,
                },
                {
                  id: "role",
                  header: "Role",
                  cell: (m) => m.role,
                },
                {
                  id: "paths",
                  header: "Owned Paths",
                  cell: (m) => (
                    <span className="fg-mono">{m.ownsPaths.join(", ")}</span>
                  ),
                },
                {
                  id: "window",
                  header: "Availability",
                  cell: (m) =>
                    m.status === "WINTER_OOO" ? (
                      <StatusIndicator type="info">
                        Winter leave ({m.oooWindow || draft.windowLabel})
                      </StatusIndicator>
                    ) : (
                      <StatusIndicator type="success">On-call active</StatusIndicator>
                    ),
                },
                {
                  id: "toggle",
                  header: "Status Switch",
                  cell: (m) => (
                    <Toggle
                      checked={m.status === "WINTER_OOO"}
                      onChange={() => toggleMember(m.id)}
                      ariaLabel={`Toggle winter leave status for ${m.name}`}
                    >
                      {m.status === "WINTER_OOO" ? "Winter leave" : "On-call"}
                    </Toggle>
                  ),
                },
              ]}
            />
          </SpaceBetween>
        )}
      </Container>
    </div>
  );
}
