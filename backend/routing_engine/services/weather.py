"""Hourly forecasts from Open-Meteo, batched, cached and sampled at an exact time.

Time semantics (Open-Meteo docs):
* `wind_speed_10m`, `wind_gusts_10m`, `temperature_2m` are instantaneous values at
  the timestamp, so a value at 10:40 is linearly interpolated between 10:00 and 11:00.
* `rain`, `showers`, `snowfall` are sums over the *preceding* hour, so the value
  stamped 11:00 is the accumulation during 10:00-11:00. An hourly sum is already a
  rate in in/hr, and a truck at 10:40 is inside the 10:00-11:00 bucket.

Missing values are never replaced by zero. A gap of up to two hours is filled from the
nearest valid neighbours (`interpolated`); anything else is `unavailable`.

Browser relay: Open-Meteo refuses some shared cloud IPs (Render's free tier among them).
When the server cannot fetch, it answers 503 `forecasts_required` with the exact requests to
make; the browser sends them to Open-Meteo itself and posts the raw responses back. They go
through the same parsing, unit checks and sampling as a server-side fetch.
"""

from __future__ import annotations

import logging
import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional, Sequence

from django.conf import settings
from django.core.cache import cache

from rest_framework import status as http_status

from .http import UpstreamError, get_json
from .units import UnitError, convert_series, converter_for

logger = logging.getLogger(__name__)

HOURLY_VARIABLES = (
    "wind_speed_10m",
    "wind_gusts_10m",
    "rain",
    "showers",
    "snowfall",
    "temperature_2m",
    "weather_code",
)
CHUNK_SIZE = 100  # locations per request; keeps URLs well under common limits
MAX_WORKERS = 4
CACHE_TTL = 12 * 60
MAX_FILL_GAP_HOURS = 2
# Points are snapped to a grid before fetching so nearby checkpoints share one forecast.
# The grid coarsens when a request would exceed this many distinct locations.
MAX_LOCATIONS = 450
DOWN_KEY = "open_meteo:down"
DOWN_TTL = 5 * 60

Status = Literal["ok", "interpolated", "unavailable"]
Series = list[Optional[float]]


@dataclass
class HourlySeries:
    start: datetime  # UTC, on the hour; index k is start + k hours
    wind: Series
    gust: Series
    rain: Series  # rain + showers, inches over the preceding hour
    snow: Series  # snowfall, inches over the preceding hour
    temp: Series
    code: Series


@dataclass(frozen=True)
class WeatherSample:
    wind_mph: Optional[float]
    gust_mph: Optional[float]
    rain_inhr: Optional[float]
    snow_inhr: Optional[float]
    temperature_f: Optional[float]
    weather_code: Optional[int]
    status: Status

    @classmethod
    def unavailable(cls) -> "WeatherSample":
        return cls(None, None, None, None, None, None, "unavailable")

    def to_dict(self) -> dict:
        return {
            "wind_mph": _round(self.wind_mph, 1),
            "gust_mph": _round(self.gust_mph, 1),
            "rain_inhr": _round(self.rain_inhr, 3),
            "snow_inhr": _round(self.snow_inhr, 3),
            "temperature_f": _round(self.temperature_f, 0),
            "weather_code": self.weather_code,
            "weather_status": self.status,
        }


def _round(value: Optional[float], digits: int) -> Optional[float]:
    return None if value is None else round(value, digits)


def floor_hour(t: datetime) -> datetime:
    return t.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)


# --------------------------------------------------------------------------- sampling


def _value(series: Series, k: int) -> tuple[Optional[float], bool]:
    """Value at index k, or a gap-filled value. Returns (value, was_filled)."""
    if 0 <= k < len(series) and series[k] is not None:
        return series[k], False
    left = right = None
    for d in range(1, MAX_FILL_GAP_HOURS + 1):
        if left is None and 0 <= k - d < len(series) and series[k - d] is not None:
            left = (k - d, series[k - d])
        if right is None and 0 <= k + d < len(series) and series[k + d] is not None:
            right = (k + d, series[k + d])
    if left and right:
        (k0, v0), (k1, v1) = left, right
        return v0 + (v1 - v0) * (k - k0) / (k1 - k0), True
    if left or right:
        return (left or right)[1], True
    return None, False


