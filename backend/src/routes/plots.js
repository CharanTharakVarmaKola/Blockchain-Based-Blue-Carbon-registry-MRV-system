import { Router } from "express";

import { Plot, Report } from "../models/index.js";

export const plotsRouter = Router();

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
