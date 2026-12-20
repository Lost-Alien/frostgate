# FrostGate

**Holiday Code-Freeze Blast-Radius & Break-Glass Gatekeeper**, running live on **AWS `ap-south-1` (Mumbai)**.

Every December, peak traffic hits engineering teams right as most primary owners take winter leave. FrostGate inspects real GitHub pull requests using genuine AST parsers, enforces holiday freeze rules with **AWS Cedar**, and manages time-boxed, SHA-pinned emergency mutex leases using **Amazon DynamoDB conditional writes + TTL**.

> Built by **Dev Kumar Sharma** ([`Lost-Alien`](https://github.com/Lost-Alien)) for **WeMakeDevs × AWS Winter Hacks (Dec 2026)**.

---

## Live Links

| Resource | URL |
| --- | --- |
| **Demo Video (YouTube, 2:38 HD)** | https://youtu.be/-dkiJ1L000o |
| **Interactive Product Guide & Live Tour** | https://prod.d1pikkhj3l5tce.amplifyapp.com/#guide |
| **Command Center (AWS Amplify HTTPS)** | https://prod.d1pikkhj3l5tce.amplifyapp.com |
| **AWS API Gateway Health (`ap-south-1`)** | https://q8rnih2k3l.execute-api.ap-south-1.amazonaws.com/health |
| **Protected Demo Repo (3 real PRs)** | https://github.com/Lost-Alien/frostgate-holiday-shop |
| **PR #1 (Blocked: `DROP COLUMN` + `DELETE`)** | https://github.com/Lost-Alien/frostgate-holiday-shop/pull/1 |
| **PR #2 (SEV-1 Hotfix: Break-Glass candidate)** | https://github.com/Lost-Alien/frostgate-holiday-shop/pull/2 |
| **PR #3 (Allowed: Low-risk banner edit)** | https://github.com/Lost-Alien/frostgate-holiday-shop/pull/3 |

---

## Why `CODEOWNERS` Isn't Enough During a Holiday Freeze

| Capability | GitHub `CODEOWNERS` / Branch Protection | FrostGate |
| --- | --- | --- |
| Calendar-aware winter freeze windows | No | Yes (`Dec 18 – Jan 2`, live DynamoDB config) |
| Holiday OOO owner awareness | No | Yes (`+20` risk when >= 50% of path owners are on winter leave) |
| Syntax-tree blast-radius analysis | Path-matching only | Real TS, Python, SQL, and IAM/IaC AST parsers |
| Transparent risk formula | None | Itemized `+points` per finding capped at `100` |
| Emergency override mutex | Admin bypass with no lock | Time-boxed, SHA-pinned DynamoDB mutex lease (`200` vs `409`) |
| Commit-SHA override binding | Manual | Cedar rejects stale leases if a new commit is pushed |
| Automatic post-incident re-lock | Manual (often forgotten) | DynamoDB TTL (`ttl_epoch`) auto-expires the lease |
| Escalation & immutable audit trail | Fragmented | Amazon SNS + append-only DynamoDB ledger + CloudWatch JSON |

---

## Architecture

```mermaid
flowchart LR
    GH["GitHub PR / Webhook<br/>(HMAC-SHA256 verified)"] --> APIGW["Amazon API Gateway<br/>HTTP API v2 (ap-south-1)"]
    UI["Next.js Command Center<br/>(AWS Cloudscape Design System, Amplify HTTPS)"] --> APIGW
    APIGW --> L["AWS Lambda (Node.js 22)<br/>Least-privilege IAM"]
    L --> AST["Deterministic AST Engine<br/>TypeScript · SQL · Python · IAM/HCL"]
    AST --> CEDAR["AWS Cedar WASM<br/>holiday_freeze.cedar"]
    CEDAR --> DDB[("Amazon DynamoDB<br/>FrostGateTable-prod + TTL")]
    L --> SNS["Amazon SNS<br/>Holiday Alerts Topic"]
    L --> CW["CloudWatch Logs<br/>Structured JSON"]
    L --> GBC["GitHub PR Comment API<br/>AST-cited verdict & runbook"]
```

### Key Distributed-Systems & Security Invariants
- **Genuine AST Traversal (zero regex pretense):**
  - `typescript` Compiler API (`ts.createSourceFile` + `ts.forEachChild`) for `.ts/.tsx/.js/.jsx`.
  - `node-sql-parser` real SQL AST for `.sql` (`AlterTable.DropColumn`, `DropStatement`, `TruncateStatement`, unguarded `DeleteStatement(noWhere)`, non-concurrent `CreateIndexStatement`).
  - `@lezer/python` syntax tree cursor traversal for `.py`.
  - `JSON.parse`, `yaml.parseDocument`, and comment-stripped HCL block parsing for IAM policies, CI configs, and Terraform `.tf`.
- **AWS Cedar Default-Deny Policy ([`backend/policies/holiday_freeze.cedar`](backend/policies/holiday_freeze.cedar)):**
  - `allow-outside-freeze`
  - `allow-low-risk-during-freeze`
  - `allow-valid-break-glass` (exact match on `repo`, `pr_number`, `pr_sha`, and `now_epoch < lease_expires_at_epoch`)
  - `forbid-stale-break-glass-sha` (explicitly blocks mutated commit SHAs)
  - `forbid-high-risk-without-valid-lease`
- **DynamoDB Key Design (`FrostGateTable-prod`, `PAY_PER_REQUEST`, SSE, TTL on `ttl_epoch`):**
  - `LEASE#<repo>` / `ACTIVE`: `PutItem` with `ConditionExpression: "attribute_not_exists(pk) OR expires_at_epoch < :now"`. Conflicts return **HTTP 409** (`ConditionalCheckFailedException`).
  - `LEASE#RACE#<repo>#<id>` / `ACTIVE`: isolated concurrent mutex test records (5-minute TTL cleanup).
  - `AUDIT#<repo>` / `<iso_ts>#<eval_id>`: append-only ledger (`ConditionExpression: "attribute_not_exists(pk) AND attribute_not_exists(sk)"`).
  - `DELIVERY#<github_delivery_id>` / `GITHUB`: webhook idempotency keys (24-hour TTL).
  - `CONFIG#<repo>` / `FREEZE`: holiday freeze calendar, threshold, and OOO roster.

---

## Repository Layout

```text
├── backend/
│   ├── policies/holiday_freeze.cedar   # Formal AWS Cedar policy-as-code
│   ├── src/analyzer/                   # TS, Python, SQL, IAM/HCL AST analyzers & rollback builder
│   ├── src/policy/cedarEvaluator.ts    # @cedar-policy/cedar-wasm runtime evaluator
│   ├── src/store/dynamoStore.ts        # DynamoDB conditional writes, TTL, immutable audit ledger
│   ├── src/notify/snsNotifier.ts       # Amazon SNS escalation publisher
│   ├── src/github/                     # HMAC webhook auth, REST PR fetcher, comment formatter
│   ├── src/server.ts                   # Zod-validated HTTP router + structured JSON logger
│   ├── src/lambda.ts                   # AWS Lambda HTTP API v2 entrypoint
│   ├── build-lambda.mjs                # esbuild bundler + Cedar WASM asset packager
│   └── tests/                          # Vitest suites (AST false-positives, Cedar, concurrency, HMAC)
├── web/                                # Next.js 15 Command Center on AWS Cloudscape (static export)
└── infra/
    ├── template.yaml                   # Backend CloudFormation IaC (API GW, Lambda, DynamoDB, SNS, IAM)
    ├── frontend-template.yaml          # AWS Amplify Hosting CloudFormation stack (HTTPS)
    ├── deploy.ps1                      # One-command AWS backend deployment
    └── deploy-frontend.ps1             # One-command AWS Amplify Hosting deployment
```

---

## Security Model (Public Sandbox vs. Production)

- **Repository Allowlist & Zero Broad Tokens:** `GITHUB_TOKEN` is optional and never harvested from local CLI credentials. When supplied, it must be a Fine-Grained PAT scoped solely to `ALLOWED_GITHUB_REPO` (`Lost-Alien/frostgate-holiday-shop`, Contents: Read, Pull requests: Read & Write). External public PR URLs are fetched unauthenticated (read-only) and comment posting is blocked outside the allowlist.
- **Webhook Integrity & Replay Protection:** Every `POST /webhooks/github` request verifies `X-Hub-Signature-256` using HMAC-SHA256 + `crypto.timingSafeEqual` (returning `401` on mismatch), responds `200` to `ping` events, and claims `X-GitHub-Delivery` atomically in DynamoDB (`DELIVERY#<id>`, 24h TTL).
- **Public Demo Sandbox Controls:** This hackathon deployment keeps the Command Center open so judges can click through PR evaluations, Break-Glass leases, and roster toggles without signing in. A one-click **Reset defaults** control (`POST /config/reset`) restores the default Winter Freeze state and clears any active lease. Production deployments should sit behind AWS IAM / API Gateway JWT authorizers (Amazon Cognito or GitHub OIDC).

---

## Local Development & Verification

```bash
# Backend tests, typecheck & Lambda bundle
cd backend
npm install
npm run typecheck
npm test
npm run build

# Frontend typecheck & production static export
cd ../web
npm install
npm run typecheck
npm run build
```

### Deploy to Your AWS Account (`ap-south-1`)

```powershell
# 1. Deploy API Gateway, Lambda (Cedar WASM), DynamoDB (TTL), SNS, and least-privilege IAM
.\infra\deploy.ps1 -Profile <your-aws-profile> -Region ap-south-1

# 2. Set web/.env.production with NEXT_PUBLIC_API_URL=<ApiEndpoint> and build web/
# 3. Deploy static Command Center to AWS Amplify Hosting (HTTPS)
.\infra\deploy-frontend.ps1 -Profile <your-aws-profile> -Region ap-south-1
```

---

## Open-Source Credits & Licenses

Per WeMakeDevs × AWS Winter Hacks Rule 03, FrostGate builds on the following open-source libraries under their respective licenses:

| Package / Project | Role | License |
| --- | --- | --- |
| **AWS Cedar** (`@cedar-policy/cedar-wasm`) | Policy-as-code authorization engine compiled to WASM inside Lambda | Apache-2.0 |
| **AWS Cloudscape Design System** (`@cloudscape-design/components`, `@cloudscape-design/global-styles`, `@cloudscape-design/design-tokens`) | AWS-native console UI components, Light/Dark modes, and accessibility primitives | Apache-2.0 |
| **`typescript`** | Compiler API AST parser for `.ts`, `.tsx`, `.js`, and `.jsx` diffs | Apache-2.0 |
| **`@lezer/python`** | Concrete syntax tree parser for Python diffs | MIT |
| **`node-sql-parser`** | SQL AST parser detecting DDL drops, unguarded writes, and non-concurrent indexes | Apache-2.0 |
| **`yaml`** | AST document parser for CI workflow and IaC YAML files | ISC |
| **`Next.js`** | React framework powering the static-exported Command Center (`output: "export"`) | MIT |

---

## AI Coding Tools Disclosure

Per WeMakeDevs × AWS Winter Hacks Rule 03, this project was built solo by **Dev Kumar Sharma** (`Lost-Alien`) with assistance from **Google Antigravity (Gemini)** and **Gemini** for code scaffolding, TypeScript/Next.js implementation, CloudFormation IaC, unit test drafting, and architecture review. All architecture decisions, live AWS `ap-south-1` deployments, GitHub PR integrations, and multi-viewport visual QA checks were executed and verified during the hackathon window (December 20, 2026).

---

## License

MIT License. Copyright (c) 2026 Dev Kumar Sharma.
