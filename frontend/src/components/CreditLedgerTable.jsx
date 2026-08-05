import { useEffect, useState } from "react";

import { api } from "../api.js";

export default function CreditLedgerTable() {
  const [ledger, setLedger] = useState([]);
  const [integrity, setIntegrity] = useState(null);
  const [error, setError] = useState("");

  const loadLedger = async () => {
    try {
      setLedger(await api.get("/ledger"));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  useEffect(() => {
    loadLedger();
  }, []);

  const verifyIntegrity = async () => {
    try {
      setIntegrity((await api.get("/ledger/verify")).valid);
      await loadLedger();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <section className="panel ledger-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Cryptographic Ledger</p>
          <h2>Append-Only Credit Chain</h2>
        </div>
        <button className="primary-button" onClick={verifyIntegrity}>
          🔍 Verify Chain Integrity
        </button>
      </div>

      {integrity !== null && (
        <p className={integrity ? "integrity-message valid" : "integrity-message invalid"}>
          {integrity ? "✓ Cryptographic SHA-256 hash chain integrity verified! All blocks intact." : "⚠ Hash chain integrity failure detected!"}
        </p>
      )}

      {error && <p className="error-banner">⚠️ {error}</p>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Plot ID</th>
              <th>Period</th>
              <th>tCO2e Minted</th>
              <th>Verifier Attestation</th>
              <th>Timestamp</th>
              <th>Block SHA-256 Hash</th>
            </tr>
          </thead>
          <tbody>
            {ledger.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: "center", padding: "24px", color: "var(--text-muted)" }}>
                  No verified credit tokens have been minted on the ledger yet.
                </td>
              </tr>
            ) : (
              ledger.map((entry) => (
                <tr key={entry.thisHash}>
                  <td><strong>{entry.plotId}</strong></td>
                  <td>{entry.period}</td>
                  <td style={{ color: "var(--accent-primary)", fontWeight: "700" }}>{entry.tCO2e} tCO2e</td>
                  <td>{entry.verifier}</td>
                  <td>{new Date(entry.timestamp).toLocaleString()}</td>
                  <td className="hash-cell">{entry.thisHash}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
