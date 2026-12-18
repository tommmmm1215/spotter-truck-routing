"""Forward geocoding: Photon first, Open-Meteo's geocoder as the fallback.

Photon (OpenStreetMap, no key) handles addresses and partial names well, but it
refuses connections from some cloud hosts (Render's free tier among them).
Open-Meteo's geocoder only knows populated places, which is enough for city-to-city
routing, and it is reachable wherever the forecast API is. When Photon fails it is
skipped for a few minutes so every keystroke doesn't pay for its retries.
"""

from __future__ import annotations

import hashlib
import re
from typing import Optional, TypedDict

from django.conf import settings
from django.core.cache import cache

from .http import NotFound, UpstreamError, get_json

# Bias results toward the contiguous US without excluding other places.
_BIAS = {"lat": 39.5, "lon": -98.35, "zoom": 4, "location_bias_scale": 0.3}
_LATLON = re.compile(r"^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$")
_CACHE_TTL = 24 * 3600
PHOTON_DOWN_KEY = "geocoding:photon_down"
PHOTON_DOWN_TTL = 5 * 60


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

    cache_key = "geocode:" + hashlib.sha1(f"{limit}:{query.lower()}".encode()).hexdigest()
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    results: Optional[list[Place]] = None
    if not cache.get(PHOTON_DOWN_KEY):
        try:
            results = photon_search(query, limit)
        except UpstreamError:
            cache.set(PHOTON_DOWN_KEY, True, PHOTON_DOWN_TTL)
    if results is None:
        results = open_meteo_search(query, limit)
    cache.set(cache_key, results, _CACHE_TTL)
    return results


def _dedupe(places: list[Place]) -> list[Place]:
    seen: set[str] = set()
    out: list[Place] = []
    for place in places:
        if place["label"] and place["label"] not in seen:
            seen.add(place["label"])
            out.append(place)
    return out


def photon_search(query: str, limit: int) -> list[Place]:
    payload = get_json(
        "photon",
        settings.PHOTON_URL,
        params={"q": query, "limit": limit, "lang": "en", **_BIAS},
        timeout=8,
    )
    places: list[Place] = []
    for feature in payload.get("features", []):
        lon, lat = feature["geometry"]["coordinates"]
        places.append({"label": _label(feature.get("properties", {})), "lat": round(lat, 6), "lon": round(lon, 6)})
    return _dedupe(places)


def open_meteo_search(query: str, limit: int) -> list[Place]:
    """Place-name search. Text after the first comma ("Denver, CO") only narrows the
    match, so it is dropped from the query; the service ranks by population."""
    name = query.split(",")[0].strip()
    if len(name) < 2:
        return []
    payload = get_json(
        "open_meteo_geocoding",
        settings.OPEN_METEO_GEOCODING_URL,
        params={"name": name, "count": limit, "language": "en", "format": "json"},
        timeout=8,
    )
    places: list[Place] = []
    for r in payload.get("results") or []:
        parts: list[str] = []
        for value in (r.get("name"), r.get("admin1"), r.get("country_code")):
            if value and value not in parts:
                parts.append(value)
        places.append({"label": ", ".join(parts), "lat": round(r["latitude"], 6), "lon": round(r["longitude"], 6)})
    return _dedupe(places)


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
