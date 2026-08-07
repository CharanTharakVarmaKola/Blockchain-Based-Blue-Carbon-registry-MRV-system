import { useEffect, useState } from "react";

import { getLedger } from "../api.js";

const POLYGONSCAN_AMOY_BASE = "https://amoy.polygonscan.com/tx/";

export default function CreditLedgerTable() {
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function fetchLedger() {
      try {
        const data = await getLedger();
        if (!cancelled) {
          setLedger(data);
          setLoading(false);
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError.message);
          setLoading(false);
        }
      }
    }
    fetchLedger();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <section className="panel ledger-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Cryptographic Ledger</p>
            <h2>Append-Only Credit Chain</h2>
          </div>
        </div>
        <div className="loading-state">
          <p>Loading on-chain credit records...</p>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="panel ledger-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Cryptographic Ledger</p>
            <h2>Append-Only Credit Chain</h2>
          </div>
        </div>
        <p className="error-banner">{error}</p>
      </section>
    );
  }

  return (
    <section className="panel ledger-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Cryptographic Ledger</p>
          <h2>Append-Only Credit Chain</h2>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Token ID</th>
              <th>Plot ID</th>
              <th>tCO2e Minted</th>
              <th>Evidence Hash</th>
              <th>Timestamp</th>
              <th>Transaction</th>
            </tr>
          </thead>
          <tbody>
            {ledger.length === 0 ? (
              <tr>
                <td colSpan="6" className="empty-state">
                  No verified credit tokens have been minted on the ledger yet.
                </td>
              </tr>
            ) : (
              ledger.map((entry) => (
                <tr key={entry.tokenId}>
                  <td><strong>#{entry.tokenId}</strong></td>
                  <td><strong>{entry.plotId}</strong></td>
                  <td className="tco2e-cell">{entry.amount.toFixed(3)} tCO2e</td>
                  <td className="hash-cell">{entry.evidenceHash}</td>
                  <td>{new Date(entry.timestamp * 1000).toLocaleDateString()}</td>
                  <td>
                    {entry.txHash ? (
                      <a
                        href={`${POLYGONSCAN_AMOY_BASE}${entry.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="tx-link"
                      >
                        View Tx
                      </a>
                    ) : (
                      <span className="no-tx">N/A</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
