import "dotenv/config";
import cors from "cors";
import express from "express";
import multer from "multer";
import { fileURLToPath } from "node:url";

import { initializeDatabase } from "./models/index.js";
import { plotsRouter } from "./routes/plots.js";
import { reportsRouter } from "./routes/reports.js";
import { verificationRouter } from "./routes/verification.js";
import { creditsRouter } from "./routes/credits.js";

export const app = express();

app.use(cors());
app.use(express.json());
const upload = multer();
app.use(upload.any());

app.get("/", (_request, response) => {
  response.json({ status: "online", system: "SIH25038 MRV Engine" });
});

app.use("/plots", plotsRouter);
app.use("/reports", reportsRouter);
app.use("/reports", verificationRouter);
app.use("/ledger", creditsRouter);

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ error: error.message || "Internal server error." });
});

async function startServer() {
  await initializeDatabase();
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`MRV API listening on port ${port}.`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch((error) => {
    console.error("Unable to start MRV API.", error);
    process.exitCode = 1;
  });
}
