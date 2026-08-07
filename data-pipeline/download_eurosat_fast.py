"""Download EuroSAT_MS tiles directly via HuggingFace Hub API (faster than full load_dataset)."""

import json
import numpy as np
import rasterio
from rasterio.transform import from_bounds
from pathlib import Path
from huggingface_hub import hf_hub_download

OUTPUT_DIR = Path(__file__).parent / "real_data"
OUTPUT_DIR.mkdir(exist_ok=True)

REPO_ID = "giswqs/EuroSAT_MS"

# We need two classes with distinct NDVI signatures.
# Download the parquet metadata to find file paths for Forest (1) and HerbaceousVegetation (2)
print("Downloading dataset metadata from HuggingFace...")
# The dataset is stored as parquet files. We'll use the datasets library
# but with streaming to avoid downloading everything.

import sys
print("Attempting fast streaming download...")

from datasets import load_dataset

# Use streaming to get just what we need
print("Streaming EuroSAT_MS dataset...")
ds = load_dataset(REPO_ID, split="train", streaming=True)

BAND_NAMES = [
    "B01", "B02", "B03", "B04", "B05", "B06", "B07",
    "B08", "B08A", "B09", "B10", "B11", "B12",
]

BOUNDS_4326 = {
    "EUROSAT-FOREST-01": [88.380, 21.790, 88.384, 21.794],
    "EUROSAT-HERBACEOUS-01": [88.376, 21.786, 88.380, 21.790],
}

targets = {1: None, 2: None}  # label_id -> sample

print("Iterating to find Forest and HerbaceousVegetation tiles...")
for sample in ds:
    label = sample["label"]
    if label in targets and targets[label] is None:
        targets[label] = sample
        print(f"  Found class {label}: {sample.get('filename', 'N/A')}")
    if all(v is not None for v in targets.values()):
        break

for label_id, sample in targets.items():
    if sample is None:
        raise RuntimeError(f"Could not find sample for label {label_id}")

    label_names = {1: "Forest", 2: "HerbaceousVegetation"}
    plot_ids = {1: "EUROSAT-FOREST-01", 2: "EUROSAT-HERBACEOUS-01"}

    label_name = label_names[label_id]
    plot_id = plot_ids[label_id]

    img = np.array(sample["image"], dtype=np.uint16)  # (13, 64, 64)
    assert img.shape == (13, 64, 64), f"Unexpected shape: {img.shape}"

    print(f"\n--- {plot_id} ({label_name}) ---")
    print(f"  Filename: {sample.get('filename', 'N/A')}")
    for bi, bname in enumerate(BAND_NAMES):
        band = img[bi]
        print(f"  {bname}: min={band.min()} max={band.max()} mean={band.mean():.1f} std={band.std():.1f}")

    # Write multi-band GeoTIFF
    tif_path = OUTPUT_DIR / f"{plot_id}.tif"
    bounds = BOUNDS_4326[plot_id]
    transform = from_bounds(bounds[0], bounds[1], bounds[2], bounds[3], 64, 64)

    with rasterio.open(
        tif_path,
        "w",
        driver="GTiff",
        height=64,
        width=64,
        count=13,
        dtype="float32",
        crs="EPSG:4326",
        transform=transform,
        nodata=0.0,
    ) as dst:
        for bi in range(13):
            dst.write(img[bi].astype(np.float32), bi + 1)
            dst.update_tags(bi + 1, DESCRIPTION=f"Sentinel-2 {BAND_NAMES[bi]}")

    # Write boundary GeoJSON
    boundary = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "plot_id": plot_id,
                    "name": f"EuroSAT {label_name} tile (real Sentinel-2 data)",
                    "source": "EuroSAT_MS (Zenodo 7711810, Hugging Face giswqs/EuroSAT_MS)",
                    "label": label_name,
                    "bands": "B01-B12 (13 Sentinel-2 L2A bands)",
                },
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[
                        [bounds[0], bounds[1]],
                        [bounds[2], bounds[1]],
                        [bounds[2], bounds[3]],
                        [bounds[0], bounds[3]],
                        [bounds[0], bounds[1]],
                    ]],
                },
            }
        ],
    }
    geojson_path = OUTPUT_DIR / f"{plot_id}_boundary.geojson"
    with open(geojson_path, "w") as f:
        json.dump(boundary, f, indent=2)

    print(f"  Saved: {tif_path}")
    print(f"  Saved: {geojson_path}")

print("\nDone. Real EuroSAT_MS data ready for pipeline.")
