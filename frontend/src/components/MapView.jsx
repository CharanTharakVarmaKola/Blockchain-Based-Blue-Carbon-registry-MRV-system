import { useEffect } from "react";
import { GeoJSON, MapContainer, TileLayer, useMap } from "react-leaflet";

const statusStyles = {
  unreported: { color: "#62716b", fillColor: "#a7b6ae" },
  submitted: { color: "#e4a11b", fillColor: "#f7ce68" },
  verified: { color: "#18864b", fillColor: "#54be7b" },
  flagged: { color: "#c73f35", fillColor: "#e97b71" },
};

const STATUS_LABELS = {
  unreported: "No reports yet",
  submitted: "Awaiting review",
  verified: "Approved & minted",
  flagged: "Flagged for review",
};

function FitBoundary({ boundary }) {
  const map = useMap();

  useEffect(() => {
    const coordinates = boundary?.features?.[0]?.geometry?.coordinates?.[0];
    if (coordinates) {
      map.fitBounds(coordinates.map(([lng, lat]) => [lat, lng]), { padding: [35, 35] });
    }
  }, [boundary, map]);

  return null;
}

export default function MapView({ boundary, status, plotName }) {
  const style = statusStyles[status] || statusStyles.unreported;

  return (
    <section className="map-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Spatial map</p>
          <h2>{plotName || "Select a plot"}</h2>
        </div>
        <span className={`status-badge ${status}`}>
          {STATUS_LABELS[status] || status}
        </span>
      </div>
      <MapContainer center={[21.792, 88.382]} zoom={15} className="leaflet-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {boundary && <GeoJSON data={boundary} style={{ ...style, fillOpacity: 0.45, weight: 3 }} />}
        <FitBoundary boundary={boundary} />
      </MapContainer>
      <p className="helper-text">
        Boundary color reflects the latest report status.
      </p>
    </section>
  );
}
