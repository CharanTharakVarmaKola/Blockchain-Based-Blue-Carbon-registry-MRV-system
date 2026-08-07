import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDirectory = path.resolve(__dirname, "../..");
const projectDirectory = path.resolve(backendDirectory, "..");
const pythonScriptPath = path.join(projectDirectory, "data-pipeline", "biomass_estimator.py");

/**
 * Real data registry: maps plot IDs to their verified EuroSAT_MS Sentinel-2 tiles.
 *
 * Source: EuroSAT_MS (Zenodo 7711810, DOI: 10.5281/zenodo.7711810)
 * Each tile is a 64×64 pixel, 13-band Sentinel-2 L2A subset (uint16 reflectance).
 * Bands: B01-B12 (coastal aerosol through SWIR-2), all present in the GeoTIFF.
 *
 * These are real satellite-derived data, not synthetic placeholders.
 */
const REAL_DATA_REGISTRY = {
  "EUROSAT-FOREST-01": {
    sentinel2Path: path.join(projectDirectory, "data-pipeline", "real_data", "EUROSAT-FOREST-01.tif"),
    boundaryPath: path.join(projectDirectory, "data-pipeline", "real_data", "EUROSAT-FOREST-01_boundary.geojson"),
    source: "EuroSAT_MS (Zenodo 7711810, DOI: 10.5281/zenodo.7711810) — Forest class tile",
  },
  "EUROSAT-HERBACEOUS-01": {
    sentinel2Path: path.join(projectDirectory, "data-pipeline", "real_data", "EUROSAT-HERBACEOUS-01.tif"),
    boundaryPath: path.join(projectDirectory, "data-pipeline", "real_data", "EUROSAT-HERBACEOUS-01_boundary.geojson"),
    source: "EuroSAT_MS (Zenodo 7711810, DOI: 10.5281/zenodo.7711810) — HerbaceousVegetation class tile",
  },
};

/**
 * Execute Python biomass estimator with Sentinel-2 data ingestion
 * @param {Object} params - Parameters for Python script
 * @param {string} params.sentinel2Path - Path to Sentinel-2 data (SAFE/GeoTIFF/NPY/JP2)
 * @param {Object} params.plotBoundary - Plot boundary GeoJSON object
 * @param {string} params.plotId - Plot identifier
 * @param {string} params.startDate - Start date for temporal filtering (YYYY-MM-DD)
 * @param {string} params.endDate - End date for temporal filtering (YYYY-MM-DD)
 * @param {boolean} params.extractNdvi - Extract NDVI statistics only
 * @returns {Promise<Object>} - Processed NDVI, NDRE, and carbon estimation results
 */
