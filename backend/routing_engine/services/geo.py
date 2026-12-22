"""Geometry helpers: Haversine, route tracks, checkpoint sampling, simplification."""

from __future__ import annotations

import math
from bisect import bisect_left
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional, Sequence

EARTH_RADIUS_MI = 3958.7613
MILES_PER_DEG_LAT = 69.0

LonLat = tuple[float, float]


def haversine_mi(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = phi2 - phi1
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(min(1.0, math.sqrt(a)))


@dataclass
class Track:
    """A route polyline with cumulative distance (Haversine miles) and drive time.

    `cum_s[i]` is the elapsed driving time at vertex i, taken from OSRM's
    per-segment duration annotations when available, otherwise distributed
    proportionally to distance over the route's total duration.
    """

    coords: list[LonLat]
    cum_mi: list[float]
    cum_s: list[float]

    @classmethod
    def build(
        cls,
        coords: Sequence[Sequence[float]],
        segment_seconds: Optional[Sequence[float]] = None,
        total_seconds: Optional[float] = None,
    ) -> "Track":
        if len(coords) < 2:
            raise ValueError("A track needs at least two coordinates")
        pts = [(float(c[0]), float(c[1])) for c in coords]
        cum_mi = [0.0]
        for (lon1, lat1), (lon2, lat2) in zip(pts, pts[1:]):
            cum_mi.append(cum_mi[-1] + haversine_mi(lat1, lon1, lat2, lon2))

        if segment_seconds is not None and len(segment_seconds) == len(pts) - 1:
            cum_s = [0.0]
            for seconds in segment_seconds:
                cum_s.append(cum_s[-1] + max(0.0, float(seconds)))
        else:
            total = float(total_seconds or 0.0)
            length = cum_mi[-1] or 1.0
            cum_s = [total * m / length for m in cum_mi]
        return cls(coords=pts, cum_mi=cum_mi, cum_s=cum_s)

    @property
    def total_mi(self) -> float:
        return self.cum_mi[-1]

    @property
    def total_s(self) -> float:
        return self.cum_s[-1]

    def locate(self, mile: float) -> tuple[float, float, float]:
        """Return (lon, lat, elapsed_seconds) at `mile` along the track (linear interpolation)."""
        mile = min(max(mile, 0.0), self.total_mi)
        i = bisect_left(self.cum_mi, mile)
        if i == 0:
            lon, lat = self.coords[0]
            return lon, lat, self.cum_s[0]
        m0, m1 = self.cum_mi[i - 1], self.cum_mi[i]
        f = (mile - m0) / (m1 - m0) if m1 > m0 else 0.0
        (lon0, lat0), (lon1, lat1) = self.coords[i - 1], self.coords[i]
        return (
            lon0 + (lon1 - lon0) * f,
            lat0 + (lat1 - lat0) * f,
            self.cum_s[i - 1] + (self.cum_s[i] - self.cum_s[i - 1]) * f,
        )

    def sample_every(self, step_mi: float) -> list[LonLat]:
        """Points every `step_mi` miles, including both ends."""
        n = max(1, int(math.ceil(self.total_mi / step_mi)))
        return [self.locate(self.total_mi * k / n)[:2] for k in range(n + 1)]


def checkpoint_mileposts(total_mi: float, interval_mi: float) -> list[float]:
    """MP 0, every `interval_mi`, and the destination (never duplicated)."""
    posts = [0.0]
    mp = float(interval_mi)
    while mp < total_mi - 1e-6:
        posts.append(mp)
        mp += interval_mi
    if total_mi > 1e-6:
        posts.append(total_mi)
    return posts


def sample_checkpoints(track: Track, interval_mi: int, departure_utc: datetime) -> list[dict]:
    """Checkpoints with ETA = departure + elapsed drive time at the milepost."""
    if departure_utc.tzinfo is None:
        raise ValueError("departure_utc must be timezone-aware")
    departure_utc = departure_utc.astimezone(timezone.utc).replace(microsecond=0)
    posts = checkpoint_mileposts(track.total_mi, interval_mi)
    checkpoints = []
    for index, mp in enumerate(posts):
        lon, lat, elapsed = track.locate(mp)
        elapsed = round(elapsed)
        checkpoints.append(
            {
                "index": index,
                "milepost": round(mp, 2),
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "elapsed_seconds": elapsed,
                "eta_utc": (departure_utc + timedelta(seconds=elapsed)).isoformat().replace("+00:00", "Z"),
                "kind": "origin" if index == 0 else "destination" if index == len(posts) - 1 else "checkpoint",
            }
        )
    return checkpoints


def remove_backtracks(
    coords: Sequence[Sequence[float]], seg_distance: Sequence[float], seg_duration: Sequence[float]
) -> tuple[list[list[float]], list[float], list[float]]:
    """Drop out-and-back spurs (a route revisiting an identical vertex).

    Forcing OSRM through a lateral waypoint often snaps it onto a side road that
    the route drives in and straight back out of. Any loop that returns to an
    already-visited vertex is cut, and its segment annotations go with it.
    """

    def key(c: Sequence[float]) -> tuple[int, int]:
        return round(c[0] * 1e5), round(c[1] * 1e5)

    out_c: list[list[float]] = [list(coords[0])]
    out_d: list[float] = []
    out_t: list[float] = []
    seen: dict[tuple[int, int], int] = {key(coords[0]): 0}
    for j in range(1, len(coords)):
        k = seen.get(key(coords[j]))
        if k is not None:
            for dropped in out_c[k + 1 :]:
                seen.pop(key(dropped), None)
            del out_c[k + 1 :]
            del out_d[k:]
            del out_t[k:]
            continue
        out_c.append(list(coords[j]))
        out_d.append(float(seg_distance[j - 1]))
        out_t.append(float(seg_duration[j - 1]))
        seen[key(coords[j])] = len(out_c) - 1
    return out_c, out_d, out_t


def simplify(coords: Sequence[LonLat], epsilon_deg: float = 0.00003) -> list[int]:
    """Ramer-Douglas-Peucker; returns the indices of vertices to keep.

    The default (about 3 m) drops redundant vertices without cutting curves at street zoom.
    """
    n = len(coords)
    if n <= 2:
        return list(range(n))
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    eps2 = epsilon_deg * epsilon_deg
    while stack:
        start, end = stack.pop()
        (x1, y1), (x2, y2) = coords[start], coords[end]
        dx, dy = x2 - x1, y2 - y1
        norm = dx * dx + dy * dy
        worst, worst_d = -1, eps2
        for i in range(start + 1, end):
            px, py = coords[i]
            if norm == 0:
                d = (px - x1) ** 2 + (py - y1) ** 2
            else:
                t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / norm))
                d = (px - x1 - t * dx) ** 2 + (py - y1 - t * dy) ** 2
            if d > worst_d:
                worst, worst_d = i, d
        if worst != -1:
            keep[worst] = True
            stack.append((start, worst))
            stack.append((worst, end))
    return [i for i, k in enumerate(keep) if k]


