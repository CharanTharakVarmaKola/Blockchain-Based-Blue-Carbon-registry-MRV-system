import { Router } from "express";

import { Plot, Report, NDVISeries, GroundTruth } from "../models/index.js";
import { processSentinel2Data } from "../services/satelliteService.js";
import { canonicalEvidenceHash } from "../services/evidenceHash.js";

export const plotsRouter = Router();

// Point-in-polygon validation using ray-casting algorithm
function isPointInPolygon(point, polygon) {
  const [x, y] = point;
  const coordinates = polygon.coordinates[0]; // GeoJSON Polygon: first ring is exterior
  let inside = false;

  for (let i = 0, j = coordinates.length - 1; i < coordinates.length; j = i++) {
    const [xi, yi] = coordinates[i];
    const [xj, yj] = coordinates[j];

    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }

  return inside;
}

plotsRouter.get("/", async (_request, response, next) => {
  try {
    const plots = await Plot.findAll({
      include: [{ model: Report, as: "reports" }],
      order: [["createdAt", "DESC"]],
    });
    return response.json(plots);
  } catch (error) {
    return next(error);
  }
});

plotsRouter.get("/:id", async (request, response, next) => {
  try {
    const plot = await Plot.findByPk(request.params.id, {
      include: [{ model: Report, as: "reports" }],
    });
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }
    return response.json(plot);
  } catch (error) {
    return next(error);
  }
});

plotsRouter.post("/", async (request, response, next) => {
  try {
    const { id, name, boundary, developerName } = request.body;

    if (!id || !name || !developerName || !boundary?.type) {
      return response.status(400).json({
        error: "id, name, boundary (GeoJSON), and developerName are required.",
      });
    }

    const plot = await Plot.create({ id, name, boundary, developerName });
    return response.status(201).json(plot);
  } catch (error) {
    if (error.name === "SequelizeUniqueConstraintError") {
      return response.status(409).json({ error: "A plot with this id already exists." });
    }
    return next(error);
  }
});

// FR-2.2 — GET historical NDVI time series for a plot
plotsRouter.get("/:id/ndvi", async (request, response, next) => {
  try {
    const plotId = request.params.id;
    const plot = await Plot.findByPk(plotId);
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }

    // Check if real-time processing is requested via query parameter
    const { sentinel2Path, fetch, startDate, endDate } = request.query;
    
    if (sentinel2Path || fetch) {
      // Execute Python pipeline for real-time processing
      try {
        const result = await processSentinel2Data({
          sentinel2Path: sentinel2Path || fetch,
          plotBoundary: plot.boundary,
          plotId,
          startDate,
          endDate,
          extractNdvi: true,
        });

        // Store the calculated NDVI values to database
        const ndviRecord = await NDVISeries.create({
          plotId,
          timestamp: new Date(),
          ndviValue: result.ndviMean,
          source: "Sentinel-2",
        });

        // Return both the new record and statistics
        return response.json({
          record: ndviRecord,
          statistics: {
            ndvi: {
              mean: result.ndviMean,
              std: result.ndviStd,
              min: result.ndviMin,
              max: result.ndviMax,
            },
            ndre: {
              mean: result.ndreMean,
              std: result.ndreStd,
              min: result.ndreMin,
              max: result.ndreMax,
            },
            validPixelCount: result.validPixelCount,
            totalPixelCount: result.totalPixelCount,
          },
        });
      } catch (pipelineError) {
        return response.status(500).json({ 
          error: "Failed to process Sentinel-2 data",
          details: pipelineError.message 
        });
      }
    }

    // Default: return historical NDVI records from database
    const records = await NDVISeries.findAll({
      where: { plotId },
      order: [["timestamp", "ASC"]],
    });
    return response.json(records);
  } catch (error) {
    return next(error);
  }
});

