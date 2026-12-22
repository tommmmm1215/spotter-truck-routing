"""Three route options from OSRM.

1. Ask OSRM for its own alternatives (`alternatives=3`; `alternatives=true`
   caps the result at a single alternative).
2. If fewer than three distinct routes come back, force detours through
   deterministic waypoints placed perpendicular to the base route, then drop
   any candidate that overlaps an existing option too much.
3. If the road network still cannot provide three distinct routes, return
   what exists and say so (`notice`) instead of inventing geometry.
"""

from __future__ import annotations

import logging
import math
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Literal, Optional

from django.conf import settings
from django.core.cache import cache

from .geo import MILES_PER_DEG_LAT, SpatialIndex, Track, remove_backtracks
from .geocoding import Place
from .http import NotFound, UpstreamError, get_json
from .units import meters_to_miles

logger = logging.getLogger(__name__)

TARGET_ROUTES = 3
MAX_DETOUR_RATIO = 1.6  # a generated detour may take at most 60% longer than the fastest route
OVERLAP_DUPLICATE = 0.85  # share of a route lying within OVERLAP_RADIUS_MI of another
OVERLAP_RADIUS_MI = 1.0
ROUTE_CACHE_TTL = 30 * 60

Source = Literal["osrm", "osrm_alternative", "lateral_waypoint"]


@dataclass
class RouteOption:
    track: Track
    distance_m: float
    duration_s: float
    highway_segments: list[dict]
    source: Source
    via: Optional[tuple[float, float]] = None
    itinerary: list[dict] = field(default_factory=list)
    _index: Optional[SpatialIndex] = field(default=None, repr=False, compare=False)

    @property
    def distance_mi(self) -> float:
        return meters_to_miles(self.distance_m)

    def index(self) -> SpatialIndex:
        if self._index is None:
            self._index = SpatialIndex(self.track.sample_every(0.5), OVERLAP_RADIUS_MI)
        return self._index

    @property
    def name(self) -> str:
        longest = sorted(self.highway_segments, key=lambda seg: seg["miles"], reverse=True)[:2]
        names = [seg["name"] for seg in self.highway_segments if seg in longest]  # keep driving order
        return f"via {' / '.join(names)}" if names else "Local roads"


# --------------------------------------------------------------------------- OSRM


def _query(points: list[tuple[float, float]], alternatives: int) -> list[dict]:
    path = ";".join(f"{lon:.6f},{lat:.6f}" for lon, lat in points)
    payload = get_json(
        "osrm",
        f"{settings.OSRM_URL}/route/v1/driving/{path}",
        params={
            "alternatives": str(alternatives) if alternatives else "false",
            "overview": "full",
            "geometries": "geojson",
            "steps": "true",
            "annotations": "distance,duration",
        },
        timeout=25,
        allow_client_errors=True,
    )
    code = payload.get("code")
    if code == "Ok":
        return payload.get("routes", [])
    if code in ("NoRoute", "NoSegment"):
        return []
    raise UpstreamError("osrm", f"OSRM error {code}: {payload.get('message', 'unknown')}")


# "I 80", "I 80 Expr", "US 6;US 34" -> "I-80" / "US-6"
_REF = re.compile(r"^([A-Z]{1,3})[\s-]*(\d+[A-Z]?)\b")


def _road_label(step: dict) -> str:
    ref = (step.get("ref") or "").split(";")[0].strip()
    if ref:
        match = _REF.match(ref)
        return f"{match.group(1)}-{match.group(2)}" if match else ref
    return (step.get("name") or "").strip()


def highway_segments(route: dict, limit: int = 4) -> list[dict]:
    """Roads carrying the most miles (each >= 2% of the route), listed in driving order."""
    miles: dict[str, float] = {}
    for leg in route.get("legs", []):
        for step in leg.get("steps", []):
            label = _road_label(step)
            if label:
                miles[label] = miles.get(label, 0.0) + meters_to_miles(float(step.get("distance", 0.0)))
    floor = max(1.0, 0.02 * meters_to_miles(float(route.get("distance", 0.0))))
    top = sorted((name for name in miles if miles[name] >= floor), key=miles.__getitem__, reverse=True)[:limit]
    order = list(miles)  # dicts keep first-seen (driving) order
    return [{"name": name, "miles": round(miles[name], 1)} for name in sorted(top, key=order.index)]


