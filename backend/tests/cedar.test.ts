import { describe, it, expect } from "vitest";
import { evaluateHolidayFreezePolicy } from "../src/policy/cedarEvaluator.js";
import type { BreakGlassLease } from "../src/types.js";

const BASE_NOW = 1_766_200_000;

function makeLease(overrides: Partial<BreakGlassLease> = {}): BreakGlassLease {
  return {
    repo: "Lost-Alien/frostgate-holiday-shop",
    prNumber: 2,
    headSha: "deadbeef12345678",
    holder: "dev-oncall",
    approver: "ananya-lead",
    incidentId: "SEV1-2041",
    reason: "Checkout returning 500 on null promo discount code",
    issuedAtIso: "2026-12-20T00:00:00Z",
    issuedAtEpoch: BASE_NOW - 60,
    expiresAtEpoch: BASE_NOW + 840,
    ttlEpoch: BASE_NOW + 840,
    ttlMinutes: 15,
    pk: "LEASE#Lost-Alien/frostgate-holiday-shop",
    sk: "ACTIVE",
    ...overrides,
  };
}

describe("AWS Cedar Holiday Freeze Policy Evaluator", () => {
  it("allows merges when the holiday freeze window is inactive", () => {
    const res = evaluateHolidayFreezePolicy({
      repo: "Lost-Alien/frostgate-holiday-shop",
      prNumber: 1,
      prAuthor: "alice",
      headSha: "11111111aaaaaaaa",
      freezeActive: false,
      freezeWindowLabel: "Dec 18 – Jan 2",
      blastRadiusScore: 95,
      threshold: 40,
      hasDestructiveDdl: true,
      hasIamWildcard: true,
      oooOwnerRatioPct: 100,
      protectedEngineerNames: ["Ananya Verma"],
      activeLease: null,
      nowEpoch: BASE_NOW,
      topFindings: [],
    });
    expect(res.decision).toBe("ALLOW");
    expect(res.cedar.determiningPolicies).toContain("allow-outside-freeze");
  });

  it("allows low-risk PRs during an active holiday freeze", () => {
    const res = evaluateHolidayFreezePolicy({
      repo: "Lost-Alien/frostgate-holiday-shop",
      prNumber: 3,
      prAuthor: "bob",
      headSha: "22222222bbbbbbbb",
      freezeActive: true,
      freezeWindowLabel: "Dec 18 – Jan 2",
      blastRadiusScore: 15,
      threshold: 40,
      hasDestructiveDdl: false,
      hasIamWildcard: false,
      oooOwnerRatioPct: 0,
      protectedEngineerNames: [],
      activeLease: null,
      nowEpoch: BASE_NOW,
      topFindings: [],
    });
    expect(res.decision).toBe("ALLOW");
    expect(res.cedar.determiningPolicies).toContain("allow-low-risk-during-freeze");
  });

  it("blocks high-risk or destructive DDL PRs during freeze without a break-glass lease", () => {
    const res = evaluateHolidayFreezePolicy({
      repo: "Lost-Alien/frostgate-holiday-shop",
      prNumber: 1,
      prAuthor: "charlie",
      headSha: "33333333cccccccc",
      freezeActive: true,
      freezeWindowLabel: "Dec 18 – Jan 2",
      blastRadiusScore: 85,
      threshold: 40,
      hasDestructiveDdl: true,
      hasIamWildcard: false,
      oooOwnerRatioPct: 100,
      protectedEngineerNames: ["Ananya Verma"],
      activeLease: null,
      nowEpoch: BASE_NOW,
      topFindings: [],
    });
    expect(res.decision).toBe("DENY");
    expect(res.cedar.determiningPolicies).toContain("forbid-high-risk-without-valid-lease");
  });

  it("allows high-risk PR with an active Break-Glass Lease matching exact (repo, PR, head_sha)", () => {
    const lease = makeLease();
    const res = evaluateHolidayFreezePolicy({
      repo: lease.repo,
      prNumber: lease.prNumber,
      prAuthor: "dev-oncall",
      headSha: lease.headSha,
      freezeActive: true,
      freezeWindowLabel: "Dec 18 – Jan 2",
      blastRadiusScore: 70,
      threshold: 40,
      hasDestructiveDdl: false,
      hasIamWildcard: false,
      oooOwnerRatioPct: 100,
      protectedEngineerNames: ["Ananya Verma"],
      activeLease: lease,
      nowEpoch: BASE_NOW,
      topFindings: [],
    });
    expect(res.decision).toBe("ALLOW");
    expect(res.breakGlassStatus).toBe("VALID_ACTIVE");
    expect(res.cedar.determiningPolicies).toContain("allow-valid-break-glass");
  });

  it("denies and flags SHA_MISMATCH if a new commit is pushed after a Break-Glass Lease was issued", () => {
    const lease = makeLease({ headSha: "deadbeef12345678" });
    const res = evaluateHolidayFreezePolicy({
      repo: lease.repo,
      prNumber: lease.prNumber,
      prAuthor: "dev-oncall",
      headSha: "cafebabe99999999",
      freezeActive: true,
      freezeWindowLabel: "Dec 18 – Jan 2",
      blastRadiusScore: 45,
      threshold: 40,
      hasDestructiveDdl: false,
      hasIamWildcard: false,
      oooOwnerRatioPct: 50,
      protectedEngineerNames: ["Ananya Verma"],
      activeLease: lease,
      nowEpoch: BASE_NOW,
      topFindings: [],
    });
    expect(res.decision).toBe("DENY");
    expect(res.breakGlassStatus).toBe("SHA_MISMATCH");
    expect(res.cedar.determiningPolicies).toContain("forbid-stale-break-glass-sha");
  });

  it("denies expired Break-Glass Leases automatically", () => {
    const expiredLease = makeLease({ expiresAtEpoch: BASE_NOW - 5, ttlEpoch: BASE_NOW - 5 });
    const res = evaluateHolidayFreezePolicy({
      repo: expiredLease.repo,
      prNumber: expiredLease.prNumber,
      prAuthor: "dev-oncall",
      headSha: expiredLease.headSha,
      freezeActive: true,
      freezeWindowLabel: "Dec 18 – Jan 2",
      blastRadiusScore: 60,
      threshold: 40,
      hasDestructiveDdl: false,
      hasIamWildcard: false,
      oooOwnerRatioPct: 100,
      protectedEngineerNames: ["Ananya Verma"],
      activeLease: expiredLease,
      nowEpoch: BASE_NOW,
      topFindings: [],
    });
    expect(res.decision).toBe("DENY");
    expect(res.breakGlassStatus).toBe("EXPIRED");
  });
});
