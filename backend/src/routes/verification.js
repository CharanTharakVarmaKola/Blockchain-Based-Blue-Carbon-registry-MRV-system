import { Router } from "express";

import { Report } from "../models/index.js";
import { mintCredit } from "../services/ledgerClient.js";

export const verificationRouter = Router();

verificationRouter.post("/:id/verify", async (request, response, next) => {
  try {
    const { decision, verifierName, notes } = request.body;
    if (!["approve", "flag"].includes(decision) || !verifierName) {
      return response.status(400).json({
        error: "decision (approve or flag) and verifierName are required.",
      });
    }

    const report = await Report.findByPk(request.params.id);
    if (!report) {
      return response.status(404).json({ error: "Report not found." });
    }
    if (report.status !== "submitted") {
      return response.status(409).json({ error: "Only submitted reports can be verified." });
    }

    report.status = decision === "approve" ? "verified" : "flagged";
    report.verifierName = verifierName;
    report.verificationNotes = notes ?? null;
    await report.save();

    if (decision === "approve") {
      await mintCredit(report);
    }

    return response.json(report);
  } catch (error) {
    return next(error);
  }
});