def itinerary(route: dict, track: Track) -> list[dict]:
    """The drive road by road: consecutive steps on one road merged, short links absorbed.

    Steps are placed by finding where each one starts on the track rather than by adding up
    step distances, because `remove_backtracks` may have cut part of what the steps describe.
    """
    position = {(round(lon * 1e5), round(lat * 1e5)): i for i, (lon, lat) in enumerate(track.coords)}
    starts: list[tuple[int, str]] = []
    for leg in route.get("legs", []):
        for step in leg.get("steps", []):
            location = (step.get("maneuver") or {}).get("location")
            if not location or not step.get("distance"):
                continue
            i = position.get((round(location[0] * 1e5), round(location[1] * 1e5)))
            if i is None or (starts and i < starts[-1][0]):
                continue
            if starts and starts[-1][0] == i:
                starts.pop()  # a cut spur left two steps at the same junction; the later one drives on
            starts.append((i, _road_label(step)))
    if not starts:
        return []

    shortest = max(1.0, 0.01 * track.total_mi)
    bounds = [0] + [i for i, _ in starts[1:]] + [len(track.coords) - 1]
    merged: list[list] = []  # [road, first vertex, last vertex]
    for (_, road), first, last in zip(starts, bounds, bounds[1:]):
        too_short = track.cum_mi[last] - track.cum_mi[first] < shortest
        if merged and (too_short or merged[-1][0] == road):
            merged[-1][2] = last
        elif merged and track.cum_mi[merged[-1][2]] - track.cum_mi[merged[-1][1]] < shortest:
            merged[-1] = [road, merged[-1][1], last]  # only the first stretch can still be this short
        else:
            merged.append([road, first, last])
    return [
        {
            "road": road or "Local roads",
            "start_mile": round(track.cum_mi[first], 1),
            "end_mile": round(track.cum_mi[last], 1),
            "start_seconds": round(track.cum_s[first]),
            "end_seconds": round(track.cum_s[last]),
        }
        for road, first, last in merged
    ]


def _parse(route: dict, source: Source, via: Optional[tuple[float, float]] = None) -> Optional[RouteOption]:
    coords = route["geometry"]["coordinates"]
    seg_d: list[float] = []
    seg_t: list[float] = []
    for leg in route.get("legs", []):
        annotation = leg.get("annotation") or {}
        seg_d.extend(annotation.get("distance", []))
        seg_t.extend(annotation.get("duration", []))

    if len(seg_d) == len(coords) - 1 and len(seg_t) == len(coords) - 1:
        if via is not None:
            coords, seg_d, seg_t = remove_backtracks(coords, seg_d, seg_t)
        if len(coords) < 2:
            return None
        track = Track.build(coords, segment_seconds=seg_t)
        distance_m, duration_s = sum(seg_d), sum(seg_t)
    else:  # annotations missing: fall back to proportional time along the geometry
        track = Track.build(coords, total_seconds=route["duration"])
        distance_m, duration_s = float(route["distance"]), float(route["duration"])

    return RouteOption(
        track=track,
        distance_m=distance_m,
        duration_s=duration_s,
        highway_segments=highway_segments(route),
        source=source,
        via=via,
        itinerary=itinerary(route, track),
    )


# --------------------------------------------------------------------------- distinctness


def overlap(a: RouteOption, b: RouteOption) -> float:
    """Share of route `a` (sampled every 2 mi) lying within 1 mi of route `b`."""
    samples = a.track.sample_every(2.0)
    index = b.index()
    near = sum(1 for lon, lat in samples if index.nearest_within(lon, lat) is not None)
    return near / len(samples)


