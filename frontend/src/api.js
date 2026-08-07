const apiBaseUrl = import.meta.env.VITE_API_URL || "";

async function request(path, options = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, options);
  if (!response.ok) {
    const error = new Error((await response.json().catch(() => ({}))).error || "API request failed.");
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export function getPlots() {
  return request("/plots");
}

export function createPlot(data) {
  return request("/plots", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function getPlotNdvi(plotId) {
  return request(`/plots/${plotId}/ndvi`);
}

export function getReports() {
  return request("/reports");
}

export function createReport(data) {
  return request("/reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function verifyReport(id, data) {
  return request(`/reports/${id}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function getLedger() {
  return request("/ledger");
}

export function fetchNdviAndEstimateCarbon(plotId, { calculateCarbon = false } = {}) {
  return request(`/plots/${plotId}/ndvi/fetch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ calculateCarbon }),
  });
}

export function verifyCreditHash(evidenceHash) {
  return request(`/ledger/verify?evidenceHash=${encodeURIComponent(evidenceHash)}`);
}
