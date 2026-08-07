import { createHash } from "node:crypto";

/**
 * Compute a deterministic SHA-256 hash from a stored evidence references array.
 *
 * Both submission and verification must call this function with the same
 * `evidenceReferences` value so the hashes are identical.
 *
 * @param {Array<{ localPath: string, hash: string }>} evidenceReferences
 * @returns {string} hex-encoded SHA-256
 */
export function canonicalEvidenceHash(evidenceReferences) {
  const payload = JSON.stringify(evidenceReferences);
  return createHash("sha256").update(payload).digest("hex");
}
