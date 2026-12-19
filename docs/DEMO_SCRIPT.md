# FrostGate — Holiday Code-Freeze Demo Video Script (Target: 2:45)

> **Rule check:** Winter Hacks requires a public or unlisted YouTube video **strictly under 3:00**. There is no live demo — everything judges see must appear in the video. Verify the link opens in an **incognito / signed-out browser** before submitting.

## Shot List & Timing

| Time | Scene on Screen | Narration (Calm, Direct, Zero Hype) |
| --- | --- | --- |
| **0:00 – 0:20** | FrostGate live AWS Amplify UI top bar (`Dec 18 – Jan 2 · 4 protected · 1 on-call`) | "Every December, teams at Amazon, Netflix, and banks go into holiday code freeze while most engineers are offline. GitHub `CODEOWNERS` only matches file paths—it doesn't know who's on winter break, can't parse AST risk, and can't enforce single-use emergency overrides. This is **FrostGate**, running live on AWS `ap-south-1`." |
| **0:20 – 0:55** | Split screen: FrostGate UI evaluating **PR #1** (`Lost-Alien/frostgate-holiday-shop#1`) + live GitHub PR #1 comment tab | "PR #1 claims to update a winter promo banner. FrostGate fetches the real changed files, walks genuine TypeScript and SQL syntax trees, and catches a hidden `AlterTable.DropColumn` on `legacy_tax_code` and an unguarded `DELETE FROM promo_cache` with zero `WHERE` clause. Blast radius hits **100/100** against our limit of **40**—every point itemized transparently. AWS Cedar returns `DENY` via `forbid-high-risk-without-valid-lease`, sends an SNS escalation, and posts this AST-cited comment right onto GitHub." |
| **0:55 – 1:10** | Click **PR #3 · Safe Copy** | "Meanwhile, PR #3 only tweaks banner copy in an active on-call engineer's folder. Score is **0/100**, and Cedar allows it immediately (`allow-low-risk-during-freeze`)." |
| **1:10 – 1:45** | Click **PR #2 · SEV-1 Hotfix** -> Blocked (45/100) -> Acquire Break-Glass Lease -> Re-check PR #2 -> Allowed -> Click **Test stale commit SHA rejection** | "When a real checkout SEV-1 hits during winter break, PR #2 is blocked at **45/100** because Billing owners are on winter leave. I issue a single-use, 15-minute Break-Glass Lease pinned strictly to `(repo, prNumber, headSha)` with a live DynamoDB TTL countdown. Re-running PR #2 flips Cedar to `ALLOW`. Now watch what happens if someone pushes a new commit SHA after getting approval—Cedar detects the mismatch and immediately blocks it (`forbid-stale-break-glass-sha`)." |
| **1:45 – 2:10** | Click **Fire 2 simultaneous claims** in Concurrent Lock Verifier | "What if two on-call engineers click Break-Glass at the exact same millisecond during an outage? FrostGate fires two concurrent `PutItem` calls against DynamoDB with `ConditionExpression: attribute_not_exists(pk) OR expires_at_epoch < :now`. Exactly one gets **HTTP 200**; the second gets **HTTP 409** with `ConditionalCheckFailedException`. Auto-cleaned by DynamoDB TTL in 5 minutes." |
| **2:10 – 2:35** | Expand **AWS Engineering Proof** drawer + quick cut to AWS Console (`FrostGateTable-prod` items & TTL, `frostgate-api-prod` CloudWatch structured logs, `frostgate-holiday-alerts-prod` SNS topic) | "Under the hood, everything runs live via CloudFormation in `ap-south-1`: API Gateway HTTP API, Lambda Node 22 bundling `@cedar-policy/cedar-wasm`, DynamoDB with TTL and append-only audit keys, and least-privilege IAM plus SNS. Here are the live DynamoDB audit items and structured CloudWatch logs from this exact run." |
| **2:35 – 2:45** | Toggle **Ananya Verma** from `Winter leave` to `On-call active` (or closing view of FrostGate repo & live URL) | "FrostGate keeps holiday freezes honest, auditable, and safe—so engineers actually stay off call over winter break. Code, CloudFormation template, and live PRs are linked below." |

## Pre-Recording Checklist
1. Open `https://prod.d1pikkhj3l5tce.amplifyapp.com` in a clean Chrome window at `1440×900` (100% zoom).
2. Open 3 background tabs:
   - `https://github.com/Lost-Alien/frostgate-holiday-shop/pull/1` (refresh so AST comment is visible)
   - AWS Console → DynamoDB → `FrostGateTable-prod` → Explore table items (`ap-south-1`)
   - AWS Console → CloudWatch → `/aws/lambda/frostgate-api-prod` (latest stream)
3. Ensure no active break-glass lease is lingering on `Lost-Alien/frostgate-holiday-shop` before pressing Record (`Revoke & re-lock freeze` if needed).
4. Record at 1080p, clear audio, **stop before 2:55**.
5. Upload to YouTube as **Unlisted** or **Public**. Test opening the URL in an **Incognito** window before submitting!