class SpatialIndex:
    """Bucketed point set for fast 'is anything within R miles' queries."""

    def __init__(self, points: Sequence[LonLat], radius_mi: float):
        self.radius = radius_mi
        self.cell_deg_lat = radius_mi / MILES_PER_DEG_LAT
        self.buckets: dict[tuple[int, int], list[LonLat]] = {}
        for lon, lat in points:
            self.buckets.setdefault(self._key(lon, lat), []).append((lon, lat))

    def _key(self, lon: float, lat: float) -> tuple[int, int]:
        # Longitude buckets use the same degree size; the 3x3 neighbourhood search
        # below is widened at high latitudes by `_lon_span`.
        return int(math.floor(lat / self.cell_deg_lat)), int(math.floor(lon / self.cell_deg_lat))

    def _lon_span(self, lat: float) -> int:
        return int(math.ceil(1 / max(math.cos(math.radians(lat)), 0.2)))

    def nearest_within(self, lon: float, lat: float) -> Optional[float]:
        """Distance (mi) to the nearest indexed point if it is within the radius."""
        row, col = self._key(lon, lat)
        span = self._lon_span(lat)
        best: Optional[float] = None
        for dr in (-1, 0, 1):
            for dc in range(-span, span + 1):
                for plon, plat in self.buckets.get((row + dr, col + dc), ()):
                    d = haversine_mi(lat, lon, plat, plon)
                    if d <= self.radius and (best is None or d < best):
                        best = d
        return best