export async function processSentinel2Data({
  sentinel2Path,
  plotBoundary,
  plotId = "RAMGANGA-DEMO-01",
  startDate,
  endDate,
  extractNdvi = false,
}) {
  return new Promise((resolve, reject) => {
    // Resolve real data source: use registry if no explicit path given
    const registryEntry = REAL_DATA_REGISTRY[plotId];
    if (!sentinel2Path && registryEntry) {
      sentinel2Path = registryEntry.sentinel2Path;
      console.log(`[satelliteService] Using real dataset tile for ${plotId}: ${registryEntry.source}`);
    }
    if (!sentinel2Path) {
      reject(new Error(`No sentinel2Path provided and no real data registered for plot ${plotId}`));
      return;
    }

    const args = ["--sentinel2", sentinel2Path];

    // Resolve boundary: use registry boundary file if no explicit boundary given
    let boundaryFile = null;
    if (plotBoundary) {
      // Write caller-supplied boundary to temp file
      boundaryFile = mkdtempSync(path.join(tmpdir(), "boundary-"));
      const boundaryPath = path.join(boundaryFile, "plot_boundary.geojson");
      writeFileSync(boundaryPath, JSON.stringify(plotBoundary), "utf-8");
      args.push("--boundary", boundaryPath);
    } else if (registryEntry) {
      // Use the verified boundary from the real dataset
      args.push("--boundary", registryEntry.boundaryPath);
    }

    args.push("--plot-id", plotId);

    if (startDate) {
      args.push("--start-date", startDate);
    }

    if (endDate) {
      args.push("--end-date", endDate);
    }

    if (extractNdvi) {
      args.push("--extract-ndvi");
    }

    const pythonProcess = spawn("python", [pythonScriptPath, ...args], {
      cwd: projectDirectory,
      env: { ...process.env, PYTHONPATH: projectDirectory },
    });

    let stdout = "";
    let stderr = "";

    pythonProcess.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    pythonProcess.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    pythonProcess.on("close", (code) => {
      // Clean up temporary boundary file (only for caller-supplied boundaries)
      if (boundaryFile) {
        try { rmSync(boundaryFile, { recursive: true, force: true }); } catch (_) {}
      }
      if (code !== 0) {
        reject(new Error(`Python script failed with code ${code}: ${stderr}`));
        return;
      }

      try {
        const result = parsePythonOutput(stdout, extractNdvi);
        resolve(result);
      } catch (error) {
        reject(new Error(`Failed to parse Python output: ${error.message}`));
      }
    });

    pythonProcess.on("error", (error) => {
      // Clean up temporary boundary file (only for caller-supplied boundaries)
      if (boundaryFile) {
        try { rmSync(boundaryFile, { recursive: true, force: true }); } catch (_) {}
      }
      reject(new Error(`Failed to spawn Python process: ${error.message}`));
    });
  });
}

/**
 * Parse Python script output to extract NDVI, NDRE statistics and carbon estimates
 * @param {string} output - Raw stdout from Python script
 * @param {boolean} extractNdviOnly - Whether only NDVI statistics were requested
 * @returns {Object} - Parsed results
 */
function parsePythonOutput(output, extractNdviOnly) {
  const lines = output.split("\n");
  const result = {
    ndviMean: null,
    ndviStd: null,
    ndviMin: null,
    ndviMax: null,
    ndreMean: null,
    ndreStd: null,
    ndreMin: null,
    ndreMax: null,
    validPixelCount: null,
    totalPixelCount: null,
    estimatedTCO2e: null,
    plotId: null,
    period: null,
    formulaUsed: null,
  };

  let inNdviSection = false;
  let inNdreSection = false;

  for (const line of lines) {
    // Track which section we're parsing
    if (line.includes("NDVI Statistics:")) {
      inNdviSection = true;
      inNdreSection = false;
      continue;
    }
    if (line.includes("NDRE Statistics:")) {
      inNdreSection = true;
      inNdviSection = false;
      continue;
    }

    // Parse NDVI mean from carbon mode output: "Using mean NDVI: 0.7785"
    const usingNdviMatch = line.match(/Using mean NDVI:\s*([\d.]+)/);
    if (usingNdviMatch && result.ndviMean === null) {
      result.ndviMean = parseFloat(usingNdviMatch[1]);
    }

    // Parse NDVI statistics
    if (inNdviSection) {
      const meanMatch = line.match(/Mean:\s*([\d.]+)/);
      if (meanMatch) result.ndviMean = parseFloat(meanMatch[1]);

      const stdMatch = line.match(/Std:\s*([\d.]+)/);
      if (stdMatch) result.ndviStd = parseFloat(stdMatch[1]);

      const minMatch = line.match(/Min:\s*([\d.]+)/);
      if (minMatch) result.ndviMin = parseFloat(minMatch[1]);

      const maxMatch = line.match(/Max:\s*([\d.]+)/);
      if (maxMatch) result.ndviMax = parseFloat(maxMatch[1]);
    }

    // Parse NDRE statistics
    if (inNdreSection) {
      const meanMatch = line.match(/Mean:\s*([\d.]+)/);
      if (meanMatch) result.ndreMean = parseFloat(meanMatch[1]);

      const stdMatch = line.match(/Std:\s*([\d.]+)/);
      if (stdMatch) result.ndreStd = parseFloat(stdMatch[1]);

      const minMatch = line.match(/Min:\s*([\d.]+)/);
      if (minMatch) result.ndreMin = parseFloat(minMatch[1]);

      const maxMatch = line.match(/Max:\s*([\d.]+)/);
      if (maxMatch) result.ndreMax = parseFloat(maxMatch[1]);
    }

    // Parse pixel count (appears in NDVI section)
    const pixelMatch = line.match(/Valid pixels:\s*(\d+)\/(\d+)/);
    if (pixelMatch) {
      result.validPixelCount = parseInt(pixelMatch[1]);
      result.totalPixelCount = parseInt(pixelMatch[2]);
    }

    // Parse carbon estimate (if not NDVI-only mode)
    if (!extractNdviOnly) {
      const tco2Match = line.match(/Estimated tCO2e:\s*([\d.]+)/);
      if (tco2Match) result.estimatedTCO2e = parseFloat(tco2Match[1]);

      const plotIdMatch = line.match(/Plot ID:\s*(\S+)/);
      if (plotIdMatch) result.plotId = plotIdMatch[1];

      const periodMatch = line.match(/Period:\s*(\S+)/);
      if (periodMatch) result.period = periodMatch[1];

      const formulaMatch = line.match(/Formula:\s*(.+)/);
      if (formulaMatch) result.formulaUsed = formulaMatch[1].trim();
    }
  }

  return result;
}

