import { useEffect, useState } from "react";

import { getPlots, getPlotNdvi, getReports } from "./api.js";
import CreditLedgerTable from "./components/CreditLedgerTable.jsx";
import MapView from "./components/MapView.jsx";
import PlotDetail from "./components/PlotDetail.jsx";
import VerifierPanel from "./components/VerifierPanel.jsx";

const STATUS_LABELS = {
  unreported: "No reports yet",
  submitted: "Awaiting review",
  verified: "Approved & minted",
  flagged: "Flagged for review",
};

export default function App() {
  const [plots, setPlots] = useState([]);
  const [selectedPlotId, setSelectedPlotId] = useState(null);
  const [boundary, setBoundary] = useState(null);
  const [ndviReadings, setNdviReadings] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReports = async () => {
    try {
      setReports(await getReports());
    } catch (err) {
      setError(err.message);
    }
  };

  const loadNdviData = async (plotId) => {
    try {
      const data = await getPlotNdvi(plotId);
      setNdviReadings(
        data.map((item) => ({
          plotId: item.plotId,
          observationDate: item.timestamp?.split("T")[0],
          ndvi: item.ndviValue,
        }))
      );
    } catch (err) {
      if (err.status !== 404) setError(err.message);
      setNdviReadings([]);
    }
  };

  // Load all plots on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const allPlots = await getPlots();
        if (cancelled) return;
        setPlots(allPlots);
        if (allPlots.length > 0) {
          setSelectedPlotId(allPlots[0].id);
        }
        await loadReports();
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // When selected plot changes, load its boundary and NDVI
  useEffect(() => {
    if (!selectedPlotId) return;
    let cancelled = false;
    (async () => {
      const plot = plots.find((p) => p.id === selectedPlotId);
      if (!plot) return;
      setBoundary(plot.boundary);
      await loadNdviData(selectedPlotId);
    })();
    return () => { cancelled = true; };
  }, [selectedPlotId, plots]);

  const selectedPlot = plots.find((p) => p.id === selectedPlotId);
  const plotReports = reports.filter((r) => r.plotId === selectedPlotId);
  const latestReport = plotReports[0];
  const latestStatus = latestReport?.status || "unreported";

  if (loading) {
    return (
      <main className="app-shell">
        <header className="app-header">
          <div>
            <div className="brand-badge">
              <span className="brand-dot"></span>
              <span className="eyebrow">SIH 25038 Blue Carbon MRV Platform</span>
            </div>
            <h1>Blue Carbon MRV</h1>
          </div>
        </header>
        <div className="loading-state">
          <p>Loading restoration plots...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <div className="brand-badge">
            <span className="brand-dot"></span>
            <span className="eyebrow">SIH 25038 Blue Carbon MRV Platform</span>
          </div>
          <h1>Blue Carbon MRV</h1>
        </div>
        <div className="plot-selector">
          <label htmlFor="plot-select" className="selector-label">Select plot</label>
          <select
            id="plot-select"
            value={selectedPlotId || ""}
            onChange={(e) => setSelectedPlotId(e.target.value)}
          >
            {plots.length === 0 && <option>No plots registered</option>}
            {plots.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || p.id}
              </option>
            ))}
          </select>
          <span className={`status-badge ${latestStatus}`}>
            {STATUS_LABELS[latestStatus] || latestStatus}
          </span>
        </div>
      </header>

      {error && <p className="error-banner">{error}</p>}

      <div className="main-grid">
        <div className="left-column">
          <MapView
            boundary={boundary}
            status={latestStatus}
            plotName={selectedPlot?.name || selectedPlotId}
          />
          <PlotDetail
            plotName={selectedPlot?.name || selectedPlotId}
            ndviReadings={ndviReadings}
            reports={plotReports}
          />
        </div>
        <div className="right-column">
          <CreditLedgerTable />
          <VerifierPanel
            plotId={selectedPlotId}
            reports={plotReports}
            onWorkflowChange={loadReports}
          />
        </div>
      </div>
    </main>
  );
}