def is_duplicate(candidate: RouteOption, existing: list[RouteOption]) -> bool:
    for other in existing:
        shared = max(overlap(candidate, other), overlap(other, candidate))
        same_length = abs(candidate.distance_m - other.distance_m) <= 0.005 * other.distance_m
        if shared >= OVERLAP_DUPLICATE or (same_length and shared >= 0.6):
            return True
    return False


# --------------------------------------------------------------------------- lateral waypoints


def lateral_waypoints(base: Track) -> list[tuple[float, float]]:
    """Deterministic detour waypoints, perpendicular to the base route.

    Ordered from the most natural detour (midpoint, small offset) to the most
    aggressive, alternating sides, so results are reproducible.
    """
    length = base.total_mi
    small = min(max(0.12 * length, 12.0), 90.0)
    large = min(max(0.25 * length, 25.0), 180.0)
    half_span = max(0.05 * length, 3.0)
    plan = [(0.5, small), (0.5, large), (0.35, small), (0.65, small)]
    waypoints = []
    for fraction, offset in plan:
        mile = fraction * length
        lon0, lat0, _ = base.locate(mile - half_span)
        lon1, lat1, _ = base.locate(mile + half_span)
        lon_m, lat_m, _ = base.locate(mile)
        miles_per_deg_lon = MILES_PER_DEG_LAT * math.cos(math.radians(lat_m))
        dx, dy = (lon1 - lon0) * miles_per_deg_lon, (lat1 - lat0) * MILES_PER_DEG_LAT
        norm = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / norm, dx / norm  # left-hand normal
        for side in (1, -1):
            waypoints.append(
                (
                    lon_m + side * offset * nx / miles_per_deg_lon,
                    max(-85.0, min(85.0, lat_m + side * offset * ny / MILES_PER_DEG_LAT)),
                )
            )
    return waypoints


def _detour(origin: Place, destination: Place, via: tuple[float, float]) -> Optional[RouteOption]:
    try:
        routes = _query([(origin["lon"], origin["lat"]), via, (destination["lon"], destination["lat"])], 0)
    except UpstreamError as exc:
        logger.info("Detour via %s failed: %s", via, exc.detail)
        return None
    return _parse(routes[0], "lateral_waypoint", via) if routes else None


# --------------------------------------------------------------------------- public API


def build_routes(origin: Place, destination: Place) -> tuple[list[RouteOption], Optional[str]]:
    """Return up to three distinct routes and a notice when fewer than three exist."""
    cache_key = "routes:{:.5f},{:.5f}:{:.5f},{:.5f}".format(
        origin["lat"], origin["lon"], destination["lat"], destination["lon"]
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    raw = _query([(origin["lon"], origin["lat"]), (destination["lon"], destination["lat"])], TARGET_ROUTES)
    if not raw:
        raise NotFound(f"No drivable route between {origin['label']} and {destination['label']}")

    options: list[RouteOption] = []
    for i, route in enumerate(raw):
        option = _parse(route, "osrm" if i == 0 else "osrm_alternative")
        if option and not is_duplicate(option, options):
            options.append(option)

    if len(options) < TARGET_ROUTES:
        base = options[0]
        waypoints = lateral_waypoints(base.track)
        # Two at a time (both sides of one waypoint pair) keeps us polite to the public OSRM server.
        with ThreadPoolExecutor(max_workers=2) as pool:
            for i in range(0, len(waypoints), 2):
                if len(options) >= TARGET_ROUTES:
                    break
                pair = list(pool.map(lambda via: _detour(origin, destination, via), waypoints[i : i + 2]))
                for candidate in pair:
                    if len(options) >= TARGET_ROUTES or candidate is None:
                        continue
                    if candidate.duration_s > MAX_DETOUR_RATIO * base.duration_s:
                        continue
                    if not is_duplicate(candidate, options):
                        options.append(candidate)

    notice = None
    if len(options) < TARGET_ROUTES:
        notice = (
            f"Only {len(options)} distinct route{'s' if len(options) != 1 else ''} exist between these points "
            "on the road network; no synthetic routes were added."
        )
    result = (options, notice)
    cache.set(cache_key, result, ROUTE_CACHE_TTL)
    return result
