import { Router } from "express";

import { Report } from "../models/index.js";
import { mintCreditOnChain } from "../services/ledgerClient.js";
import { canonicalEvidenceHash } from "../services/evidenceHash.js";

export const verificationRouter = Router();

const RPC_TIMEOUT_MS = 30000;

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

    report.verifierName = verifierName;
    report.verificationNotes = notes ?? null;

    const evidenceHash = canonicalEvidenceHash(report.evidenceReferences);
    report.evidenceHash = evidenceHash;

    if (decision === "approve") {
      let txHash = null;
      let tokenId = null;

      try {
        const mintPromise = mintCreditOnChain(
          report.plotId,
          report.estimatedTCO2e,
          evidenceHash
        );
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Blockchain RPC timeout")), RPC_TIMEOUT_MS)
        );

        const result = await Promise.race([mintPromise, timeoutPromise]);
        txHash = result.txHash;
        tokenId = result.tokenId;
      } catch (mintError) {
        const errorMessage = mintError.message.includes("timeout")
          ? "Blockchain network timeout. Report saved locally."
          : `Minting failed: ${mintError.message}`;

        report.status = "flagged";
        report.verificationNotes =
          (notes ? notes + "; " : "") + errorMessage;
        await report.save();

        return response.status(500).json({
          error: "Blockchain minting failed. Report flagged for review.",
          report,
        });
      }

      report.status = "verified";
      report.txHash = txHash;
      await report.save();

      return response.json({ report, tokenId });
    }

    report.status = "flagged";
    await report.save();

    return response.json(report);
  } catch (error) {
    return next(error);
  }
});