/**
 * Calculate carbon estimate from NDVI value using Python pipeline
 * @param {number} ndviValue - NDVI value between 0 and 1
 * @param {number} plotAreaHectares - Plot area in hectares
 * @param {string} plotId - Plot identifier
 * @param {string} period - Observation period
 * @returns {Promise<Object>} - Carbon estimation results
 */
export async function estimateCarbonFromNDVI(
  ndviValue,
  plotAreaHectares,
  plotId = "RAMGANGA-DEMO-01",
  period = "unspecified"
) {
  return new Promise((resolve, reject) => {
    // Resolve real data source from registry
    const registryEntry = REAL_DATA_REGISTRY[plotId];
    const sentinel2Path = registryEntry
      ? registryEntry.sentinel2Path
      : null;

    if (!sentinel2Path) {
      reject(new Error(`No real data registered for plot ${plotId} — cannot estimate carbon.`));
      return;
    }

    console.log(`[satelliteService] Carbon estimation using real data for ${plotId}: ${registryEntry.source}`);

    const args = [
      "--sentinel2",
      sentinel2Path,
      "--plot-area-hectares",
      plotAreaHectares.toString(),
      "--plot-id",
      plotId,
      "--period",
      period,
    ];

    // Use the real boundary if available
    if (registryEntry) {
      args.push("--boundary", registryEntry.boundaryPath);
    }

    const pythonProcess = spawn("python", [pythonScriptPath, ...args], {
      cwd: projectDirectory,
      env: { ...process.env, PYTHONPATH: projectDirectory },
    });

    let stdout = "";
    let stderr = "";

    pythonProcess.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    pythonProcess.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    pythonProcess.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Python script failed with code ${code}: ${stderr}`));
        return;
      }

      try {
        // Parse CSV-style output: "period | plot_id | tCO2e"
        const lines = stdout.trim().split("\n");
        const lastLine = lines[lines.length - 1];
        const parts = lastLine.split("|").map((p) => p.trim());
        
        if (parts.length >= 3) {
          resolve({
            period: parts[0],
            plotId: parts[1],
            estimatedTCO2e: parseFloat(parts[2]),
          });
        } else {
          reject(new Error("Unexpected Python output format"));
        }
      } catch (error) {
        reject(new Error(`Failed to parse Python output: ${error.message}`));
      }
    });

    pythonProcess.on("error", (error) => {
      reject(new Error(`Failed to spawn Python process: ${error.message}`));
    });
  });
}
