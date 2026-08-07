import { useMemo, useState } from "react";
import EvidenceChecker from "./EvidenceChecker.jsx";

const STATUS_LABELS = {
  submitted: "Awaiting review",
  verified: "Approved & minted",
  flagged: "Flagged for review",
};

function NdviChart({ readings }) {
  const points = useMemo(() => {
    if (!readings.length) return "";
    return readings
      .map((r, i) => {
        const x = 50 + (i * 500) / Math.max(readings.length - 1, 1);
        const y = 190 - ((r.ndvi - 0.2) / 0.65) * 140;
        return `${x},${y}`;
      })
      .join(" ");
  }, [readings]);

  if (!readings.length) {
    return (
      <div className="empty-chart">
        <p>No NDVI readings yet. Run the pipeline from the verifier panel to generate data.</p>
      </div>
    );
  }

  return (
    <svg viewBox="0 0 600 240" className="ndvi-chart" role="img" aria-label="NDVI trend over time">
      <line x1="50" y1="190" x2="560" y2="190" className="chart-axis" />
      <line x1="50" y1="30" x2="50" y2="190" className="chart-axis" />
      <text x="12" y="38" fill="#8ba59a">0.85</text>
      <text x="12" y="194" fill="#8ba59a">0.20</text>
      <polyline points={points} className="chart-line" />
      {readings.map((r, i) => {
        const x = 50 + (i * 500) / Math.max(readings.length - 1, 1);
        const y = 190 - ((r.ndvi - 0.2) / 0.65) * 140;
        return (
          <g key={r.observationDate}>
            <circle cx={x} cy={y} r="5" className="chart-point">
              <title>{`${r.observationDate}: NDVI ${r.ndvi}`}</title>
            </circle>
            <text x={x} y="215" textAnchor="middle" fill="#8ba59a">{r.observationDate}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function PlotDetail({ plotName, ndviReadings, reports }) {
  const [evidenceHash, setEvidenceHash] = useState("");

  return (
    <section className="detail-grid">
      <article className="panel ndvi-panel">
        <p className="eyebrow">Sentinel-2 vegetation index</p>
        <h2>{plotName || "Select a plot"}</h2>
        <NdviChart readings={ndviReadings} />
        <p className="helper-text">
          Biomass equation: <code>AGB = 378.81 &times; NDVI<sup>1.0191</sup></code> (Nguyen et al. 2018)
        </p>
      </article>

      <article className="panel reports-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Measurement reports</p>
            <h2>Report history</h2>
          </div>
          <span className="status-badge submitted">{reports.length} total</span>
        </div>
        {reports.length === 0 ? (
          <p className="helper-text">
            No reports for this plot yet. Use the Developer role in the verifier panel to run the pipeline.
          </p>
        ) : (
          <div className="report-list">
            {reports.map((report) => (
              <div className="report-row" key={report.id}>
                <div>
                  <strong>{report.period}</strong>
                  <span>{Number(report.estimatedTCO2e).toFixed(3)} tCO2e</span>
                </div>
                <span className={`status-badge ${report.status}`}>
                  {STATUS_LABELS[report.status] || report.status}
                </span>
                <button
                  className="link-button"
                  onClick={() => setEvidenceHash(
                    evidenceHash === report.evidenceHash ? "" : report.evidenceHash
                  )}
                >
                  {evidenceHash === report.evidenceHash ? "Hide hash" : "Check evidence"}
                </button>
              </div>
            ))}
          </div>
        )}
        {evidenceHash && <EvidenceChecker evidenceHash={evidenceHash} />}
      </article>
    </section>
  );
}
