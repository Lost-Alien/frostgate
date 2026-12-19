# FrostGate: Holiday Code-Freeze Demo Video Script (Target: 2:45)

> **Rule check:** Winter Hacks requires a public or unlisted YouTube video **strictly under 3:00**. There is no live demo, so everything judges see must appear in the video. Verify the link opens in an **incognito / signed-out browser** before submitting.

## Shot List & Timing

| Time | Scene on Screen | Narration (Calm, Direct, Zero Hype) |
| --- | --- | --- |
| **0:00 to 0:20** | FrostGate live AWS Amplify UI top bar (`Dec 18 – Jan 2 · 4 protected · 1 on-call`) | "Every December, teams at Amazon, Netflix, and banks go into holiday code freeze while most engineers are offline. GitHub `CODEOWNERS` only matches file paths. It doesn't know who's on winter break, can't parse AST risk, and can't enforce single-use emergency overrides. This is **FrostGate**, running live on AWS `ap-south-1`." |
| **0:20 to 0:55** | Split screen: FrostGate UI evaluating **PR #1** (`Lost-Alien/frostgate-holiday-shop#1`) + live GitHub PR #1 comment tab | "PR #1 claims to update a winter promo banner. FrostGate fetches the real changed files, walks genuine TypeScript and SQL syntax trees, and catches a hidden `AlterTable.DropColumn` on `legacy_tax_code` and an unguarded `DELETE FROM promo_cache` with zero `WHERE` clause. Blast radius hits **100/100** against our limit of **40**, with every point itemized transparently. AWS Cedar returns `DENY` via `forbid-high-risk-without-valid-lease`, sends an SNS alert, and posts an automated AST review comment directly on the PR." |
| **0:55 to 1:10** | Click **PR #3 · Safe Copy** | "Meanwhile, PR #3 only tweaks banner copy in an active on-call engineer's folder. Score is **0/100**, and Cedar allows it immediately (`allow-low-risk-during-freeze`). Notice the comment tab shows the automated AST review comment directly on the PR." |
| **1:10 to 1:45** | Click **PR #2 · Break-glass** -> Blocked (45/100) -> Acquire Break-Glass Lease -> Re-check PR #2 -> Allowed -> Click **Test stale commit SHA rejection** | "When a real checkout SEV-1 hits during winter break, PR #2 is blocked at **45/100** because Billing owners are on winter leave. I issue a single-use, 15-minute Break-Glass Lease pinned strictly to `(repo, prNumber, headSha)` with a live DynamoDB TTL countdown. Re-running PR #2 flips Cedar to `ALLOW`. Now watch what happens if someone pushes a new commit SHA after approval: Cedar detects the mismatch and blocks it immediately (`forbid-stale-break-glass-sha`)." |
| **1:45 to 2:10** | Click **Fire 2 simultaneous claims** in Concurrent Lock Verifier | "What if two on-call engineers click Break-Glass at the exact same millisecond during an outage? FrostGate fires two concurrent `PutItem` calls against DynamoDB with `ConditionExpression: attribute_not_exists(pk) OR expires_at_epoch < :now`. Exactly one gets **HTTP 200** and the second gets **HTTP 409** with `ConditionalCheckFailedException`, both showing matching DynamoDB base32 Request IDs. Even if TTL cleanup lags, the condition checks `expires_at_epoch < :now` explicitly." |
| **2:10 to 2:35** | Expand **AWS engineering proof** drawer + quick cut to AWS Console (`FrostGateTable-prod`, `/aws/lambda/frostgate-api-prod` CloudWatch JSON logs, confirmed SNS email alert, and GitHub webhook delivery `200 OK`) | "Under the hood, everything runs via CloudFormation in `ap-south-1`: API Gateway HTTP API, Lambda Node 22 bundling `@cedar-policy/cedar-wasm`, DynamoDB with TTL and append-only audit keys, least-privilege IAM, and SNS. Notice the immutable audit ledger even preserves our `deadbeef` stale-SHA rejection test. And here's the live HMAC-verified GitHub webhook delivery returning `200 OK` plus the confirmed SNS alert email." |
| **2:35 to 2:45** | Closing view of FrostGate UI + `Reset defaults` button + repo URL | "FrostGate keeps holiday freezes auditable and safe so engineers actually stay off call over winter break. Source code, CloudFormation IaC, and live PRs are linked below." |

## Pre-Recording Checklist
1. Confirm the AWS SNS subscription email in Gmail (`devkumar31478@gmail.com`) so live alert emails arrive during recording.
2. Open `https://prod.d1pikkhj3l5tce.amplifyapp.com` in a clean Chrome window at `1440×900` (100% zoom).
3. Click **Reset defaults** once so no stray lease is active before you press Record.
4. Keep 4 background tabs ready:
   - `https://github.com/Lost-Alien/frostgate-holiday-shop/pull/1` (refresh so AST review comment is visible)
   - `https://github.com/Lost-Alien/frostgate-holiday-shop/settings/hooks` (showing the green `200 OK` ping delivery)
   - AWS Console -> DynamoDB -> `FrostGateTable-prod` -> Explore table items (`ap-south-1`)
   - AWS Console -> CloudWatch -> `/aws/lambda/frostgate-api-prod` (latest stream)
5. Say **"posts an automated AST review comment directly on the PR"** (never "GitHub Checks").
6. Record at 1080p, clear audio, **stop before 2:55**.
7. Upload to YouTube as **Unlisted** or **Public**. Verify the link opens in an **Incognito** window before submitting.