def sample_at(series: HourlySeries, t: datetime) -> WeatherSample:
    """Weather a vehicle experiences at instant `t`."""
    pos = (t.astimezone(timezone.utc) - series.start).total_seconds() / 3600.0
    k = math.floor(pos)
    f = pos - k

    def instant(values: Series) -> tuple[Optional[float], bool]:
        v0, filled0 = _value(values, k)
        v1, filled1 = _value(values, k + 1)
        if v0 is not None and v1 is not None:
            return v0 + (v1 - v0) * f, filled0 or filled1
        if v0 is None and v1 is None:
            return None, False
        return (v0 if v0 is not None else v1), True  # only one side of the hour is known

    wind, wind_filled = instant(series.wind)
    rain, rain_filled = _value(series.rain, k + 1)
    snow, snow_filled = _value(series.snow, k + 1)
    if wind is None or rain is None or snow is None:
        return WeatherSample.unavailable()

    # Gusts, temperature and weather code are informational and do not affect the status.
    gust, _ = instant(series.gust)
    temp, _ = instant(series.temp)
    code_value, _ = _value(series.code, k + 1)
    return WeatherSample(
        wind_mph=wind,
        gust_mph=gust,
        rain_inhr=round(rain, 3),
        snow_inhr=round(snow, 3),
        temperature_f=temp,
        weather_code=None if code_value is None else int(code_value),
        status="interpolated" if (wind_filled or rain_filled or snow_filled) else "ok",
    )


# --------------------------------------------------------------------------- fetching


def _parse_location(payload: dict, start: datetime) -> HourlySeries:
    if payload.get("error"):
        raise UpstreamError("open_meteo", f"Open-Meteo error: {payload.get('reason')}")
    hourly = payload["hourly"]
    units = payload.get("hourly_units", {})
    first = datetime.fromisoformat(hourly["time"][0]).replace(tzinfo=timezone.utc)
    if first != start:
        raise UpstreamError("open_meteo", f"Open-Meteo returned data from {first}, expected {start}")
    try:
        conv = {name: converter_for(name, units.get(name, "")) for name in HOURLY_VARIABLES[:5]}
    except UnitError as exc:
        raise UpstreamError("open_meteo", str(exc)) from exc

    rain = convert_series(hourly.get("rain", []), conv["rain"])
    showers = convert_series(hourly.get("showers", []), conv["showers"])
    liquid: Series = []
    for r, s in zip(rain, showers):
        liquid.append(None if r is None and s is None else round((r or 0.0) + (s or 0.0), 3))
    return HourlySeries(
        start=start,
        wind=convert_series(hourly.get("wind_speed_10m", []), conv["wind_speed_10m"]),
        gust=convert_series(hourly.get("wind_gusts_10m", []), conv["wind_gusts_10m"]),
        rain=liquid,
        snow=[None if v is None else round(v, 3) for v in convert_series(hourly.get("snowfall", []), conv["snowfall"])],
        temp=list(hourly.get("temperature_2m", [])),
        code=list(hourly.get("weather_code", [])),
    )


class ForecastsRequired(UpstreamError):
    """The server could not reach Open-Meteo; the client may fetch these requests and resend."""

    status_code = http_status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "forecasts_required"

    def __init__(self, cells: Sequence[tuple[float, float]], start: datetime, end: datetime, reason: str):
        super().__init__("open_meteo", f"The server cannot reach Open-Meteo ({reason}). Fetch the forecasts and resend.")
        chunks = [cells[i : i + CHUNK_SIZE] for i in range(0, len(cells), CHUNK_SIZE)]
        self.forecast_request = {
            "url": settings.OPEN_METEO_URL,
            "chunks": [{"cells": [list(c) for c in chunk], "params": chunk_params(chunk, start, end)} for chunk in chunks],
        }


def chunk_params(cells: Sequence[tuple[float, float]], start: datetime, end: datetime) -> dict:
    return {
        "latitude": ",".join(f"{lat:.3f}" for lat, _ in cells),
        "longitude": ",".join(f"{lon:.3f}" for _, lon in cells),
        "hourly": ",".join(HOURLY_VARIABLES),
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "temperature_unit": "fahrenheit",
        "timezone": "GMT",
        "start_hour": start.strftime("%Y-%m-%dT%H:%M"),
        "end_hour": end.strftime("%Y-%m-%dT%H:%M"),
    }


