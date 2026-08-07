import { useState } from "react";

import { fetchNdviAndEstimateCarbon, verifyReport } from "../api.js";

const POLYGONSCAN_AMOY_BASE = "https://amoy.polygonscan.com/tx/";

export default function VerifierPanel({ plotId, reports, onWorkflowChange }) {
  const [role, setRole] = useState("Developer");
  const [reportId, setReportId] = useState("");
  const [decision, setDecision] = useState("approve");
  const [notes, setNotes] = useState("Demo review complete.");
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastTxHash, setLastTxHash] = useState(null);

  const pendingReports = reports.filter((report) => report.status === "submitted");

  const clearMessages = () => {
    setSuccessMessage("");
    setErrorMessage("");
    setLastTxHash(null);
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    clearMessages();
    setIsSubmitting(true);
    try {
      const result = await fetchNdviAndEstimateCarbon(plotId, {
        calculateCarbon: true,
      });
      const tco2e = result.carbonEstimate?.estimatedTCO2e;
      setSuccessMessage(
        `Pipeline ran successfully. Estimated tCO2e: ${Number(tco2e).toFixed(3)} ` +
          `(report ${result.carbonEstimate?.reportId}).`
      );
      await onWorkflowChange();
    } catch (requestError) {
      setErrorMessage(
        requestError.message || "Pipeline failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyReport = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (!reportId) {
      setErrorMessage("Select a submitted report first.");
      return;
    }
    clearMessages();
    setIsSubmitting(true);
    try {
      const result = await verifyReport(reportId, {
        decision,
        verifierName: "Demo Verifier",
        notes,
      });
      const action = decision === "approve" ? "verified and minted" : "flagged";
      setSuccessMessage(
        `Report ${action} successfully.` +
          (result.tokenId ? ` Token ID: #${result.tokenId}` : "")
      );
      if (result.report?.txHash) {
        setLastTxHash(result.report.txHash);
      }
      setReportId("");
      await onWorkflowChange();
    } catch (requestError) {
      setErrorMessage(
        requestError.message || "Verification failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <aside className="verifier-panel">
      <div className="section-heading">
        <div><p className="eyebrow">Live demo</p><h2>Verifier panel</h2></div>
        <select value={role} onChange={(event) => setRole(event.target.value)} aria-label="Demo role">
          <option>Developer</option><option>Verifier</option><option>Public</option>
        </select>
      </div>

      {role === "Developer" && (
        <form onSubmit={submitReport}>
          <p className="helper-text">
            Run the Sentinel-2 pipeline on the real EuroSAT tile for <strong>{plotId}</strong>.
            The backend will compute NDVI, estimate tCO2e, and create a report.
          </p>
          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Running pipeline..." : "Run pipeline & submit report"}
          </button>
        </form>
      )}

      {role === "Verifier" && (
        <form onSubmit={handleVerifyReport}>
          <label>
            Submitted report
            <select
              value={reportId}
              onChange={(event) => setReportId(event.target.value)}
              disabled={isSubmitting}
            >
              <option value="">Select a report</option>
              {pendingReports.map((report) => (
                <option key={report.id} value={report.id}>
                  {report.period} - {report.estimatedTCO2e} tCO2e
                </option>
              ))}
            </select>
          </label>
          <label>
            Decision
            <select
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
              disabled={isSubmitting}
            >
              <option value="approve">Approve</option>
              <option value="flag">Flag</option>
            </select>
          </label>
          <label>
            Notes
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={isSubmitting}
            />
          </label>
          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Processing..." : "Record decision"}
          </button>
        </form>
      )}

      {role === "Public" && (
        <p className="helper-text">
          Public users can inspect the map, reports, evidence hashes, and credit chain.
        </p>
      )}

      {successMessage && <p className="panel-message success">{successMessage}</p>}
      {errorMessage && <p className="panel-message error">{errorMessage}</p>}

      {lastTxHash && (
        <div className="tx-hash-display">
          <p>Transaction confirmed on Polygon Amoy:</p>
          <a
            href={`${POLYGONSCAN_AMOY_BASE}${lastTxHash}`}
            target="_blank"
            rel="noreferrer"
            className="tx-link"
          >
            View on PolygonScan
          </a>
        </div>
      )}
    </aside>
  );
}
