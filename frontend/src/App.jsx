import { useEffect, useState } from "react";

import { api } from "./api.js";
import CreditLedgerTable from "./components/CreditLedgerTable.jsx";
import MapView from "./components/MapView.jsx";
import PlotDetail from "./components/PlotDetail.jsx";
import VerifierPanel from "./components/VerifierPanel.jsx";

const demoPlotId = "RAMGANGA-DEMO-01";

function parseNdvi(csv) {
  return csv
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .slice(1)
    .map((line) => {
      const [plotId, observationDate, ndvi] = line.split(",");
      return { plotId, observationDate, ndvi: Number(ndvi) };
    });
}

export default function App() {
  const [view, setView] = useState("map");
  const [boundary, setBoundary] = useState(null);
  const [ndviReadings, setNdviReadings] = useState([]);
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");

  const loadReports = async () => {
    try {
      setReports(await api.get("/reports"));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  useEffect(() => {
    async function loadDemo() {
      try {
        const [geojson, ndviCsv] = await Promise.all([
          fetch("/demo/plot_boundary.geojson").then((response) => response.json()),
          fetch("/demo/ndvi_timeseries.csv").then((response) => response.text()),
        ]);
        setBoundary(geojson);
        setNdviReadings(parseNdvi(ndviCsv));
        try {
          await api.post("/plots", {
            id: demoPlotId,
            name: geojson.features[0].properties.name,
            boundary: geojson,
            developerName: "Sundarbans Eco Restoration Trust",
          });
        } catch (requestError) {
          if (requestError.status !== 409) throw requestError;
        }
        await loadReports();
      } catch (requestError) {
        setError(requestError.message);
      }
    }

    loadDemo();
  }, []);

  const plotReports = reports.filter((report) => report.plotId === demoPlotId);
  const latestReport = plotReports[0];
  const latestStatus = latestReport?.status || "unreported";

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <div className="brand-badge">
            <span className="brand-dot"></span>
            <span className="eyebrow">SIH 25038 • Blue Carbon MRV Platform</span>
          </div>
          <h1>Ramganga Restoration Monitoring</h1>
        </div>
        <nav aria-label="Dashboard views">
          {[
            { key: "map", label: "Spatial Map" },
            { key: "plot", label: "NDVI Plot Analytics" },
            { key: "ledger", label: "Credit Ledger" },
          ].map((item) => (
            <button
              className={view === item.key ? "nav-button active" : "nav-button"}
              key={item.key}
              onClick={() => setView(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {error && <p className="error-banner">⚠️ {error}</p>}

      {view === "map" && <MapView boundary={boundary} status={latestStatus} />}
      {view === "plot" && (
        <PlotDetail
          plotName={boundary?.features?.[0]?.properties?.name}
          ndviReadings={ndviReadings}
          reports={plotReports}
        />
      )}
      {view === "ledger" && <CreditLedgerTable />}

      <VerifierPanel
        plotId={demoPlotId}
        reports={plotReports}
        onWorkflowChange={loadReports}
      />
    </main>
  );
}