def _fetch_chunk(cells: Sequence[tuple[float, float]], start: datetime, end: datetime) -> list[HourlySeries]:
    params = chunk_params(cells, start, end)
    url = settings.OPEN_METEO_URL
    if settings.OPEN_METEO_API_KEY:
        params["apikey"] = settings.OPEN_METEO_API_KEY
    payload = get_json("open_meteo", url, params=params, timeout=20)
    locations = payload if isinstance(payload, list) else [payload]
    if len(locations) != len(cells):
        raise UpstreamError("open_meteo", "Open-Meteo returned a different number of locations than requested")
    return [_parse_location(item, start) for item in locations]


def snap(points: Sequence[tuple[float, float]]) -> tuple[list[tuple[float, float]], float]:
    """Snap (lat, lon) points to the finest grid that keeps distinct cells <= MAX_LOCATIONS."""
    resolution = 0.05
    while True:
        cells = [(round(lat / resolution) * resolution, round(lon / resolution) * resolution) for lat, lon in points]
        if len(set(cells)) <= MAX_LOCATIONS or resolution >= 0.8:
            return [(round(a, 3), round(b, 3)) for a, b in cells], resolution
        resolution *= 2


def _parse_relayed(relayed: dict, start: datetime) -> dict[tuple[float, float], HourlySeries]:
    """Forecasts the browser fetched: {"cells": [[lat, lon], ...], "locations": [<Open-Meteo location>, ...]}."""
    cells, locations = relayed.get("cells"), relayed.get("locations")
    if not isinstance(cells, list) or not isinstance(locations, list) or len(cells) != len(locations):
        raise UpstreamError("open_meteo", "Relayed forecasts must pair each cell with one location", status_code=400)
    try:
        return {(round(float(c[0]), 3), round(float(c[1]), 3)): _parse_location(loc, start) for c, loc in zip(cells, locations)}
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise UpstreamError("open_meteo", f"Relayed forecast is malformed: {exc}", status_code=400) from exc


def fetch_hourly(
    points: Sequence[tuple[float, float]], start: datetime, end: datetime, relayed: Optional[dict] = None
) -> list[HourlySeries]:
    """Hourly series for each (lat, lon) point, covering [start, end] UTC (inclusive)."""
    if not points:
        return []
    cells, _ = snap(points)
    window = f"{start:%Y%m%d%H}-{end:%Y%m%d%H}"
    by_cell: dict[tuple[float, float], HourlySeries] = _parse_relayed(relayed, start) if relayed else {}
    missing: list[tuple[float, float]] = []
    for cell in dict.fromkeys(cells):
        if cell in by_cell:
            continue
        hit = cache.get(f"om:{cell[0]:.3f},{cell[1]:.3f}:{window}")
        if hit is not None:
            by_cell[cell] = hit
        else:
            missing.append(cell)

    # The browser relay needs every cell, not only this process's cache misses:
    # the retry may land on another worker with a different cache.
    relay_possible = not relayed and not settings.OPEN_METEO_API_KEY
    if missing and relay_possible and cache.get(DOWN_KEY):
        raise ForecastsRequired(list(dict.fromkeys(cells)), start, end, cache.get(DOWN_KEY))

    chunks = [missing[i : i + CHUNK_SIZE] for i in range(0, len(missing), CHUNK_SIZE)]
    if chunks:
        logger.info("Open-Meteo: %d locations in %d request(s)", len(missing), len(chunks))
        try:
            with ThreadPoolExecutor(max_workers=min(MAX_WORKERS, len(chunks))) as pool:
                for chunk, results in zip(chunks, pool.map(lambda c: _fetch_chunk(c, start, end), chunks)):
                    for cell, series in zip(chunk, results):
                        by_cell[cell] = series
        except UpstreamError as exc:
            if not relay_possible:
                raise
            cache.set(DOWN_KEY, str(exc.detail), DOWN_TTL)
            raise ForecastsRequired(list(dict.fromkeys(cells)), start, end, str(exc.detail)) from exc

    for cell, series in by_cell.items():
        cache.set(f"om:{cell[0]:.3f},{cell[1]:.3f}:{window}", series, CACHE_TTL)

    return [by_cell[cell] for cell in cells]


def forecast_window(departure_utc: datetime, longest_drive_s: float, heatmap_hours: int) -> tuple[datetime, datetime]:
    """[start, end] covering departure .. max(arrival, departure + heatmap_hours), plus one bucket."""
    start = floor_hour(departure_utc)
    arrival = departure_utc + timedelta(seconds=longest_drive_s)
    hours_needed = max(math.ceil((arrival - start).total_seconds() / 3600), heatmap_hours + 1)
    # +1 because precipitation for hour k lives at index k + 1.
    return start, start + timedelta(hours=hours_needed + 1)
