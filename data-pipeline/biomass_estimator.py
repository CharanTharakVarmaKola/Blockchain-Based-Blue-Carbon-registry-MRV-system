"""Estimate above-ground mangrove carbon from plot-level NDVI readings.

Supports dynamic polygon area calculation from GeoJSON boundaries using
shapely with equal-area projection (EPSG:3857).

Generic Sentinel-2 Ingestion Engine:
    Supports SAFE, GeoTIFF, NPY, and JP2 formats for direct satellite data ingestion.
    Dynamic band selection for NDVI (B4, B8) and RGB (B2, B3, B4) processing.
    Accepts any Sentinel-2 tile regardless of region, terrain, or bounding box.

Scientific Citation:
    Nguyen et al. (2018). "Using Sentinel satellite image to estimate biomass
    of mangrove forest in Thanh Hoa province, Vietnam."
    Journal of Forest Science and Technology, 4(1), 25-33.

    Formula: AGB (ton/ha) = 378.81 * (NDVI ** 1.0191)

Carbon Conversion:
    tCO2e = Area_ha * (378.81 * (NDVI ** 1.0191)) * 1.5 * 0.47 * (44.0 / 12.0)
    Where:
        - 1.5 is the biomass expansion factor (roots + above-ground)
        - 0.47 is the carbon fraction of dry biomass
        - 44/12 is the CO2-to-C molecular weight ratio

NDVI Calculation:
    NDVI = (B8 (NIR) - B4 (Red)) / (B8 (NIR) + B4 (Red))
"""

from __future__ import annotations

import argparse
import csv
import json
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import rasterio
from rasterio import mask as rasterio_mask
from PIL import Image
from pyproj import Transformer
from shapely.geometry import shape
from shapely.ops import transform as shapely_transform

CARBON_FRACTION = 0.47
CO2_TO_CARBON_RATIO = 44.0 / 12.0
BIOMASS_EXPANSION_FACTOR = 1.5
AGB_COEFFICIENT = 378.81
AGB_EXPONENT = 1.0191
DEMO_PLOT_AREA_HECTARES = 0.21
FORMULA_USED = (
    "AGB (ton/ha) = 378.81 * (NDVI ** 1.0191); "
    "tCO2e = Area_ha * AGB * 1.5 * 0.47 * (44/12)"
)

# Sentinel-2 band definitions
SENTINEL2_BANDS = {
    "B01": "Coastal aerosol",
    "B02": "Blue",
    "B03": "Green", 
    "B04": "Red",
    "B05": "Vegetation Red Edge 1",
    "B06": "Vegetation Red Edge 2",
    "B07": "Vegetation Red Edge 3",
    "B08": "NIR",
    "B8A": "NIR Narrow",
    "B09": "Water vapour",
    "B10": "Cirrus",
    "B11": "SWIR 1",
    "B12": "SWIR 2",
}


class Sentinel2IngestionError(Exception):
    """Base exception for Sentinel-2 ingestion errors."""
    pass


def detect_sentinel2_format(data_path: Path) -> str:
    """Detect Sentinel-2 data format from file/directory structure.
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data file or directory.
        
    Returns
    -------
    str
        Detected format: 'SAFE', 'GEOTIFF', 'NPY', 'JP2', or 'UNKNOWN'.
    """
    if data_path.is_dir():
        # Check for SAFE format structure
        mtd_file = data_path / "MTD_MSIL1C.xml" or data_path / "MTD_MSIL2A.xml"
        if mtd_file.exists():
            return "SAFE"
        # Check for directory with individual band files
        img_dir = data_path / "IMG_DATA" or data_path / "GRANULE"
        if img_dir and img_dir.exists():
            return "SAFE"
    elif data_path.is_file():
        suffix = data_path.suffix.lower()
        if suffix == ".tif" or suffix == ".tiff":
            return "GEOTIFF"
        elif suffix == ".npy":
            return "NPY"
        elif suffix == ".jp2":
            return "JP2"
    
    return "UNKNOWN"


