"""End-to-end trip analysis: routes -> checkpoints -> weather at ETA -> risk -> ranking -> heatmap."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

from .geo import sample_checkpoints, simplify
from .geocoding import resolve
from .heatmap import HEATMAP_HOURS, corridor_grid, heatmap_payload
from .ranking import advisory, rank_routes, route_metrics
from .risk import assess, rules_payload
from .routing import RouteOption, build_routes
from .weather import WeatherSample, fetch_hourly, forecast_window, sample_at

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AnalysisRequest:
    origin: str | dict
    destination: str | dict
    departure_utc: datetime
    load_weight_lb: float
    checkpoint_interval_miles: int
    forecasts: Optional[dict] = None  # Open-Meteo responses relayed by the browser (see weather.py)


def _iso(t: datetime) -> str:
    return t.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _geometry(option: RouteOption) -> tuple[dict, list[int]]:
    """Simplified LineString for display plus elapsed seconds at each kept vertex."""
    track = option.track
    keep = simplify(track.coords)
    coords = [[round(track.coords[i][0], 5), round(track.coords[i][1], 5)] for i in keep]
    elapsed = [round(track.cum_s[i]) for i in keep]
    return {"type": "LineString", "coordinates": coords}, elapsed


def analyze(req: AnalysisRequest) -> dict:
    origin = resolve(req.origin)
    destination = resolve(req.destination)
    options, notice = build_routes(origin, destination)
    departure = req.departure_utc.astimezone(timezone.utc).replace(microsecond=0)

    checkpoint_sets = [sample_checkpoints(o.track, req.checkpoint_interval_miles, departure) for o in options]
    grid_points, spacing, radius = corridor_grid([o.track for o in options])

    start, end = forecast_window(departure, max(o.track.total_s for o in options), HEATMAP_HOURS)
    checkpoint_points = [(cp["lat"], cp["lon"]) for cps in checkpoint_sets for cp in cps]
    # One batched fetch for checkpoints and grid so shared cells are requested once.
    series = fetch_hourly(checkpoint_points + grid_points, start, end, relayed=req.forecasts)
    checkpoint_series, grid_series = series[: len(checkpoint_points)], series[len(checkpoint_points) :]

    routes = []
    cursor = 0
    for i, (option, checkpoints) in enumerate(zip(options, checkpoint_sets)):
        for cp in checkpoints:
            eta = datetime.fromisoformat(cp["eta_utc"].replace("Z", "+00:00"))
            sample = sample_at(checkpoint_series[cursor], eta) if checkpoint_series[cursor] else WeatherSample.unavailable()
            cursor += 1
            cp["weather"] = sample.to_dict()
            cp["weather_status"] = sample.status
            cp["risk"] = (
                None
                if sample.status == "unavailable"
                else assess(sample.wind_mph, sample.rain_inhr, sample.snow_inhr, req.load_weight_lb).to_dict()
            )

        geometry, elapsed = _geometry(option)
        route = {
            "id": f"route-{i + 1}",
            "name": option.name,
            "source": option.source,
            "distance_miles": round(option.distance_mi, 1),
            "duration_seconds": round(option.duration_s),
            "arrival_utc": _iso(departure + timedelta(seconds=option.duration_s)),
            "highway_segments": option.highway_segments,
            "itinerary": option.itinerary,
            "geometry": geometry,
            "geometry_elapsed_seconds": elapsed,
            "checkpoints": checkpoints,
        }
        route["metrics"] = route_metrics(checkpoints, option.distance_mi)
        routes.append(route)

    ranked = rank_routes(routes)
    return {
        "query": {
            "origin": origin,
            "destination": destination,
            "departure_utc": _iso(departure),
            "load_weight_lb": req.load_weight_lb,
            "checkpoint_interval_miles": req.checkpoint_interval_miles,
        },
        "routes": ranked,
        "recommended_route_id": ranked[0]["id"],
        "advisory": advisory(ranked),
        "notice": notice,
        "heatmap": heatmap_payload(grid_points, grid_series, start, departure, req.load_weight_lb, spacing, radius),
        "rules": rules_payload(),
        "generated_at": _iso(datetime.now(timezone.utc)),
    }
