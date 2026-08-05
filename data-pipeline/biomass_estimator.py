"""Estimate demo above-ground mangrove carbon from plot-level NDVI readings."""

from __future__ import annotations

import argparse
import csv
from pathlib import Path
from typing import Any


CARBON_FRACTION = 0.47
CO2_TO_CARBON_RATIO = 44 / 12
DEMO_PLOT_ID = "RAMGANGA-DEMO-01"
DEMO_PLOT_AREA_HECTARES = 0.21
FORMULA_USED = (
    "AGB density (t dry biomass/ha) = 378.81 × NDVI^1.0191; "
    "tCO2e = AGB density × area (ha) × 0.47 × (44/12)"
)


def estimate_carbon(ndvi_value: float, plot_area_hectares: float) -> dict[str, Any]:
    """Estimate above-ground biomass carbon dioxide equivalent for one plot observation.

    ``plot_id`` and ``period`` are placeholders because this function deliberately
    accepts only the measurement inputs. The CSV demo below replaces them with the
    identifiers from each source row.
    """
    ndvi_value = float(ndvi_value)
    plot_area_hectares = float(plot_area_hectares)

    if not 0 <= ndvi_value <= 1:
        raise ValueError("ndvi_value must be between 0 and 1 for this estimator.")
    if plot_area_hectares <= 0:
        raise ValueError("plot_area_hectares must be greater than zero.")

    # Bao & Hoa (2018), Journal of Forestry Science and Technology 5:71–79,
    # eq. from Sentinel-2 NDVI field calibration for Vinh Quang mangroves:
    # AGB density (t/ha) = 378.81 × NDVI^1.0191 (R² = 0.719).
    biomass_density_tonnes_per_hectare = 378.81 * ndvi_value**1.0191
    estimated_biomass_tonnes = biomass_density_tonnes_per_hectare * plot_area_hectares
    estimated_tco2e = estimated_biomass_tonnes * CARBON_FRACTION * CO2_TO_CARBON_RATIO

    return {
        "plot_id": DEMO_PLOT_ID,
        "period": "unspecified",
        "estimated_tCO2e": round(estimated_tco2e, 3),
        "formula_used": FORMULA_USED,
        "inputs": {
            "ndvi_value": ndvi_value,
            "plot_area_hectares": plot_area_hectares,
            "biomass_density_tonnes_per_hectare": round(biomass_density_tonnes_per_hectare, 3),
            "carbon_fraction": CARBON_FRACTION,
            "co2_to_carbon_ratio": CO2_TO_CARBON_RATIO,
        },
    }


def main() -> None:
    """Print one carbon estimate for each simulated NDVI observation."""
    parser = argparse.ArgumentParser(description="Estimate demo mangrove tCO2e from NDVI CSV data.")
    parser.add_argument(
        "--input",
        type=Path,
        default=Path(__file__).parent / "sample_data" / "ndvi_timeseries.csv",
        help="Path to an NDVI time-series CSV file.",
    )
    parser.add_argument(
        "--plot-area-hectares",
        type=float,
        default=DEMO_PLOT_AREA_HECTARES,
        help="Area of the measured plot in hectares (default: %(default)s).",
    )
    arguments = parser.parse_args()

    with arguments.input.open(newline="", encoding="utf-8") as source_file:
        rows = csv.DictReader(
            row for row in source_file if not row.lstrip().startswith("#")
        )
        for row in rows:
            estimate = estimate_carbon(row["ndvi"], arguments.plot_area_hectares)
            estimate["plot_id"] = row.get("plot_id", DEMO_PLOT_ID)
            estimate["period"] = row["observation_date"]
            print(
                f"{estimate['period']} | {estimate['plot_id']} | "
                f"{estimate['estimated_tCO2e']:.3f} tCO2e"
            )


if __name__ == "__main__":
    main()
