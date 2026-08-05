import { useState } from "react";

import { api } from "../api.js";

export default function VerifierPanel({ plotId, reports, onWorkflowChange }) {
  const [role, setRole] = useState("Developer");
  const [period, setPeriod] = useState("2026-Q3");
  const [tonnes, setTonnes] = useState("52.5");
  const [evidenceReference, setEvidenceReference] = useState("sample_data/ndvi_timeseries.csv");
  const [reportId, setReportId] = useState("");
  const [decision, setDecision] = useState("approve");
  const [notes, setNotes] = useState("Demo review complete.");
  const [message, setMessage] = useState("");
  const pendingReports = reports.filter((report) => report.status === "submitted");

  const submitReport = async (event) => {
    event.preventDefault();
    try {
      await api.post("/reports", {
        plot_id: plotId,
        period,
        estimated_tCO2e: Number(tonnes),
        evidenceFileReferences: [evidenceReference],
      });
      setMessage("Report submitted for verification.");
      await onWorkflowChange();
    } catch (requestError) {
      setMessage(requestError.message);
    }
  };

  const verifyReport = async (event) => {
    event.preventDefault();
    if (!reportId) {
      setMessage("Select a submitted report first.");
      return;
    }
    try {
      await api.post(`/reports/${reportId}/verify`, {
        decision,
        verifierName: "Demo Verifier",
        notes,
      });
      setMessage(`Report ${decision === "approve" ? "verified and minted" : "flagged"}.`);
      setReportId("");
      await onWorkflowChange();
    } catch (requestError) {
      setMessage(requestError.message);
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
          <label>Period<input value={period} onChange={(event) => setPeriod(event.target.value)} required /></label>
          <label>Estimated tCO2e<input type="number" min="0.001" step="0.001" value={tonnes} onChange={(event) => setTonnes(event.target.value)} required /></label>
          <label>Evidence reference<input value={evidenceReference} onChange={(event) => setEvidenceReference(event.target.value)} required /></label>
          <button className="primary-button" type="submit">Submit report</button>
        </form>
      )}
      {role === "Verifier" && (
        <form onSubmit={verifyReport}>
          <label>Submitted report
            <select value={reportId} onChange={(event) => setReportId(event.target.value)}>
              <option value="">Select a report</option>
              {pendingReports.map((report) => <option key={report.id} value={report.id}>{report.period} · {report.estimatedTCO2e} tCO2e</option>)}
            </select>
          </label>
          <label>Decision<select value={decision} onChange={(event) => setDecision(event.target.value)}><option value="approve">Approve</option><option value="flag">Flag</option></select></label>
          <label>Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <button className="primary-button" type="submit">Record decision</button>
        </form>
      )}
      {role === "Public" && <p className="helper-text">Public users can inspect the map, reports, evidence hashes, and credit chain.</p>}
      {message && <p className="panel-message">{message}</p>}
    </aside>
  );
}
