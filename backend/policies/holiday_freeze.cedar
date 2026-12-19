// FrostGate Holiday Code-Freeze Policy (AWS Cedar)
// Author: Dev Kumar Sharma <devkumar31478@gmail.com>
//
// Default-deny policy evaluated deterministically via @cedar-policy/cedar-wasm.
// Rules enforce December Holiday Change Freeze safety and single-use,
// SHA-scoped Break-Glass emergency leases backed by DynamoDB conditional writes + TTL.

@id("allow-outside-freeze")
permit (
    principal,
    action == Action::"MergePullRequest",
    resource
)
when {
    !context.freeze_active
};

@id("allow-low-risk-during-freeze")
permit (
    principal,
    action == Action::"MergePullRequest",
    resource
)
when {
    context.freeze_active &&
    context.blast_radius < context.threshold &&
    !context.has_destructive_ddl &&
    !context.has_iam_wildcard
};

@id("allow-valid-break-glass")
permit (
    principal,
    action == Action::"MergePullRequest",
    resource
)
when {
    context.freeze_active &&
    context.break_glass_valid &&
    !context.break_glass_sha_mismatch &&
    context.lease_repo == context.pr_repo &&
    context.lease_pr == context.pr_number &&
    context.lease_sha == context.pr_sha &&
    context.now_epoch < context.lease_expires_at_epoch
};

@id("forbid-stale-break-glass-sha")
forbid (
    principal,
    action == Action::"MergePullRequest",
    resource
)
when {
    context.freeze_active &&
    context.break_glass_sha_mismatch
};

@id("forbid-high-risk-without-valid-lease")
forbid (
    principal,
    action == Action::"MergePullRequest",
    resource
)
when {
    context.freeze_active &&
    (
        context.blast_radius >= context.threshold ||
        context.has_destructive_ddl ||
        context.has_iam_wildcard
    ) &&
    !(
        context.break_glass_valid &&
        !context.break_glass_sha_mismatch &&
        context.lease_repo == context.pr_repo &&
        context.lease_pr == context.pr_number &&
        context.lease_sha == context.pr_sha &&
        context.now_epoch < context.lease_expires_at_epoch
    )
};
