# FrostGate: WeMakeDevs x AWS Winter Hacks Submission Writeup

## Problem
Every December, engineering teams across e-commerce, payments, and infrastructure enter a **Holiday Code Freeze**. Peak shopping traffic hits right as most primary owners take winter leave, leaving a skeleton on-call rotation holding the pager at 3 AM.

Existing GitHub controls fall short during a freeze:
- `CODEOWNERS` only matches static file paths: it has no concept of holiday freeze calendars or who is currently on winter leave.
- Branch protection is all-or-nothing: either it blocks genuine SEV-1 outage fixes, or an admin clicks bypass with no atomic lock, no commit-SHA binding, and no automatic re-lock.

## What I Built: FrostGate
**FrostGate** is a Holiday Code-Freeze Blast-Radius & Break-Glass Gatekeeper running live on AWS `ap-south-1` (Mumbai). It protects engineers on winter leave by analyzing real GitHub pull requests deterministically, enforcing formal policy-as-code with **AWS Cedar**, and issuing time-boxed, SHA-pinned, auto-expiring emergency mutex leases with **Amazon DynamoDB conditional writes + TTL**.

### Key Capabilities
1. **Genuine AST Blast-Radius Engine (zero regex pretense):**
   - **TypeScript / JavaScript:** `typescript` Compiler API syntax tree traversal (`CallExpression`, `WhileStatement`, `IfStatement`, `FunctionDeclaration`).
   - **SQL:** `node-sql-parser` real AST checks (`AlterTable.DropColumn`, `DropStatement`, `TruncateStatement`, unguarded `DeleteStatement(noWhere)`, non-concurrent `CreateIndexStatement`).
   - **Python:** `@lezer/python` concrete syntax tree cursor traversal (`WhileStatement`, `CallExpression`, `FunctionDefinition`).
   - **IAM / IaC:** JSON, YAML, and comment-stripped Terraform HCL parsers catching wildcard `Action: "*"` / `Resource: "*"` and non-HTTP `0.0.0.0/0` ingress.
   - Unit tests confirm strings and comments containing `"DROP TABLE"` or `"while True"` produce **zero false positives**.
2. **Transparent Blast-Radius Formula + Holiday OOO Roster:**
   - Scores are itemized point-by-point (`min(100, sum)`) alongside winter-break ownership exposure (`+20` when >= 50% of changed-path owners are marked `WINTER_OOO`).
3. **AWS Cedar Policy-as-Code (`@cedar-policy/cedar-wasm`):**
   - Default-deny `.cedar` policies executed directly inside AWS Lambda Node 22 (`allow-outside-freeze`, `allow-low-risk-during-freeze`, `allow-valid-break-glass`, `forbid-stale-break-glass-sha`, `forbid-high-risk-without-valid-lease`).
4. **Atomic Break-Glass Leases + TTL Auto-Lock-Back (DynamoDB):**
   - Scoped strictly to `(repo, prNumber, headSha)`: pushing a new commit after override immediately invalidates the lease.
   - Acquired via `POST /lease/acquire` with `ConditionExpression: "attribute_not_exists(pk) OR expires_at_epoch < :now"`: concurrent claims return exactly one **HTTP 200** and one **HTTP 409 Conflict (`ConditionalCheckFailedException`)**.
   - Auto-expires via DynamoDB TTL (`ttl_epoch`) so the freeze re-locks automatically.
5. **Immutable Audit Ledger, SNS Escalation & Real GitHub PR Comments:**
   - Append-only DynamoDB audit ledger (`attribute_not_exists(pk) AND attribute_not_exists(sk)`).
   - Real HMAC-SHA256 webhook verification (`X-Hub-Signature-256` on `POST /webhooks/github`, failing closed when secret is missing) + DynamoDB webhook delivery idempotency (`DELIVERY#<id>`, 24h TTL).
   - Amazon SNS alerts for high-risk blocks and break-glass activations.
   - Upserts AST-cited Markdown comments (with exact `file:line`, `astNode`, policy ID, and AST-grounded rollback runbook) directly onto GitHub PRs.
6. **Built-In Interactive Product Guide & 7-Mission Live Tour (`#guide`):**
   - Plain-English Holiday Bakery analogy, 4-step visual map, glossary, live 7-mission AWS walkthrough with auto-checking progress bar, and expandable technical FAQs directly inside the AWS Cloudscape console at `https://prod.d1pikkhj3l5tce.amplifyapp.com/#guide`.

