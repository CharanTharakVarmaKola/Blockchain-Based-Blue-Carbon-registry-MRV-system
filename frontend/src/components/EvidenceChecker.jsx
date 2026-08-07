import { useState } from "react";

import { verifyCreditHash } from "../api.js";

export default function EvidenceChecker({ evidenceHash }) {
  const [verificationResult, setVerificationResult] = useState(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState("");

  const handleRecheck = async () => {
    if (!evidenceHash || isChecking) return;
    setIsChecking(true);
    setError("");
    setVerificationResult(null);

    try {
      const result = await verifyCreditHash(evidenceHash);
      setVerificationResult(result);
    } catch (requestError) {
      setError(requestError.message || "Failed to verify evidence hash.");
    } finally {
      setIsChecking(false);
    }
  };

  if (!evidenceHash) {
    return null;
  }

  return (
    <div className="evidence-checker">
      <div className="evidence-hash-display">
        <strong>Evidence Hash:</strong>
        <code className="hash-value">{evidenceHash}</code>
      </div>

      <button
        className="primary-button"
        onClick={handleRecheck}
        disabled={isChecking}
      >
        {isChecking ? "Checking..." : "Re-check Evidence"}
      </button>

      {error && <p className="panel-message error">{error}</p>}

      {verificationResult && (
        <div className={`verification-result ${verificationResult.isAnchored ? "verified" : "tampered"}`}>
          {verificationResult.isAnchored ? (
            <>
              <span className="status-icon">VERIFIED</span>
              <p>Evidence hash is anchored on-chain. Data integrity confirmed.</p>
            </>
          ) : (
            <>
              <span className="status-icon">TAMPER DETECTED</span>
              <p>Evidence hash not found on-chain. Data may have been modified.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
