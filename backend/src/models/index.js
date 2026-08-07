import { Sequelize, DataTypes } from "sequelize";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const storagePath = path.resolve(
  projectDirectory,
  process.env.SQLITE_STORAGE || "./data/mrv_test.sqlite"
);

mkdirSync(path.dirname(storagePath), { recursive: true });

export const sequelize = new Sequelize({
  dialect: "sqlite",
  storage: storagePath,
  logging: false,
});

export const Plot = sequelize.define(
  "Plot",
  {
    id: { type: DataTypes.STRING, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    boundary: { type: DataTypes.JSON, allowNull: false },
    developerName: { type: DataTypes.STRING, allowNull: false },
  },
  { tableName: "plots" }
);

export const Report = sequelize.define(
  "Report",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    plotId: { type: DataTypes.STRING, allowNull: false },
    period: { type: DataTypes.STRING, allowNull: false },
    estimatedTCO2e: { type: DataTypes.FLOAT, allowNull: false },
    evidenceReferences: { type: DataTypes.JSON, allowNull: false },
    evidenceHash: { type: DataTypes.STRING(64), allowNull: false },
    status: {
      type: DataTypes.ENUM("submitted", "verified", "flagged"),
      allowNull: false,
      defaultValue: "submitted",
    },
    verifierName: DataTypes.STRING,
    verificationNotes: DataTypes.TEXT,
    // FR-6.2: Polygon Amoy transaction hash, set after on-chain minting
    txHash: { type: DataTypes.STRING, allowNull: true },
    // FR-3.2: auditability — store the formula reference and raw inputs used
    formulaUsed: { type: DataTypes.STRING, allowNull: true },
    inputs: { type: DataTypes.JSON, allowNull: true },
  },
  { tableName: "reports" }
);

// FR-2.2: persistent NDVI time-series per plot
export const NDVISeries = sequelize.define(
  "NDVISeries",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    plotId: { type: DataTypes.STRING, allowNull: false },
    timestamp: { type: DataTypes.DATE, allowNull: false },
    ndviValue: { type: DataTypes.FLOAT, allowNull: false },
    source: { type: DataTypes.STRING, defaultValue: "Sentinel-2" },
  },
  { tableName: "ndvi_series" }
);

// Ground-truth field measurements (SRP: separate table for non-NDVI data)
export const GroundTruth = sequelize.define(
  "GroundTruth",
  {
    id: { type: DataTypes.STRING, primaryKey: true }, // UUID
    plotId: { type: DataTypes.STRING, allowNull: false },
    sampleId: { type: DataTypes.STRING, allowNull: false, unique: true }, // Unique sample identifier
    submissionDate: { type: DataTypes.DATE, allowNull: false },
    latitude: { type: DataTypes.FLOAT, allowNull: false },
    longitude: { type: DataTypes.FLOAT, allowNull: false },
    saplingCount: { type: DataTypes.INTEGER, allowNull: false },
    survivalRatePercent: { type: DataTypes.FLOAT, allowNull: false },
  },
  { tableName: "ground_truth" }
);

Plot.hasMany(Report, { foreignKey: "plotId", as: "reports", onDelete: "CASCADE" });
Plot.hasMany(NDVISeries, { foreignKey: "plotId", as: "ndviSeries", onDelete: "CASCADE" });
Plot.hasMany(GroundTruth, { foreignKey: "plotId", as: "groundTruth", onDelete: "CASCADE" });
Report.belongsTo(Plot, { foreignKey: "plotId", as: "plot" });
NDVISeries.belongsTo(Plot, { foreignKey: "plotId", as: "plot" });
GroundTruth.belongsTo(Plot, { foreignKey: "plotId", as: "plot" });

export async function initializeDatabase() {
  // force: true drops and recreates tables - for testing only
  await sequelize.sync({ force: true });
}