## Where AWS Fits
All infrastructure is defined in CloudFormation (`infra/template.yaml`, `infra/frontend-template.yaml`) and deployed live in `ap-south-1`:
- **Amazon API Gateway (HTTP API v2):** public REST (`/health`, `/evaluate`, `/config`, `/config/reset`, `/lease`, `/lease/acquire`, `/lease/revoke`, `/lease/race-test`, `/audit`) and GitHub webhook ingress (`POST /webhooks/github`).
- **AWS Lambda (`nodejs22.x`):** runs AST parsers, `@cedar-policy/cedar-wasm`, and AWS SDK v3 with least-privilege IAM.
- **Amazon DynamoDB (`FrostGateTable-prod`, on-demand + TTL):** break-glass mutex locks, webhook idempotency keys, freeze config/roster, and immutable audit ledger.
- **Amazon SNS (`frostgate-holiday-alerts-prod`):** escalation notifications on emergency overrides and critical blocks.
- **Amazon CloudWatch Logs:** structured JSON evaluation, conflict, and security logs (`/aws/lambda/frostgate-api-prod`).
- **AWS Amplify Hosting (HTTPS):** hosts the Next.js Command Center static export.
- **AWS Cedar (open-source, Apache-2.0):** policy-as-code authorization engine compiled to WASM inside Lambda.
- **AWS Cloudscape Design System (open-source, Apache-2.0):** console UI component library powering the Command Center with Light/Dark modes and accessible data tables.

## Live Demo Links
- **Demo Video (YouTube, 2:38 HD):** https://youtu.be/-dkiJ1L000o
- **Interactive Product Guide & Live Tour:** https://prod.d1pikkhj3l5tce.amplifyapp.com/#guide
- **FrostGate Command Center (AWS Amplify HTTPS):** https://prod.d1pikkhj3l5tce.amplifyapp.com
- **AWS API Gateway Health (`ap-south-1`):** `https://q8rnih2k3l.execute-api.ap-south-1.amazonaws.com/health`
- **Source Code:** `https://github.com/Lost-Alien/frostgate`
- **Live Protected Demo Repo (3 real PRs with FrostGate comments):** `https://github.com/Lost-Alien/frostgate-holiday-shop`
  - PR #1 (Blocked: hidden `DROP COLUMN` + unguarded `DELETE`): `https://github.com/Lost-Alien/frostgate-holiday-shop/pull/1`
  - PR #2 (SEV-1 hotfix: Break-Glass candidate): `https://github.com/Lost-Alien/frostgate-holiday-shop/pull/2`
  - PR #3 (Allowed: low-risk copy edit): `https://github.com/Lost-Alien/frostgate-holiday-shop/pull/3`

## Open-Source Credits & Licenses (Rule 03)

| Package / Project | Role | License |
| --- | --- | --- |
| **AWS Cedar** (`@cedar-policy/cedar-wasm`) | Policy-as-code authorization engine compiled to WASM inside Lambda | Apache-2.0 |
| **AWS Cloudscape Design System** (`@cloudscape-design/components`, `@cloudscape-design/global-styles`, `@cloudscape-design/design-tokens`) | Console UI components, Light/Dark modes, and accessibility primitives | Apache-2.0 |
| **`typescript`** | Compiler API AST parser for `.ts`, `.tsx`, `.js`, and `.jsx` diffs | Apache-2.0 |
| **`@lezer/python`** | Concrete syntax tree parser for Python diffs | MIT |
| **`node-sql-parser`** | SQL AST parser detecting DDL drops, unguarded writes, and non-concurrent indexes | Apache-2.0 |
| **`yaml`** | AST document parser for CI workflow and IaC YAML files | ISC |
| **`Next.js`** | React framework powering the static-exported Command Center (`output: "export"`) | MIT |

## AI Coding Tools Disclosure (Rule 03)
Built solo by **Dev Kumar Sharma** (`Lost-Alien`) with assistance from **Google Antigravity (Gemini)** for scaffolding, TypeScript/Next.js implementation, CloudFormation IaC authoring, test generation, debugging, and architecture review. The 1440p60 demo video was assembled using **Remotion** and **FFmpeg**, with voiceover generated via **`edge-tts` (`en-US-AndrewNeural`)**. All architecture decisions, AWS deployments, live GitHub PR verification, and visual QA checks were executed and verified directly during the event window (December 20, 2026).
