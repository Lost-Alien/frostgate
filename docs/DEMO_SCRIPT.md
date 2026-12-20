# FrostGate: Holiday Code-Freeze Demo Video Script (Target: 2:45)

> **Rule check:** Winter Hacks requires a public or unlisted YouTube video **strictly under 3:00**. There is no live demo, so everything judges see must appear in the video. Verify the link opens in an **incognito / signed-out browser** before submitting.

## Shot List & Timing

| Time | Scene on Screen | Narration (Calm, Direct, Zero Hype) |
| --- | --- | --- |
| **0:00 to 0:20** | FrostGate live AWS Amplify UI built with AWS Cloudscape (`Winter Code Freeze active: Dec 18 - Jan 2`, 4 primary owners on winter leave, 1 skeleton engineer on call) | "Every December, most of a team is finally on winter break with family while one skeleton engineer holds the pager at 3 AM. One hidden `DROP COLUMN` ruins everyone's holiday. GitHub `CODEOWNERS` only matches static file paths — it doesn't know who's on winter leave, can't parse AST risk, and can't enforce time-boxed, SHA-pinned emergency mutex leases. This is **FrostGate**, running live on AWS `ap-south-1`." |
| **0:20 to 0:55** | FrostGate UI evaluating **`PR #1 Critical block (100)`** (`Lost-Alien/frostgate-holiday-shop#1`) showing **`AST & Risk Findings`**, **`AWS Cedar Trace`**, and **`Rollback Runbook`** tabs + live GitHub PR #1 comment tab | "PR #1 claims to update a winter promo banner. FrostGate fetches the real changed files, walks genuine TypeScript and SQL syntax trees, and catches a hidden `AlterTable.DropColumn` on `legacy_tax_code` and an unguarded `DELETE FROM promo_cache` with zero `WHERE` clause. Blast radius hits **100 / 100** against our limit of **40**, with every point itemized transparently. AWS Cedar returns `DENY` via `forbid-high-risk-without-valid-lease`, sends an SNS alert, and posts an automated AST review comment directly on the PR." |
| **0:55 to 1:10** | Click **`PR #3 Safe copy (0)`** | "Meanwhile, PR #3 only tweaks banner copy in an active on-call engineer's folder. Score is **0 / 100**, and Cedar allows it immediately (`allow-low-risk-during-freeze`), posting an automated AST review comment directly on the PR." |
| **1:10 to 1:45** | Click **`PR #2 Break-glass (45)`** -> Blocked (45/100) -> click **`Sync to Break-Glass form`** -> click **`Acquire break-glass lease`** -> re-evaluate PR #2 (Allowed) -> click **`Simulate stale SHA (post-override push)`** | "When a real checkout SEV-1 hits during winter break, PR #2 is blocked at **45 / 100** because Billing owners are on winter leave. I issue a time-boxed, SHA-pinned mutex lease bound strictly to `(repo, PR #, commit SHA)` with a live DynamoDB TTL countdown. Re-running PR #2 flips Cedar to `ALLOW`. Now watch what happens if someone pushes a new commit SHA after approval: clicking `Simulate stale SHA (post-override push)` proves Cedar catches the mismatch and blocks it immediately (`forbid-stale-break-glass-sha`)." |
| **1:45 to 2:10** | In **`Concurrent lock verifier`**, click **`Fire 2 simultaneous claims`** | "What if two on-call engineers click Break-Glass at the exact same millisecond during an outage? FrostGate fires two concurrent `PutItem` calls against DynamoDB with `ConditionExpression: attribute_not_exists(pk) OR expires_at_epoch < :now`. Exactly one gets **HTTP 200** and the second gets **HTTP 409** with `ConditionalCheckFailedException`, both showing matching 52-char DynamoDB base32 Request IDs. Even if TTL cleanup lags, the condition checks `expires_at_epoch < :now` explicitly." |
| **2:10 to 2:35** | Click **`Info`** drawer briefly, toggle **`Dark mode`** for 2 seconds, scroll to **`Append-Only Audit Ledger`** and click an **`Evaluated (IST)`** timestamp for the UTC popover, then cut to AWS Console (`FrostGateTable-prod`, `/aws/lambda/frostgate-api-prod` CloudWatch JSON logs, confirmed SNS email alert in Gmail, and GitHub webhook delivery `200 OK`) | "Under the hood, everything runs via CloudFormation in `ap-south-1`: API Gateway HTTP API, Lambda Node 22 bundling `@cedar-policy/cedar-wasm`, DynamoDB with TTL and append-only audit keys, least-privilege IAM, and SNS. The `Append-Only Audit Ledger` preserves full history with IST/UTC inspection. And here are the live HMAC-verified GitHub webhook `200 OK` delivery and confirmed SNS alert email." |
| **2:35 to 2:45** | Closing view of FrostGate UI with **`Reset defaults`** visible + repo URL | "FrostGate keeps holiday freezes auditable and safe so engineers actually stay off call over winter break. Source code, CloudFormation IaC, and live PRs are linked below." |

## Pre-Recording Checklist
1. **Live Lambda & SNS are ready:** The repo-scoped Fine-Grained GitHub PAT (`Lost-Alien/frostgate-holiday-shop` only) is already live on `frostgate-api-prod`, and the Amazon SNS email subscription (`devkumar31478@gmail.com`) is already confirmed.
2. Open `https://prod.d1pikkhj3l5tce.amplifyapp.com` in a clean Chrome window at **100% zoom** (use 110% only on a `1920x1080` display).
3. Click **`Reset defaults`** once so no stray lease is active before you press Record.
4. Keep 5 background tabs ready in order:
   - `https://github.com/Lost-Alien/frostgate-holiday-shop/pull/1` (refresh so the AST review comment is visible)
   - Gmail showing the confirmed SNS alert email
   - AWS Console -> DynamoDB -> `FrostGateTable-prod` -> Explore table items (`ap-south-1`)
   - AWS Console -> CloudWatch -> `/aws/lambda/frostgate-api-prod` (latest stream)
   - `https://github.com/Lost-Alien/frostgate-holiday-shop/settings/hooks` (showing the green `200 OK` ping delivery)
5. Say **"posts an automated AST review comment directly on the PR"** (never "GitHub Checks").
6. Record at 1080p, clear audio, **stop before 2:55**.
7. Upload to YouTube as **Unlisted** or **Public**. Verify the link opens in an **Incognito** window before submitting.
