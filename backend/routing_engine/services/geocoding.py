"""Forward geocoding with Photon (OpenStreetMap data, no API key)."""

from __future__ import annotations

import hashlib
import re
from typing import Optional, TypedDict

from django.conf import settings
from django.core.cache import cache

from .http import NotFound, get_json

# Bias results toward the contiguous US without excluding other places.
_BIAS = {"lat": 39.5, "lon": -98.35, "zoom": 4, "location_bias_scale": 0.3}
_LATLON = re.compile(r"^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$")
_CACHE_TTL = 24 * 3600


class Place(TypedDict):
    label: str
    lat: float
    lon: float


def parse_latlon(text: str) -> Optional[Place]:
    """Parse '41.88, -87.63'. Returns None when the text is not a coordinate pair."""
    match = _LATLON.match(text or "")
    if not match:
        return None
    lat, lon = float(match.group(1)), float(match.group(2))
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return {"label": f"{lat:.5f}, {lon:.5f}", "lat": lat, "lon": lon}


def _label(props: dict) -> str:
    if props.get("housenumber") and props.get("street"):
        name = f"{props['housenumber']} {props['street']}"
    else:
        name = props.get("name") or props.get("street") or ""
    parts: list[str] = []
    for value in (name, props.get("city"), props.get("state"), (props.get("countrycode") or "").upper()):
        if value and value not in parts:
            parts.append(value)
    return ", ".join(parts)


def search(query: str, limit: int = 6) -> list[Place]:
    query = (query or "").strip()
    if len(query) < 2:
        return []
    coords = parse_latlon(query)
    if coords:
        return [coords]

    cache_key = "photon:" + hashlib.sha1(f"{limit}:{query.lower()}".encode()).hexdigest()
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    payload = get_json(
        "photon",
        settings.PHOTON_URL,
        params={"q": query, "limit": limit, "lang": "en", **_BIAS},
        timeout=8,
    )
    results: list[Place] = []
    seen: set[str] = set()
    for feature in payload.get("features", []):
        lon, lat = feature["geometry"]["coordinates"]
        label = _label(feature.get("properties", {}))
        if label in seen:
            continue
        seen.add(label)
        results.append({"label": label, "lat": round(lat, 6), "lon": round(lon, 6)})
    cache.set(cache_key, results, _CACHE_TTL)
    return results


def resolve(location: str | dict) -> Place:
    """Turn user input (free text, 'lat, lon', or {lat, lon, label}) into a Place."""
    if isinstance(location, dict):
        return {
            "label": location.get("label") or f"{location['lat']:.5f}, {location['lon']:.5f}",
            "lat": float(location["lat"]),
            "lon": float(location["lon"]),
        }
    coords = parse_latlon(location)
    if coords:
        return coords
    matches = search(location, limit=1)
    if not matches:
        raise NotFound(f"Could not find a location matching '{location}'")
    return matches[0]
