"""0-48 h weather grid along the trip corridor.

The grid is a staggered lattice with constant *physical* spacing, kept only where
it lies within `radius` of any route. Spacing adapts so a cross-country trip and
a 30-mile hop both stay under MAX_POINTS forecasts. Every point carries 50 hourly
values (+0 h .. +49 h from the departure hour) so the browser can interpolate any
slider position in memory.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta
from typing import Optional

from .geo import MILES_PER_DEG_LAT, SpatialIndex, Track
from .risk import assess
from .weather import HourlySeries, sample_at

HEATMAP_HOURS = 48
MAX_POINTS = 320


def corridor_radius(longest_mi: float) -> float:
    return min(max(0.06 * longest_mi, 20.0), 60.0)


def _lattice(index: SpatialIndex, bbox: tuple[float, float, float, float], spacing: float) -> list[tuple[float, float]]:
    west, south, east, north = bbox
    points = []
    row = 0
    lat = south
    while lat <= north:
        lon_step = spacing / (MILES_PER_DEG_LAT * max(math.cos(math.radians(lat)), 0.2))
        lon = west + (lon_step / 2 if row % 2 else 0.0)
        while lon <= east:
            if index.nearest_within(lon, lat) is not None:
                points.append((round(lat, 4), round(lon, 4)))
            lon += lon_step
        lat += spacing * math.sqrt(3) / 2 / MILES_PER_DEG_LAT
        row += 1
    return points


def corridor_grid(tracks: list[Track]) -> tuple[list[tuple[float, float]], float, float]:
    """Return ((lat, lon) points, spacing_mi, radius_mi)."""
    longest = max(t.total_mi for t in tracks)
    radius = corridor_radius(longest)
    skeleton = [p for t in tracks for p in t.sample_every(max(2.0, radius / 4))]
    index = SpatialIndex(skeleton, radius)

    pad_lat = radius / MILES_PER_DEG_LAT
    mid_lat = sum(lat for _, lat in skeleton) / len(skeleton)
    pad_lon = radius / (MILES_PER_DEG_LAT * max(math.cos(math.radians(mid_lat)), 0.2))
    bbox = (
        min(lon for lon, _ in skeleton) - pad_lon,
        min(lat for _, lat in skeleton) - pad_lat,
        max(lon for lon, _ in skeleton) + pad_lon,
        max(lat for _, lat in skeleton) + pad_lat,
    )

    # First guess from corridor area (length x width, +40% for diverging routes), then refine.
    spacing = max(5.0, math.sqrt(longest * 2 * radius * 1.4 / MAX_POINTS))
    points = _lattice(index, bbox, spacing)
    for _ in range(6):
        if len(points) <= MAX_POINTS:
            break
        spacing *= math.sqrt(len(points) / MAX_POINTS) * 1.03
        points = _lattice(index, bbox, spacing)
    return points, spacing, radius


def heatmap_payload(
    points: list[tuple[float, float]],
    series: list[HourlySeries],
    start_utc: datetime,
    departure_utc: datetime,
    load_weight_lb: float,
    spacing_mi: float,
    radius_mi: float,
) -> dict:
    hours = HEATMAP_HOURS + 2  # +0..+49 so any slider value in [0, 48] has a next hour to blend toward
    features = []
    for (lat, lon), s in zip(points, series):
        wind: list[Optional[float]] = []
        rain: list[Optional[float]] = []
        snow: list[Optional[float]] = []
        score: list[Optional[float]] = []
        for k in range(hours):
            sample = sample_at(s, start_utc + timedelta(hours=k))
            if sample.status == "unavailable":
                wind.append(None)
                rain.append(None)
                snow.append(None)
                score.append(None)
                continue
            wind.append(round(sample.wind_mph, 1))
            rain.append(round(sample.rain_inhr, 3))
            snow.append(round(sample.snow_inhr, 3))
            score.append(round(assess(sample.wind_mph, sample.rain_inhr, sample.snow_inhr, load_weight_lb).risk_score, 2))
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {"wind_mph": wind, "rain_inhr": rain, "snow_inhr": snow, "risk_score": score},
            }
        )
    return {
        "start_utc": start_utc.isoformat().replace("+00:00", "Z"),
        "hours": hours,
        "departure_offset_hours": round((departure_utc - start_utc).total_seconds() / 3600, 4),
        "spacing_miles": round(spacing_mi, 2),
        "corridor_radius_miles": round(radius_mi, 1),
        "points": {"type": "FeatureCollection", "features": features},
    }
