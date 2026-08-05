import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

import { initializeDatabase, Plot, Report } from "../backend/src/models/index.js";
import { storeEvidence } from "../backend/src/services/evidenceStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

async function seed() {
  console.log("🌱 Initializing database and seeding demo data...");
  await initializeDatabase();

  const geojsonPath = path.join(projectRoot, "data-pipeline", "sample_data", "plot_boundary.geojson");
  const geojson = JSON.parse(readFileSync(geojsonPath, "utf8"));
  const feature = geojson.features[0];
  const plotId = feature.properties.plot_id;

  // 1. Create or find plot
  let plot = await Plot.findByPk(plotId);
  if (!plot) {
    plot = await Plot.create({
      id: plotId,
      name: feature.properties.name,
      boundary: geojson,
      developerName: "Sundarbans Eco Restoration Trust",
    });
    console.log(`✅ Plot created: ${plot.name} (${plot.id})`);
  } else {
    console.log(`ℹ️  Plot already exists: ${plot.id}`);
  }

  // 2. Create baseline reports if none exist
  const existingReports = await Report.findAll({ where: { plotId } });
  if (existingReports.length === 0) {
    const evidenceRef = "sample_data/ndvi_timeseries.csv";
    const storedEvidence = await Promise.all([storeEvidence(evidenceRef)]);
    const evidenceHash = createHash("sha256")
      .update(storedEvidence.map((e) => e.hash).join(":"))
      .digest("hex");

    // Report A — verified (happy path demo)
    await Report.create({
      plotId,
      period: "2025-Q4",
      estimatedTCO2e: 44.18,
      evidenceReferences: storedEvidence,
      evidenceHash,
      status: "verified",
      verifierName: "Global Climate Audit Services",
      verificationNotes: "Sentinel-2 NDVI remote sensing proxy confirmed with canopy ground truth.",
    });
    console.log("✅ Seeded verified report: 2025-Q4");

    // Report B — flagged (FR-4.3: rejection path must be demoable)
    await Report.create({
      plotId,
      period: "2025-Q3",
      estimatedTCO2e: 9999.0,
      evidenceReferences: storedEvidence,
      evidenceHash,
      status: "flagged",
      verifierName: "Global Climate Audit Services",
      verificationNotes:
        "Estimated tCO2e is implausibly high relative to plot area and NDVI readings. Flagged for re-measurement.",
    });
    console.log("✅ Seeded flagged report: 2025-Q3 (rejection demo — FR-4.3)");

    // Report C — submitted (awaiting verification in live demo)
    await Report.create({
      plotId,
      period: "2026-Q1",
      estimatedTCO2e: 48.725,
      evidenceReferences: storedEvidence,
      evidenceHash,
      status: "submitted",
    });
    console.log("✅ Seeded submitted report: 2026-Q1");
  } else {
    console.log(`ℹ️  Reports already seeded (${existingReports.length} existing).`);
  }

  console.log("🚀 Demo seeding completed successfully!");
}

seed().catch((err) => {
  console.error("❌ Seeding failed:", err);
  process.exit(1);
});
