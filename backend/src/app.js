import "dotenv/config";
import cors from "cors";
import express from "express";
import { fileURLToPath } from "node:url";

import { initializeDatabase } from "./models/index.js";
import { plotsRouter } from "./routes/plots.js";
import { reportsRouter } from "./routes/reports.js";
import { verificationRouter } from "./routes/verification.js";

export const app = express();

app.use(cors());
app.use(express.json());

app.use("/plots", plotsRouter);
app.use("/reports", reportsRouter);
app.use("/reports", verificationRouter);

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
