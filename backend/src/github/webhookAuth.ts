import crypto from "node:crypto";

/**
 * Verifies GitHub webhook HMAC-SHA256 signature (`X-Hub-Signature-256`) using
 * constant-time comparison to prevent timing side-channel attacks.
 */
export function verifyGithubSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string | undefined
): { valid: boolean; reason?: string } {
  if (!secret || secret.trim().length === 0) {
    return { valid: false, reason: "webhook_secret_not_configured" };
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return { valid: false, reason: "missing_or_malformed_signature_header" };
  }

  const expectedDigest = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(`sha256=${expectedDigest}`, "utf8");
  const providedBuf = Buffer.from(signatureHeader, "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: "signature_length_mismatch" };
  }

  const matches = crypto.timingSafeEqual(expectedBuf, providedBuf);
  return matches ? { valid: true } : { valid: false, reason: "signature_mismatch" };
}