// FR-2.2 — POST one or many NDVI observations for a plot
plotsRouter.post("/:id/ndvi", async (request, response, next) => {
  try {
    const plotId = request.params.id;
    const plot = await Plot.findByPk(plotId);
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }

    const entries = Array.isArray(request.body) ? request.body : [request.body];
    if (entries.length === 0) {
      return response.status(400).json({ error: "At least one NDVI entry is required." });
    }
    for (const entry of entries) {
      if (!entry.timestamp || !Number.isFinite(Number(entry.ndviValue))) {
        return response.status(400).json({ error: "Each entry must have timestamp and numeric ndviValue." });
      }
    }

    const created = await NDVISeries.bulkCreate(
      entries.map((e) => ({ plotId, timestamp: e.timestamp, ndviValue: Number(e.ndviValue), source: e.source ?? "Sentinel-2" }))
    );
    return response.status(201).json(created);
  } catch (error) {
    return next(error);
  }
});

// POST /plots/:id/ndvi/fetch - Execute Python pipeline for real-time Sentinel-2 processing
plotsRouter.post("/:id/ndvi/fetch", async (request, response, next) => {
  try {
    const plotId = request.params.id;
    const plot = await Plot.findByPk(plotId);
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }

    const { sentinel2Path: requestedPath, startDate, endDate, calculateCarbon = false } = request.body;

    // Allow missing sentinel2Path when the plot has a registered real data source
    // (resolved inside processSentinel2Data via REAL_DATA_REGISTRY)
    const sentinel2Path = requestedPath || null;

    // Execute Python pipeline with plot boundary from database
    try {
      const result = await processSentinel2Data({
        sentinel2Path,
        plotBoundary: plot.boundary,
        plotId,
        startDate,
        endDate,
        extractNdvi: !calculateCarbon, // Extract NDVI only if not calculating carbon
      });

      // Store NDVI record to database
      const ndviRecord = await NDVISeries.create({
        plotId,
        timestamp: new Date(),
        ndviValue: result.ndviMean,
        source: "Sentinel-2",
      });

      const responseData = {
        ndviRecord,
        ndviStatistics: {
          mean: result.ndviMean,
          std: result.ndviStd,
          min: result.ndviMin,
          max: result.ndviMax,
        },
        ndreStatistics: {
          mean: result.ndreMean,
          std: result.ndreStd,
          min: result.ndreMin,
          max: result.ndreMax,
        },
        validPixelCount: result.validPixelCount,
        totalPixelCount: result.totalPixelCount,
      };

      // If carbon calculation was requested, include carbon estimate and store to Report table
      if (calculateCarbon && result.estimatedTCO2e !== null) {
        // Read latest ground-truth field measurement for this plot
        const latestGT = await GroundTruth.findOne({
          where: { plotId },
          order: [["submissionDate", "DESC"]],
        });

        // Apply ground-truth calibration: scale carbon estimate by field-observed survival rate.
        // A plot with 80% survival produces 80% of the satellite-only estimate.
        // This makes ground truth non-decorative: changing it changes downstream output.
        let groundTruthAdjustment = null;
        let adjustedTCO2e = result.estimatedTCO2e;
        if (latestGT && latestGT.survivalRatePercent != null) {
          const survivalFraction = latestGT.survivalRatePercent / 100;
          groundTruthAdjustment = {
            sampleId: latestGT.sampleId,
            survivalRatePercent: latestGT.survivalRatePercent,
            saplingCount: latestGT.saplingCount,
            calibrationFactor: survivalFraction,
          };
          adjustedTCO2e = result.estimatedTCO2e * survivalFraction;
          console.log(`[plots] Ground-truth calibration applied: survival=${latestGT.survivalRatePercent}%, raw=${result.estimatedTCO2e}, adjusted=${adjustedTCO2e.toFixed(3)}`);
        } else {
          console.log(`[plots] No ground-truth data for ${plotId} — using unadjusted satellite estimate`);
        }

        // Build evidence references — this array is stored on the report
        // and is the single source of truth for the evidence hash.
        const evidenceReferences = [{ type: "sentinel2", path: sentinel2Path }];
        const evidenceHash = canonicalEvidenceHash(evidenceReferences);

        // Create report with ground-truth-calibrated carbon estimate
        const report = await Report.create({
          plotId,
          period: result.period || new Date().toISOString().split('T')[0],
          estimatedTCO2e: adjustedTCO2e,
          evidenceReferences,
          evidenceHash,
          status: "submitted",
          formulaUsed: result.formulaUsed,
          inputs: {
            ndviMean: result.ndviMean,
            ndviStatistics: {
              mean: result.ndviMean,
              std: result.ndviStd,
              min: result.ndviMin,
              max: result.ndviMax,
              validPixelCount: result.validPixelCount,
              totalPixelCount: result.totalPixelCount,
            },
            ndreStatistics: {
              mean: result.ndreMean,
              std: result.ndreStd,
              min: result.ndreMin,
              max: result.ndreMax,
            },
            groundTruthCalibration: groundTruthAdjustment,
            rawEstimatedTCO2e: result.estimatedTCO2e,
          },
        });

        responseData.carbonEstimate = {
          estimatedTCO2e: adjustedTCO2e,
          rawEstimatedTCO2e: result.estimatedTCO2e,
          groundTruthCalibration: groundTruthAdjustment,
          plotId: result.plotId,
          period: result.period,
          formulaUsed: result.formulaUsed,
          reportId: report.id,
        };
        responseData.report = report;
      }

      return response.status(201).json(responseData);
    } catch (pipelineError) {
      return response.status(500).json({ 
        error: "Failed to process Sentinel-2 data",
        details: pipelineError.message 
      });
    }
  } catch (error) {
    return next(error);
  }
});