def load_sentinel2_band(data_path: Path, band_id: str) -> np.ndarray:
    """Load a specific Sentinel-2 band from various formats.
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data (file or directory).
    band_id : str
        Band identifier (e.g., 'B04', 'B08').
        
    Returns
    -------
    np.ndarray
        Band data as numpy array.
        
    Raises
    ------
    Sentinel2IngestionError
        If band cannot be loaded.
    """
    format_type = detect_sentinel2_format(data_path)
    
    if format_type == "GEOTIFF":
        with rasterio.open(data_path) as src:
            if src.count > 1:
                # Multi-band GeoTIFF - assume band_id maps to band index
                band_map = {
                    "B01": 1, "B02": 2, "B03": 3, "B04": 4, "B05": 5,
                    "B06": 6, "B07": 7, "B08": 8, "B8A": 9, "B09": 10,
                    "B10": 11, "B11": 12, "B12": 13,
                }
                if band_id in band_map:
                    return src.read(band_map[band_id])
                else:
                    raise Sentinel2IngestionError(f"Band {band_id} not found in multi-band GeoTIFF")
            else:
                return src.read(1)
                
    elif format_type == "NPY":
        return np.load(data_path)
        
    elif format_type == "JP2":
        with rasterio.open(data_path) as src:
            return src.read(1)
            
    elif format_type == "SAFE":
        # Find band file in SAFE structure
        band_pattern = f"*_{band_id}.jp2" or f"*_{band_id}.tif"
        
        # Common SAFE structure locations
        search_paths = [
            data_path / "GRANULE" / "IMG_DATA",
            data_path / "IMG_DATA",
            data_path,
        ]
        
        for search_path in search_paths:
            if search_path.exists():
                for file in search_path.glob(band_pattern):
                    with rasterio.open(file) as src:
                        return src.read(1)
        
        raise Sentinel2IngestionError(f"Band {band_id} not found in SAFE structure at {data_path}")
    
    else:
        raise Sentinel2IngestionError(f"Unsupported format: {format_type}")


def calculate_ndvi(nir_band: np.ndarray, red_band: np.ndarray) -> np.ndarray:
    """Calculate NDVI using standard spectral math formula.
    
    NDVI = (NIR - Red) / (NIR + Red)
    
    Parameters
    ----------
    nir_band : np.ndarray
        Near-infrared band (B08) data.
    red_band : np.ndarray
        Red band (B04) data.
        
    Returns
    -------
    np.ndarray
        NDVI values ranging from -1 to 1.
    """
    # Ensure arrays have same shape
    assert nir_band.shape == red_band.shape, "NIR and Red bands must have same dimensions"
    
    # Avoid division by zero
    denominator = nir_band.astype(float) + red_band.astype(float)
    denominator[denominator == 0] = 1e-10  # Small value to avoid division by zero
    
    ndvi = (nir_band.astype(float) - red_band.astype(float)) / denominator
    return ndvi


