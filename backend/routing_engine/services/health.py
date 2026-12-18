"""Live reachability checks for the three upstream services."""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Callable

from django.conf import settings
from django.core.cache import cache

from .http import UpstreamError, get_json

CACHE_KEY = "health:v1"
CACHE_TTL = 30


def _osrm() -> None:
    get_json("osrm", f"{settings.OSRM_URL}/route/v1/driving/-87.6298,41.8781;-87.6500,41.8500", {"overview": "false"}, timeout=5)


def _open_meteo() -> None:
    params = {"latitude": 41.88, "longitude": -87.63, "hourly": "wind_speed_10m", "forecast_hours": 1}
    if settings.OPEN_METEO_API_KEY:
        params["apikey"] = settings.OPEN_METEO_API_KEY
    get_json("open_meteo", settings.OPEN_METEO_URL, params, timeout=5)


def _photon() -> None:
    get_json("photon", settings.PHOTON_URL, {"q": "Chicago", "limit": 1}, timeout=5)


CHECKS: dict[str, Callable[[], None]] = {"osrm": _osrm, "open_meteo": _open_meteo, "photon": _photon}


def _run(check: Callable[[], None]) -> dict:
    started = time.perf_counter()
    try:
        check()
        status, detail = "ok", None
    except UpstreamError as exc:
        status, detail = "down", str(exc.detail)
    return {"status": status, "latency_ms": round((time.perf_counter() - started) * 1000), "detail": detail}


def check_all(use_cache: bool = True) -> dict:
    if use_cache and (cached := cache.get(CACHE_KEY)):
        return cached
    with ThreadPoolExecutor(max_workers=len(CHECKS)) as pool:
        results = dict(zip(CHECKS, pool.map(_run, CHECKS.values())))
    up = sum(r["status"] == "ok" for r in results.values())
    overall = "ok" if up == len(results) else "down" if up == 0 else "degraded"
    payload = {
        "status": overall,
        "services": results,
        "checked_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    cache.set(CACHE_KEY, payload, CACHE_TTL)
    return payload