// POST /plots/:id/ground-truth - Ingest ground-truth field measurements
plotsRouter.post("/:id/ground-truth", async (request, response, next) => {
  try {
    const plotId = request.params.id;
    const plot = await Plot.findByPk(plotId);
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }

    const { sample_id, submission_date, latitude, longitude, sapling_count, survival_rate_percent } = request.body;

    // Validate required fields
    if (!sample_id || !submission_date || latitude === undefined || longitude === undefined || 
        sapling_count === undefined || survival_rate_percent === undefined) {
      return response.status(400).json({
        error: "sample_id, submission_date, latitude, longitude, sapling_count, and survival_rate_percent are required."
      });
    }

    // Validate numeric fields
    if (typeof latitude !== "number" || typeof longitude !== "number" ||
        typeof sapling_count !== "number" || typeof survival_rate_percent !== "number") {
      return response.status(400).json({
        error: "latitude, longitude, sapling_count, and survival_rate_percent must be numbers."
      });
    }

    // Validate coordinates are within plot boundary using point-in-polygon
    const point = [longitude, latitude]; // GeoJSON uses [lon, lat] order
    
    // Handle both direct Polygon and FeatureCollection boundary structures
    let polygonGeometry = plot.boundary;
    if (plot.boundary.type === "FeatureCollection" && plot.boundary.features && plot.boundary.features.length > 0) {
      polygonGeometry = plot.boundary.features[0].geometry;
    }
    
    if (!isPointInPolygon(point, polygonGeometry)) {
      return response.status(422).json({
        error: "Field measurements fall outside the registered plot boundary."
      });
    }

    // Generate UUID for ground truth entry
    const { randomUUID } = await import("node:crypto");
    const id = randomUUID();

    const groundTruth = await GroundTruth.create({
      id,
      plotId,
      sampleId: sample_id,
      submissionDate: new Date(submission_date),
      latitude,
      longitude,
      saplingCount: sapling_count,
      survivalRatePercent: survival_rate_percent,
    });

    return response.status(201).json(groundTruth);
  } catch (error) {
    if (error.name === "SequelizeUniqueConstraintError") {
      return response.status(409).json({ error: "A ground-truth entry with this sample_id already exists." });
    }
    return next(error);
  }
});

// GET /plots/:id/ground-truth - Retrieve all ground-truth entries for a plot
plotsRouter.get("/:id/ground-truth", async (request, response, next) => {
  try {
    const plotId = request.params.id;
    const plot = await Plot.findByPk(plotId);
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }

    const groundTruthEntries = await GroundTruth.findAll({
      where: { plotId },
      order: [["submissionDate", "DESC"]],
    });

    return response.json(groundTruthEntries);
  } catch (error) {
    return next(error);
  }
});
