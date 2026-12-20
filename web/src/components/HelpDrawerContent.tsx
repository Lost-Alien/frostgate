"use client";

import React from "react";
import HelpPanel from "@cloudscape-design/components/help-panel";
import Box from "@cloudscape-design/components/box";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Link from "@cloudscape-design/components/link";
import Button from "@cloudscape-design/components/button";
import { DEMO_REPO } from "@/lib/api";
import { InlineCodeText } from "./InlineCodeText";

interface Props {
  onOpenGuide?: () => void;
}

export function HelpDrawerContent({ onOpenGuide }: Props) {
  return (
    <HelpPanel
      header={<h2>FrostGate Reference</h2>}
      footer={
        <div>
          <Box variant="h4">Resources</Box>
          <SpaceBetween size="xxs">
            <Link external href="https://github.com/Lost-Alien/frostgate">
              FrostGate source repository
            </Link>
            <Link external href={`https://github.com/${DEMO_REPO}`}>
              Protected demo repo ({DEMO_REPO})
            </Link>
            <Link external href="https://docs.cedarpolicy.com/">
              AWS Cedar policy documentation
            </Link>
            <Link external href="https://cloudscape.design/">
              Cloudscape Design System
            </Link>
          </SpaceBetween>
        </div>
      }
    >
      <SpaceBetween size="m">
        {onOpenGuide && (
          <Button variant="primary" onClick={onOpenGuide}>
            Open Interactive Guide &amp; Tour
          </Button>
        )}

        <Box variant="p">
          FrostGate evaluates real GitHub pull requests against a December Holiday Code Freeze
          using deterministic syntax-tree parsers, AWS Cedar policy-as-code, and atomic DynamoDB
          break-glass leases.
        </Box>

        <div>
          <Box variant="h4">Blast-Radius point formula</Box>
          <Box variant="p">
            Each AST or policy rule adds transparent points (capped at 100). Comments and string
            literals never trigger findings.
          </Box>
          <ul>
            <li>
              <strong>+40</strong>: Destructive SQL DDL (<code>DROP TABLE</code>,{" "}
              <code>DROP COLUMN</code>, <code>TRUNCATE</code>)
            </li>
            <li>
              <strong>+35</strong>: Over-permissive IAM wildcard (<code>Action: *</code> or{" "}
              <code>Resource: *</code>)
            </li>
            <li>
              <strong>+30</strong>: Unguarded SQL <code>DELETE</code>/<code>UPDATE</code> without{" "}
              <code>WHERE</code>, or public ingress
            </li>
            <li>
              <strong>+25</strong>: Critical payment/auth function edit or unguarded retry loop
            </li>
            <li>
              <strong>+20</strong>: Non-concurrent index or &gt;= 50% path owners on winter leave
            </li>
          </ul>
        </div>

        <div>
          <Box variant="h4">AWS Cedar policy rules</Box>
          <Box variant="p">
            Evaluated natively inside AWS Lambda via <code>@cedar-policy/cedar-wasm</code>:
          </Box>
          <ul>
            <li>
              <code>allow-outside-freeze</code>: permits merges when freeze is paused.
            </li>
            <li>
              <code>allow-low-risk-during-freeze</code>: permits PRs under threshold with zero
              destructive DDL or IAM wildcards.
            </li>
            <li>
              <code>allow-valid-break-glass</code>: permits emergency merges when an active lease
              matches exact <code>(repo, prNumber, headSha)</code>.
            </li>
            <li>
              <code>forbid-stale-break-glass-sha</code>: blocks any PR if a new commit is pushed
              after the break-glass lease was granted.
            </li>
            <li>
              <code>forbid-high-risk-without-valid-lease</code>: default deny for risky PRs during
              holiday freeze.
            </li>
          </ul>
        </div>

        <div>
          <Box variant="h4">DynamoDB conditional-write invariant</Box>
          <Box variant="p">
            <InlineCodeText text="Break-glass leases write with `attribute_not_exists(pk) OR expires_at_epoch < :now`. Concurrent claims" />{" "}
            resolve atomically to exactly one <strong>HTTP 200</strong> and one{" "}
            <strong>HTTP 409</strong> (<code>ConditionalCheckFailedException</code>). Because
            DynamoDB TTL deletion can lag asynchronously, checking <code>expires_at_epoch</code>{" "}
            explicitly prevents stale lock contention.
          </Box>
        </div>
      </SpaceBetween>
    </HelpPanel>
  );
}
