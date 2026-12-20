"use client";

import React, { useMemo, useState } from "react";
import Table from "@cloudscape-design/components/table";
import Header from "@cloudscape-design/components/header";
import Button from "@cloudscape-design/components/button";
import TextFilter from "@cloudscape-design/components/text-filter";
import Pagination from "@cloudscape-design/components/pagination";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Popover from "@cloudscape-design/components/popover";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { EvaluationResult } from "@/lib/types";

const PAGE_SIZE = 6;

interface Props {
  records: EvaluationResult[];
  tableName: string;
  loading: boolean;
  onRefresh: () => void;
  onSelectRecord: (record: EvaluationResult) => void;
}

function formatIst(iso: string): string {
  try {
    const dt = new Date(iso);
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(dt);
  } catch {
    return iso.replace("T", " ").slice(0, 19);
  }
}

export function AuditLedgerSection({
  records,
  tableName,
  loading,
  onRefresh,
  onSelectRecord,
}: Props) {
  const [filterText, setFilterText] = useState("");
  const [currentPageIndex, setCurrentPageIndex] = useState(1);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      const hay = [
        `#${rec.prNumber}`,
        rec.headSha,
        rec.decision,
        rec.breakGlassStatus,
        rec.cedar.determiningPolicies.join(" "),
        rec.plainEnglishVerdict,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [records, filterText]);

  const pagesCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPageIndex, pagesCount);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div id="audit-ledger" className="fg-section-anchor">
      <Table
        variant="container"
        loading={loading}
        loadingText="Querying DynamoDB audit ledger..."
        wrapLines
        items={pageItems}
        onRowClick={({ detail }) => {
          onSelectRecord(detail.item);
        }}
        header={
          <Header
            variant="h2"
            counter={`(${filtered.length})`}
            description={`Append-only DynamoDB table: ${tableName}. Click any row to load its full evaluation above.`}
            actions={
              <Button iconName="refresh" loading={loading} onClick={onRefresh}>
                Refresh
              </Button>
            }
          >
            Append-Only Audit Ledger
          </Header>
        }
        filter={
          <TextFilter
            filteringText={filterText}
            filteringPlaceholder="Filter by PR #, SHA, verdict, or Cedar policy ID"
            filteringAriaLabel="Filter audit ledger"
            onChange={({ detail }) => {
              setFilterText(detail.filteringText);
              setCurrentPageIndex(1);
            }}
            countText={`${filtered.length} ${filtered.length === 1 ? "match" : "matches"}`}
          />
        }
        pagination={
          <Pagination
            currentPageIndex={safePage}
            pagesCount={pagesCount}
            onChange={({ detail }) => setCurrentPageIndex(detail.currentPageIndex)}
          />
        }
        empty={
          <Box textAlign="center" padding="l">
            <SpaceBetween size="xs">
              <b>No audit records match</b>
              <Button onClick={() => setFilterText("")}>Clear filter</Button>
            </SpaceBetween>
          </Box>
        }
        columnDefinitions={[
          {
            id: "evaluatedAt",
            header: "Evaluated (IST)",
            width: 210,
            cell: (rec) => (
              <span
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <Popover
                  size="small"
                  position="top"
                  triggerType="text"
                  content={
                    <Box variant="small">
                      <strong>UTC:</strong>{" "}
                      <span className="fg-mono">{rec.evaluatedAtIso}</span>
                    </Box>
                  }
                >
                  <span className="fg-mono tabular-nums" title={rec.evaluatedAtIso}>
                    {formatIst(rec.evaluatedAtIso)} IST
                  </span>
                </Popover>
              </span>
            ),
          },
          {
            id: "pr",
            header: "PR / Commit",
            width: 150,
            cell: (rec) => (
              <span className="fg-mono">
                <strong>#{rec.prNumber}</strong>{" "}
                <Box color="text-body-secondary" display="inline">
                  {rec.headSha.slice(0, 8)}
                </Box>
              </span>
            ),
          },
          {
            id: "verdict",
            header: "Verdict",
            width: 140,
            cell: (rec) =>
              rec.decision === "ALLOW" ? (
                <StatusIndicator type="success">
                  {rec.breakGlassStatus === "VALID_ACTIVE" ? "ALLOW (BG)" : "ALLOW"}
                </StatusIndicator>
              ) : (
                <StatusIndicator type="error">
                  {rec.breakGlassStatus === "SHA_MISMATCH" ? "DENY (SHA)" : "DENY"}
                </StatusIndicator>
              ),
          },
          {
            id: "policy",
            header: "Cedar Policy ID",
            cell: (rec) => (
              <SpaceBetween direction="horizontal" size="xxs">
                {(rec.cedar.determiningPolicies.length > 0
                  ? rec.cedar.determiningPolicies
                  : ["default-deny"]
                ).map((pid) => (
                  <Badge
                    key={pid}
                    color={rec.decision === "ALLOW" ? "green" : "grey"}
                  >
                    {pid}
                  </Badge>
                ))}
              </SpaceBetween>
            ),
          },
          {
            id: "score",
            header: "Risk Score",
            width: 115,
            cell: (rec) => (
              <span className="fg-mono tabular-nums">
                <strong>{rec.blastRadiusScore}</strong> / 100
              </span>
            ),
          },
          {
            id: "inspect",
            header: "Action",
            width: 100,
            cell: (rec) => (
              <Button
                variant="inline-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRecord(rec);
                }}
              >
                Inspect
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}
