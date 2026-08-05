import { useMemo, useState } from "react";

function StatusBadge({ status }) {
  return <span className={`status-badge ${status}`}>{status}</span>;
}

function NdviChart({ readings }) {
  const points = useMemo(() => {
    if (!readings.length) return "";
    return readings
      .map((reading, index) => {
        const x = 50 + (index * 500) / Math.max(readings.length - 1, 1);
        const y = 190 - ((reading.ndvi - 0.2) / 0.65) * 140;
        return `${x},${y}`;
      })
      .join(" ");
  }, [readings]);

  return (
    <svg viewBox="0 0 600 240" className="ndvi-chart" role="img" aria-label="Sentinel-2 NDVI trend over time">
      <line x1="50" y1="190" x2="560" y2="190" className="chart-axis" />
      <line x1="50" y1="30" x2="50" y2="190" className="chart-axis" />
      <text x="12" y="38" fill="#8ba59a">0.85</text>
      <text x="12" y="194" fill="#8ba59a">0.20</text>
      <polyline points={points} className="chart-line" />
      {readings.map((reading, index) => {
        const x = 50 + (index * 500) / Math.max(readings.length - 1, 1);
        const y = 190 - ((reading.ndvi - 0.2) / 0.65) * 140;
        return (
          <g key={reading.observationDate}>
            <circle cx={x} cy={y} r="5" className="chart-point">
              <title>{`${reading.observationDate}: NDVI ${reading.ndvi}`}</title>
            </circle>
            <text x={x} y="215" textAnchor="middle" fill="#8ba59a">{reading.observationDate}</text>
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
        <p className="eyebrow">Sentinel-2 L2A Proxy</p>
        <h2>{plotName || "Loading restoration plot..."}</h2>
        <NdviChart readings={ndviReadings} />
        <p className="helper-text">
          AGB Biomass Equation: <code>AGB = 378.81 × NDVI<sup>1.0191</sup></code> (Bao & Hoa mangrove model, R² = 0.719).
        </p>
      </article>

      <article className="panel reports-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">MRV Audit Log</p>
            <h2>Measurement Reports</h2>
          </div>
          <span className="status-badge submitted">{reports.length} Reports</span>
        </div>
        {reports.length === 0 ? (
          <p className="helper-text">No reports submitted yet. Use the Developer role below to submit one.</p>
        ) : (
          <div className="report-list">
            {reports.map((report) => (
              <div className="report-row" key={report.id}>
                <div>
                  <strong>{report.period}</strong>
                  <span>{Number(report.estimatedTCO2e).toFixed(3)} tCO2e</span>
                </div>
                <StatusBadge status={report.status} />
                <a
                  href="#evidence-hash"
                  onClick={(e) => {
                    e.preventDefault();
                    setEvidenceHash(report.evidenceHash);
                  }}
                >
                  View SHA-256 Hash
                </a>
              </div>
            ))}
          </div>
        )}
        {evidenceHash && (
          <div id="evidence-hash" className="hash-value">
            <strong>Off-Chain Evidence SHA-256 Hash:</strong><br />
            <code>{evidenceHash}</code>
          </div>
        )}
      </article>
    </section>
  );
}
