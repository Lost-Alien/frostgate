import type { ChangedFile } from "../types.js";

export interface PullRequestContext {
  repo: string;
  prNumber: number;
  prTitle: string;
  prUrl: string;
  prAuthor: string;
  headSha: string;
  baseRef: string;
  headRef: string;
  files: ChangedFile[];
}

export function parseGitHubPrUrl(url: string): { repo: string; prNumber: number } | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") {
      return null;
    }
    const match = /^\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)/.exec(parsed.pathname);
    if (!match?.[1] || !match[2]) return null;
    return { repo: match[1], prNumber: Number(match[2]) };
  } catch {
    return null;
  }
}

function buildHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "FrostGate-AWS-Winter-Hacks/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token && token.trim().length > 0) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

const ANALYZABLE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|sql|json|yaml|yml|tf)$/i;

export async function fetchPullRequestContext(
  repo: string,
  prNumber: number,
  token?: string
): Promise<PullRequestContext> {
  const headers = buildHeaders(token);
  const prRes = await fetch(`https://api.github.com/repos/${repo}/pulls/${prNumber}`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!prRes.ok) {
    throw new Error(`GitHub PR lookup failed (${prRes.status}): ${await prRes.text()}`);
  }
  const pr = (await prRes.json()) as {
    title: string;
    html_url: string;
    user?: { login?: string };
    head: { sha: string; ref: string };
    base: { ref: string };
  };

  const filesRes = await fetch(`https://api.github.com/repos/${repo}/pulls/${prNumber}/files?per_page=30`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!filesRes.ok) {
    throw new Error(`GitHub PR files lookup failed (${filesRes.status}): ${await filesRes.text()}`);
  }
  const rawFiles = (await filesRes.json()) as Array<{
    filename: string;
    status: ChangedFile["status"];
    additions: number;
    deletions: number;
    patch?: string;
    contents_url?: string;
  }>;

  const files: ChangedFile[] = await Promise.all(
    rawFiles.slice(0, 15).map(async (f) => {
      let content: string | undefined;
      if (f.status !== "removed" && ANALYZABLE_EXT.test(f.filename)) {
        try {
          const contentRes = await fetch(
            `https://api.github.com/repos/${repo}/contents/${f.filename.split("/").map(encodeURIComponent).join("/")}?ref=${pr.head.sha}`,
            { headers, signal: AbortSignal.timeout(6000) }
          );
          if (contentRes.ok) {
            const payload = (await contentRes.json()) as { content?: string; encoding?: string; size?: number };
            if (payload.encoding === "base64" && payload.content && (payload.size ?? 0) < 200_000) {
              content = Buffer.from(payload.content.replace(/\s/g, ""), "base64").toString("utf8");
            }
          }
        } catch {
          // Fall back cleanly to patch-derived lines if content fetch times out
        }
      }
      return {
        filename: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        content,
        patch: f.patch,
      };
    })
  );

  return {
    repo,
    prNumber,
    prTitle: pr.title,
    prUrl: pr.html_url,
    prAuthor: pr.user?.login ?? "unknown",
    headSha: pr.head.sha,
    baseRef: pr.base.ref,
    headRef: pr.head.ref,
    files,
  };
}

export async function postPrComment(
  repo: string,
  prNumber: number,
  body: string,
  token?: string
): Promise<{ commentUrl: string; commentId: number } | null> {
  if (!token || token.trim().length === 0) {
    return null;
  }
  const headers = {
    ...buildHeaders(token),
    "Content-Type": "application/json",
  };

  // Upsert comment marked with <!-- frostgate-comment --> to avoid spamming PR threads on re-runs
  const existingRes = await fetch(`https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=30`, {
    headers,
    signal: AbortSignal.timeout(6000),
  });
  let existingId: number | null = null;
  if (existingRes.ok) {
    const comments = (await existingRes.json()) as Array<{ id: number; body?: string }>;
    const found = comments.find((c) => c.body?.includes("<!-- frostgate-comment -->"));
    if (found) existingId = found.id;
  }

  const endpoint = existingId
    ? `https://api.github.com/repos/${repo}/issues/comments/${existingId}`
    : `https://api.github.com/repos/${repo}/issues/${prNumber}/comments`;
  const method = existingId ? "PATCH" : "POST";

  const res = await fetch(endpoint, {
    method,
    headers,
    body: JSON.stringify({ body }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`GitHub comment post failed (${res.status}): ${await res.text()}`);
  }
  const saved = (await res.json()) as { id: number; html_url: string };
  return { commentUrl: saved.html_url, commentId: saved.id };
}