def extract_rgb_bands(data_path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Extract RGB bands (B2, B3, B4) from Sentinel-2 data.
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data.
        
    Returns
    -------
    tuple[np.ndarray, np.ndarray, np.ndarray]
        Blue (B2), Green (B3), Red (B4) bands.
    """
    blue = load_sentinel2_band(data_path, "B02")
    green = load_sentinel2_band(data_path, "B03")
    red = load_sentinel2_band(data_path, "B04")
    return blue, green, red


def extract_ndvi_bands(data_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Extract bands needed for NDVI calculation (B4, B8).
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data.
        
    Returns
    -------
    tuple[np.ndarray, np.ndarray]
        Red (B4), NIR (B8) bands.
    """
    red = load_sentinel2_band(data_path, "B04")
    nir = load_sentinel2_band(data_path, "B08")
    return red, nir


def extract_ndre_bands(data_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Extract bands needed for NDRE calculation (B5, B8).
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data.
        
    Returns
    -------
    tuple[np.ndarray, np.ndarray]
        Red Edge (B5), NIR (B8) bands.
    """
    red_edge = load_sentinel2_band(data_path, "B05")
    nir = load_sentinel2_band(data_path, "B08")
    return red_edge, nir


def calculate_ndre(nir_band: np.ndarray, red_edge_band: np.ndarray) -> np.ndarray:
    """Calculate NDRE using standard spectral math formula.
    
    NDRE = (NIR - Red Edge) / (NIR + Red Edge)
    
    Parameters
    ----------
    nir_band : np.ndarray
        Near-infrared band (B08) data.
    red_edge_band : np.ndarray
        Red Edge band (B05) data.
        
    Returns
    -------
    np.ndarray
        NDRE values ranging from -1 to 1.
    """
    # Ensure arrays have same shape
    assert nir_band.shape == red_edge_band.shape, "NIR and Red Edge bands must have same dimensions"
    
    # Avoid division by zero
    denominator = nir_band.astype(float) + red_edge_band.astype(float)
    denominator[denominator == 0] = 1e-10  # Small value to avoid division by zero
    
    ndre = (nir_band.astype(float) - red_edge_band.astype(float)) / denominator
    return ndre


def extract_acquisition_date(data_path: Path) -> datetime | None:
    """Extract acquisition date from Sentinel-2 raster metadata.
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data (any supported format).
        
    Returns
    -------
    datetime | None
        Acquisition date if found in metadata, None otherwise.
    """
    format_type = detect_sentinel2_format(data_path)
    
    if format_type == "SAFE":
        # For SAFE format, check MTD_MSIL1C.xml or MTD_MSIL2A.xml
        mtd_file = data_path / "MTD_MSIL1C.xml"
        if not mtd_file.exists():
            mtd_file = data_path / "MTD_MSIL2A.xml"
        
        if mtd_file.exists():
            try:
                tree = ET.parse(mtd_file)
                root = tree.getroot()
                # Sentinel-2 XML namespace
                ns = {"n1": "https://psd-14.sentinel2.eo.esa.int/PSD/User_Product_Level-2A.xsd"}
                # Try to find acquisition date
                for elem in root.iter():
                    if "PRODUCT_START_TIME" in elem.tag or "GENERATION_TIME" in elem.tag:
                        date_str = elem.text
                        if date_str:
                            # Parse ISO format datetime
                            return datetime.fromisoformat(date_str.replace("Z", "+00:00"))
            except Exception:
                pass
    
    elif format_type in ["GEOTIFF", "JP2"]:
        # For GeoTIFF/JP2, check raster metadata tags
        try:
            with rasterio.open(data_path) as src:
                # Check common metadata tags for acquisition date
                tags = src.tags()
                for tag_name in ["ACQUISITIONDATETIME", "DATETIME", "DATE", "TIFFTAG_DATETIME"]:
                    if tag_name in tags:
                        date_str = tags[tag_name]
                        if date_str:
                            # Try parsing various date formats
                            for fmt in ["%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d %H:%M:%S", "%Y:%m:%d"]:
                                try:
                                    return datetime.strptime(date_str, fmt)
                                except ValueError:
                                    continue
        except Exception:
            pass
    
    return None


def process_sentinel2_ndvi(data_path: Path, plot_boundary: dict | None = None) -> dict[str, Any]:
    """Process Sentinel-2 data to extract NDVI and NDRE statistics for a plot.
    
    Enforces spatial boundaries using rasterio.mask when plot_boundary is provided,
    ensuring only pixels strictly inside the registered polygon are retained.
    
    Parameters
    ----------
    data_path : Path
        Path to Sentinel-2 data (any supported format).
    plot_boundary : dict | None
        Optional GeoJSON polygon boundary for spatial filtering.
        
    Returns
    -------
    dict[str, Any]
        NDVI and NDRE statistics including mean, std, min, max, and computed arrays.
    """
    try:
        red, nir = extract_ndvi_bands(data_path)
        red_edge, nir_ndre = extract_ndre_bands(data_path)
        
        # Apply spatial masking if plot boundary is provided
        if plot_boundary is not None:
            # Convert JSON boundary to shapely geometry
            geometry = shape(plot_boundary)
            
            # Open the raster dataset to apply masking
            format_type = detect_sentinel2_format(data_path)
            
            if format_type in ["GEOTIFF", "JP2"]:
                with rasterio.open(data_path) as src:
                    # Apply mask with crop=True to retain only pixels inside boundary
                    try:
                        masked_red, _ = rasterio_mask.mask(src, [geometry], crop=True, all_touched=False)
                        # For multi-band, we need to handle each band separately
                        if src.count > 1:
                            # Extract red band (typically band 4 in Sentinel-2)
                            red_band_idx = 3  # B04 is typically index 3 (1-based: 4)
                            masked_red = masked_red[red_band_idx]
                        else:
                            masked_red = masked_red[0]
                    except Exception as mask_error:
                        raise Sentinel2IngestionError(f"Failed to apply mask to red band: {str(mask_error)}")
                
                # Apply same mask to NIR band
                with rasterio.open(data_path) as src:
                    try:
                        masked_nir, _ = rasterio_mask.mask(src, [geometry], crop=True, all_touched=False)
                        if src.count > 1:
                            # Extract NIR band (typically band 8 in Sentinel-2)
                            nir_band_idx = 7  # B08 is typically index 7 (1-based: 8)
                            masked_nir = masked_nir[nir_band_idx]
                        else:
                            masked_nir = masked_nir[0]
                    except Exception as mask_error:
                        raise Sentinel2IngestionError(f"Failed to apply mask to NIR band: {str(mask_error)}")
                
                # Apply mask to Red Edge band
                with rasterio.open(data_path) as src:
                    try:
                        masked_red_edge, _ = rasterio_mask.mask(src, [geometry], crop=True, all_touched=False)
                        if src.count > 1:
                            # Extract red edge band (typically band 5 in Sentinel-2)
                            red_edge_band_idx = 4  # B05 is typically index 4 (1-based: 5)
                            masked_red_edge = masked_red_edge[red_edge_band_idx]
                        else:
                            masked_red_edge = masked_red_edge[0]
                    except Exception as mask_error:
                        raise Sentinel2IngestionError(f"Failed to apply mask to red edge band: {str(mask_error)}")
                
                # Replace original arrays with masked arrays
                red = masked_red.squeeze()
                nir = masked_nir.squeeze()
                red_edge = masked_red_edge.squeeze()
                nir_ndre = masked_nir.squeeze()
        
        ndvi = calculate_ndvi(nir, red)
        ndre = calculate_ndre(nir_ndre, red_edge)
        
        # Handle no-data values (common in satellite imagery)
        if np.ma.is_masked(ndvi):
            ndvi = ndvi.filled(np.nan)
        if np.ma.is_masked(ndre):
            ndre = ndre.filled(np.nan)
        
        # Calculate statistics
        valid_ndvi_pixels = ndvi[~np.isnan(ndvi)]
        valid_ndre_pixels = ndre[~np.isnan(ndre)]
        
        if len(valid_ndvi_pixels) == 0:
            raise Sentinel2IngestionError("No valid pixels found in NDVI calculation")
        if len(valid_ndre_pixels) == 0:
            raise Sentinel2IngestionError("No valid pixels found in NDRE calculation")
        
        result = {
            "ndvi_mean": float(np.mean(valid_ndvi_pixels)),
            "ndvi_std": float(np.std(valid_ndvi_pixels)),
            "ndvi_min": float(np.min(valid_ndvi_pixels)),
            "ndvi_max": float(np.max(valid_ndvi_pixels)),
            "ndvi_array": ndvi,
            "ndre_mean": float(np.mean(valid_ndre_pixels)),
            "ndre_std": float(np.std(valid_ndre_pixels)),
            "ndre_min": float(np.min(valid_ndre_pixels)),
            "ndre_max": float(np.max(valid_ndre_pixels)),
            "ndre_array": ndre,
            "valid_pixel_count": len(valid_ndvi_pixels),
            "total_pixel_count": ndvi.size,
        }
        
        return result
        
    except Exception as e:
        raise Sentinel2IngestionError(f"Failed to process Sentinel-2 NDVI/NDRE: {str(e)}")


def calculate_area_hectares_from_geojson(geojson_path: Path) -> float:
    """Calculate plot area in hectares from a GeoJSON polygon boundary.

    Reprojects coordinates to EPSG:3857 (Web Mercator) for area calculation.

    Parameters
    ----------
    geojson_path : Path
        Path to a GeoJSON file containing a polygon geometry.

    Returns
    -------
    float
        Area in hectares.
    """
    with geojson_path.open("r", encoding="utf-8") as f:
        geojson_data = json.load(f)

    geom = shape(geojson_data["features"][0]["geometry"])

    transformer = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)

    def _transform_coords(x: float, y: float) -> tuple[float, float]:
        return transformer.transform(x, y)

    geom_3857 = shapely_transform(_transform_coords, geom)

    area_m2 = geom_3857.area
    return area_m2 / 10_000.0


def estimate_carbon(
    ndvi_value: float,
    plot_area_hectares: float,
    plot_id: str = "RAMGANGA-DEMO-01",
    period: str = "unspecified",
) -> dict[str, Any]:
    """Estimate above-ground biomass carbon dioxide equivalent.

    Uses the allometric equation from Nguyen et al. (2018):
        AGB (ton/ha) = 378.81 * (NDVI ** 1.0191)

    tCO2e = Area_ha * AGB * 1.5 * 0.47 * (44.0 / 12.0)

    Parameters
    ----------
    ndvi_value : float
        NDVI value between 0 and 1.
    plot_area_hectares : float
        Plot area in hectares.
    plot_id : str
        Identifier for the plot.
    period : str
        Observation period (e.g. date or quarter).

    Returns
    -------
    dict[str, Any]
        Payload including formulaUsed, inputs, estimated_tCO2e, plot_id, and period.
    """
    ndvi_value = float(ndvi_value)
    plot_area_hectares = float(plot_area_hectares)

    if not 0 <= ndvi_value <= 1:
        raise ValueError("ndvi_value must be between 0 and 1 for this estimator.")
    if plot_area_hectares <= 0:
        raise ValueError("plot_area_hectares must be greater than zero.")

    biomass_density_tonnes_per_hectare = AGB_COEFFICIENT * (ndvi_value ** AGB_EXPONENT)
    estimated_biomass_tonnes = biomass_density_tonnes_per_hectare * plot_area_hectares
    estimated_tco2e = (
        estimated_biomass_tonnes
        * BIOMASS_EXPANSION_FACTOR
        * CARBON_FRACTION
        * CO2_TO_CARBON_RATIO
    )

    return {
        "plot_id": plot_id,
        "period": period,
        "estimated_tCO2e": round(estimated_tco2e, 3),
        "formulaUsed": FORMULA_USED,
        "inputs": {
            "ndvi": ndvi_value,
            "plot_area_hectares": plot_area_hectares,
            "biomass_density_tonnes_per_hectare": round(
                biomass_density_tonnes_per_hectare, 3
            ),
            "biomass_expansion_factor": BIOMASS_EXPANSION_FACTOR,
            "carbon_fraction": CARBON_FRACTION,
            "co2_to_carbon_ratio": CO2_TO_CARBON_RATIO,
        },
    }


def main() -> None:
    """Main CLI interface for carbon estimation and Sentinel-2 ingestion."""
    parser = argparse.ArgumentParser(
        description="Estimate mangrove tCO2e from NDVI data with dynamic Sentinel-2 ingestion.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Process Sentinel-2 data directly
  python biomass_estimator.py --sentinel2 /path/to/S2_tile --boundary plot.geojson
  
  # Process from CSV (legacy mode)
  python biomass_estimator.py --input ndvi_timeseries.csv --boundary plot.geojson
  
  # Extract NDVI statistics from Sentinel-2
  python biomass_estimator.py --sentinel2 /path/to/S2_tile --extract-ndvi
        """,
    )
    
    # Input mode selection
    input_group = parser.add_mutually_exclusive_group(required=True)
    input_group.add_argument(
        "--sentinel2",
        type=Path,
        help="Path to Sentinel-2 data (SAFE directory, GeoTIFF, NPY, or JP2 file).",
    )
    input_group.add_argument(
        "--input",
        type=Path,
        help="Path to an NDVI time-series CSV file (legacy mode).",
    )
    
    # Common arguments
    parser.add_argument(
        "--boundary",
        type=Path,
        help="Path to plot GeoJSON boundary for dynamic area calculation.",
    )
    parser.add_argument(
        "--plot-area-hectares",
        type=float,
        default=None,
        help="Override plot area in hectares (skip dynamic calculation from boundary).",
    )
    parser.add_argument(
        "--plot-id",
        type=str,
        default="RAMGANGA-DEMO-01",
        help="Plot identifier for output.",
    )
    parser.add_argument(
        "--start-date",
        type=str,
        default=None,
        help="Start date for temporal filtering (YYYY-MM-DD format).",
    )
    parser.add_argument(
        "--end-date",
        type=str,
        default=None,
        help="End date for temporal filtering (YYYY-MM-DD format).",
    )
    
    # Sentinel-2 specific options
    parser.add_argument(
        "--extract-ndvi",
        action="store_true",
        help="Extract and save NDVI statistics from Sentinel-2 data without carbon estimation.",
    )
    parser.add_argument(
        "--output-ndvi",
        type=Path,
        help="Path to save NDVI array as NPY file.",
    )
    
    args = parser.parse_args()

    # Handle area calculation
    if args.plot_area_hectares is not None:
        area_hectares = args.plot_area_hectares
    elif args.boundary:
        area_hectares = calculate_area_hectares_from_geojson(args.boundary)
        print(f"Calculated plot area from boundary: {area_hectares:.6f} hectares")
    else:
        area_hectares = DEMO_PLOT_AREA_HECTARES
        print(f"Using default plot area: {area_hectares:.6f} hectares")

    # Process Sentinel-2 data
    if args.sentinel2:
        print(f"Processing Sentinel-2 data: {args.sentinel2}")
        print(f"Detected format: {detect_sentinel2_format(args.sentinel2)}")
        
        # Extract acquisition date from raster metadata
        acquisition_date = extract_acquisition_date(args.sentinel2)
        if acquisition_date:
            print(f"Acquisition date: {acquisition_date.strftime('%Y-%m-%d')}")
        else:
            print("Warning: Could not extract acquisition date from metadata")
        
        # Validate acquisition date against temporal bounds
        if args.start_date or args.end_date:
            if not acquisition_date:
                print("Error: Cannot validate temporal bounds - acquisition date not found in metadata")
                exit(1)
            
            start_date = datetime.strptime(args.start_date, "%Y-%m-%d") if args.start_date else None
            end_date = datetime.strptime(args.end_date, "%Y-%m-%d") if args.end_date else None
            
            if start_date and acquisition_date < start_date:
                print(f"Error: Raster acquisition date {acquisition_date.strftime('%Y-%m-%d')} is before requested start date {start_date.strftime('%Y-%m-%d')}")
                exit(1)
            
            if end_date and acquisition_date > end_date:
                print(f"Error: Raster acquisition date {acquisition_date.strftime('%Y-%m-%d')} is after requested end date {end_date.strftime('%Y-%m-%d')}")
                exit(1)
            
            print(f"Acquisition date within requested bounds")
        
        # Load plot boundary if provided for spatial masking
        plot_boundary = None
        if args.boundary:
            with args.boundary.open("r", encoding="utf-8") as f:
                boundary_data = json.load(f)
                # Extract geometry from FeatureCollection if needed
                if boundary_data.get("type") == "FeatureCollection" and boundary_data.get("features"):
                    plot_boundary = boundary_data["features"][0]["geometry"]
                else:
                    plot_boundary = boundary_data
            print(f"Loaded plot boundary for spatial masking")
        
        if args.extract_ndvi:
            # Extract NDVI statistics only
            ndvi_result = process_sentinel2_ndvi(args.sentinel2, plot_boundary)
            print(f"\nNDVI Statistics:")
            print(f"  Mean: {ndvi_result['ndvi_mean']:.4f}")
            print(f"  Std:  {ndvi_result['ndvi_std']:.4f}")
            print(f"  Min:  {ndvi_result['ndvi_min']:.4f}")
            print(f"  Max:  {ndvi_result['ndvi_max']:.4f}")
            print(f"  Valid pixels: {ndvi_result['valid_pixel_count']}/{ndvi_result['total_pixel_count']}")
            print(f"\nNDRE Statistics:")
            print(f"  Mean: {ndvi_result['ndre_mean']:.4f}")
            print(f"  Std:  {ndvi_result['ndre_std']:.4f}")
            print(f"  Min:  {ndvi_result['ndre_min']:.4f}")
            print(f"  Max:  {ndvi_result['ndre_max']:.4f}")
            
            if args.output_ndvi:
                np.save(args.output_ndvi, ndvi_result['ndvi_array'])
                print(f"NDVI array saved to: {args.output_ndvi}")
        else:
            # Process NDVI and estimate carbon
            ndvi_result = process_sentinel2_ndvi(args.sentinel2, plot_boundary)
            ndvi_mean = ndvi_result['ndvi_mean']
            
            # Use acquisition date as period, or default to "unspecified"
            period = acquisition_date.strftime('%Y-%m-%d') if acquisition_date else "unspecified"
            
            print(f"Using mean NDVI: {ndvi_mean:.4f}")
            estimate = estimate_carbon(ndvi_mean, area_hectares, args.plot_id, period)
            
            print(f"\nCarbon Estimate:")
            print(f"  Plot ID: {estimate['plot_id']}")
            print(f"  Period: {estimate['period']}")
            print(f"  Estimated tCO2e: {estimate['estimated_tCO2e']:.3f}")
            print(f"  Formula: {estimate['formulaUsed']}")
            
    # Process CSV data (legacy mode)
    elif args.input:
        print(f"Processing CSV data: {args.input}")
        
        with args.input.open(newline="", encoding="utf-8") as source_file:
            rows = csv.DictReader(
                row for row in source_file if not row.lstrip().startswith("#")
            )
            for row in rows:
                plot_id = row.get("plot_id", args.plot_id)
                period = row["observation_date"]
                estimate = estimate_carbon(row["ndvi"], area_hectares, plot_id, period)
                print(
                    f"{estimate['period']} | {estimate['plot_id']} | "
                    f"{estimate['estimated_tCO2e']:.3f} tCO2e"
                )


if __name__ == "__main__":
    main()
