import { Router } from "express";

import { Plot, Report } from "../models/index.js";
import { storeEvidence } from "../services/evidenceStore.js";
import { canonicalEvidenceHash } from "../services/evidenceHash.js";

export const reportsRouter = Router();

reportsRouter.post("/", async (request, response, next) => {
  try {
    const { plot_id: plotId, period, estimated_tCO2e: estimatedTCO2e, formulaUsed, inputs } = request.body;
    const evidenceReferences =
      request.body.evidenceFileReferences ?? request.body.evidenceReferences;

    if (!plotId || !period || !Number.isFinite(Number(estimatedTCO2e))) {
      return response.status(400).json({
        error: "plot_id, period, and a numeric estimated_tCO2e are required.",
      });
    }
    if (!Array.isArray(evidenceReferences) || evidenceReferences.length === 0) {
      return response.status(400).json({
        error: "evidenceFileReferences must be a non-empty array of file references.",
      });
    }

    const plot = await Plot.findByPk(plotId);
    if (!plot) {
      return response.status(404).json({ error: "Plot not found." });
    }

    const storedEvidence = await Promise.all(evidenceReferences.map(storeEvidence));
    const evidenceHash = canonicalEvidenceHash(storedEvidence);
    const report = await Report.create({
      plotId,
      period,
      estimatedTCO2e: Number(estimatedTCO2e),
      evidenceReferences: storedEvidence,
      evidenceHash,
      formulaUsed: formulaUsed ?? null,
      inputs: inputs ?? null,
    });
    return response.status(201).json(report);
  } catch (error) {
    return next(error);
  }
});

reportsRouter.get("/", async (_request, response, next) => {
  try {
    const reports = await Report.findAll({ order: [["createdAt", "DESC"]] });
    return response.json(reports);
  } catch (error) {
    return next(error);
  }
});

reportsRouter.get("/plot/:plotId", async (request, response, next) => {
  try {
    const reports = await Report.findAll({
      where: { plotId: request.params.plotId },
      order: [["createdAt", "DESC"]],
    });
    return response.json(reports);
  } catch (error) {
    return next(error);
  }
});

reportsRouter.get("/:id", async (request, response, next) => {
  try {
    const report = await Report.findByPk(request.params.id);
    if (!report) {
      return response.status(404).json({ error: "Report not found." });
    }
    return response.json(report);
  } catch (error) {
    return next(error);
  }
});
