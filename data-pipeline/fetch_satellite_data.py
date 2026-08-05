"""Simulate fetching Sentinel-2 satellite NDVI observations for a restoration plot boundary."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def simulate_sentinel2_ndvi(geojson_path: Path, output_csv_path: Path) -> list[dict[str, Any]]:
    """Generate simulated Sentinel-2 NDVI timeseries based on plot boundary metadata."""
    if not geojson_path.exists():
        raise FileNotFoundError(f"GeoJSON file not found at {geojson_path}")

    with geojson_path.open("r", encoding="utf-8") as f:
        boundary_data = json.load(f)

    plot_id = boundary_data.get("features", [{}])[0].get("properties", {}).get("id", "RAMGANGA-DEMO-01")

    # Historical quarterly observation baseline showing mangrove growth
    simulated_observations = [
        {"plot_id": plot_id, "observation_date": "2024-Q1", "ndvi": "0.385", "cloud_cover_percent": "4.2"},
        {"plot_id": plot_id, "observation_date": "2024-Q2", "ndvi": "0.421", "cloud_cover_percent": "2.1"},
        {"plot_id": plot_id, "observation_date": "2024-Q3", "ndvi": "0.478", "cloud_cover_percent": "5.8"},
        {"plot_id": plot_id, "observation_date": "2024-Q4", "ndvi": "0.512", "cloud_cover_percent": "1.9"},
        {"plot_id": plot_id, "observation_date": "2025-Q1", "ndvi": "0.564", "cloud_cover_percent": "3.5"},
        {"plot_id": plot_id, "observation_date": "2025-Q2", "ndvi": "0.609", "cloud_cover_percent": "2.7"},
        {"plot_id": plot_id, "observation_date": "2025-Q3", "ndvi": "0.652", "cloud_cover_percent": "4.0"},
        {"plot_id": plot_id, "observation_date": "2025-Q4", "ndvi": "0.688", "cloud_cover_percent": "1.5"},
        {"plot_id": plot_id, "observation_date": "2026-Q1", "ndvi": "0.715", "cloud_cover_percent": "3.1"},
        {"plot_id": plot_id, "observation_date": "2026-Q2", "ndvi": "0.738", "cloud_cover_percent": "2.0"},
    ]

    output_csv_path.parent.mkdir(parents=True, exist_ok=True)
    with output_csv_path.open("w", encoding="utf-8", newline="") as f:
        f.write("# Simulated Sentinel-2 L2A NDVI Timeseries for Blue Carbon MRV\n")
        f.write("plot_id,observation_date,ndvi,cloud_cover_percent\n")
        for obs in simulated_observations:
            f.write(f"{obs['plot_id']},{obs['observation_date']},{obs['ndvi']},{obs['cloud_cover_percent']}\n")

    return simulated_observations


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch/simulate Sentinel-2 NDVI satellite observations.")
    parser.add_argument(
        "--boundary",
        type=Path,
        default=Path(__file__).parent / "sample_data" / "plot_boundary.geojson",
        help="Path to plot GeoJSON boundary.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).parent / "sample_data" / "ndvi_timeseries.csv",
        help="Path to output NDVI CSV file.",
    )
    args = parser.parse_args()

    results = simulate_sentinel2_ndvi(args.boundary, args.output)
    print(f"Successfully generated {len(results)} Sentinel-2 NDVI observations in {args.output}")


if __name__ == "__main__":
    main()
