import { Sequelize, DataTypes } from "sequelize";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const storagePath = path.resolve(
  projectDirectory,
  process.env.SQLITE_STORAGE || "./data/mrv.sqlite"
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
  },
  { tableName: "reports" }
);

Plot.hasMany(Report, { foreignKey: "plotId", as: "reports" });
Report.belongsTo(Plot, { foreignKey: "plotId", as: "plot" });

export async function initializeDatabase() {
  await sequelize.sync();
}
