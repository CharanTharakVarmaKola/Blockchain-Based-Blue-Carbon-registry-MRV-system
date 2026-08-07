import { Router } from "express";
import { getLedger, verifyCreditHash } from "../services/ledgerClient.js";

export const creditsRouter = Router();

creditsRouter.get("/", async (_request, response, next) => {
  try {
    const credits = await getLedger();
    return response.json(credits);
  } catch (error) {
    return next(error);
  }
});

creditsRouter.get("/verify", async (request, response, next) => {
  try {
    const { evidenceHash } = request.query;
    if (!evidenceHash) {
      return response.status(400).json({
        error: "evidenceHash query parameter is required.",
      });
    }

    const result = await verifyCreditHash(evidenceHash);
    return response.json(result);
  } catch (error) {
    return next(error);
  }
});
