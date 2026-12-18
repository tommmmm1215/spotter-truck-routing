"""Route metrics and the recommendation.

Mileage attribution: each checkpoint "owns" the stretch of road halfway to its
neighbours (MP 0 owns from the origin, the destination owns to the end). The
owned miles are scaled so the five tier buckets plus `unavailable_miles` sum
exactly to the route's OSRM distance.

Ranking (best first):
  0. Any route with zero No Travel miles beats every route with No Travel miles.
  1. Fewest Severe + No Travel miles (ties broken by fewer No Travel miles).
  2. Fewest High miles.
  3. Lowest mile-weighted average risk (0..4).
  4. Shortest duration.
Rule 0 makes the brief's "fewest Severe miles" safe: without it, a route with
1 mi of No Travel would beat a route with 50 mi of Severe.
"""

from __future__ import annotations

import math
from typing import Optional

from .risk import RiskTier

TIER_FIELDS = ("low_miles", "moderate_miles", "high_miles", "severe_miles", "no_travel_miles")
NO_TRAVEL_REASON = "Best available — No Travel advisory active"


def route_metrics(checkpoints: list[dict], distance_mi: float) -> dict:
    tier_miles = [0.0] * 5
    unavailable = 0.0
    weighted = 0.0
    peaks: dict[str, Optional[float]] = {"wind_mph": None, "gust_mph": None, "rain_inhr": None, "snow_inhr": None}
    peak_tier: Optional[int] = None
    load_rule_hits = 0

    posts = [cp["milepost"] for cp in checkpoints]
    track_total = posts[-1] if posts else 0.0
    scale = distance_mi / track_total if track_total > 0 else 0.0

    for i, cp in enumerate(checkpoints):
        start = 0.0 if i == 0 else (posts[i - 1] + posts[i]) / 2
        end = track_total if i == len(posts) - 1 else (posts[i] + posts[i + 1]) / 2
        miles = max(0.0, end - start) * scale
        cp["segment_miles"] = round(miles, 2)

        risk = cp.get("risk")
        if risk is None:
            unavailable += miles
            continue
        tier = risk["final_risk_tier"]
        tier_miles[tier] += miles
        weighted += tier * miles
        peak_tier = tier if peak_tier is None else max(peak_tier, tier)
        if risk["load_rule_triggered"]:
            load_rule_hits += 1
        for key in peaks:
            value = cp["weather"].get(key)
            if value is not None and (peaks[key] is None or value > peaks[key]):
                peaks[key] = value

    known = distance_mi - unavailable
    metrics = {field: round(m, 1) for field, m in zip(TIER_FIELDS, tier_miles)}
    metrics.update(
        {
            "unavailable_miles": round(unavailable, 1),
            "avg_risk_score": round(weighted / known, 3) if known > 0 else None,
            "peak_risk_tier": peak_tier,
            "peak_risk_label": RiskTier(peak_tier).label if peak_tier is not None else None,
            "peak_wind_mph": peaks["wind_mph"],
            "peak_gust_mph": peaks["gust_mph"],
            "peak_rain_inhr": peaks["rain_inhr"],
            "peak_snow_inhr": peaks["snow_inhr"],
            "load_rule_checkpoints": load_rule_hits,
            "checkpoint_count": len(checkpoints),
        }
    )
    return metrics


def ranking_key(route: dict) -> tuple:
    m = route["metrics"]
    no_travel, severe = m["no_travel_miles"], m["severe_miles"]
    avg = m["avg_risk_score"]
    return (
        no_travel > 0,
        round(no_travel + severe, 1),
        round(no_travel, 1),
        round(m["high_miles"], 1),
        math.inf if avg is None else round(avg, 2),
        round(route["duration_seconds"] / 60),
    )


def _mi(value: float) -> str:
    return f"{value:.1f} mi" if 0 < value < 10 else f"{value:.0f} mi"


def _duration(seconds: float) -> str:
    minutes = round(abs(seconds) / 60)
    return f"{minutes // 60} h {minutes % 60:02d} min" if minutes >= 60 else f"{minutes} min"


def explain(best: dict, runner_up: Optional[dict]) -> str:
    """Why `best` beat `runner_up`, citing the first criterion that separated them."""
    if runner_up is None:
        return "Only one distinct route is available between these points."
    b, r = best["metrics"], runner_up["metrics"]
    kb, kr = ranking_key(best), ranking_key(runner_up)
    other = f"Route #{runner_up['rank']} ({runner_up['name']})"

    if kb[0] != kr[0]:
        return f"Only option without No Travel conditions; {other} has {_mi(r['no_travel_miles'])} of No Travel."
    if kb[1] != kr[1] or kb[2] != kr[2]:
        b_bad, r_bad = b["severe_miles"] + b["no_travel_miles"], r["severe_miles"] + r["no_travel_miles"]
        return f"Fewest Severe-or-worse miles: {_mi(b_bad)} vs {_mi(r_bad)} on {other}."
    if kb[3] != kr[3]:
        return (
            f"Severe exposure ties with {other}, but fewer High-risk miles "
            f"({_mi(b['high_miles'])} vs {_mi(r['high_miles'])})."
        )
    if kb[4] != kr[4]:
        return (
            f"Severe and High exposure tie with {other}; lower average risk "
            f"({b['avg_risk_score']:.2f} vs {r['avg_risk_score']:.2f} on a 0-4 scale)."
        )
    if kb[5] != kr[5]:
        return (
            f"Weather risk ties with {other}; "
            f"{_duration(runner_up['duration_seconds'] - best['duration_seconds'])} faster."
        )
    return f"Ties with {other} on every criterion."


def rank_routes(routes: list[dict]) -> list[dict]:
    """Sort routes best-first and set `rank`, `recommended`, `recommendation_reason`."""
    ranked = sorted(routes, key=ranking_key)
    for i, route in enumerate(ranked):
        route["rank"] = i + 1
        route["recommended"] = i == 0
        route["recommendation_reason"] = None

    best = ranked[0]
    if all(r["metrics"]["no_travel_miles"] > 0 for r in ranked):
        best["recommendation_reason"] = NO_TRAVEL_REASON
    else:
        best["recommendation_reason"] = explain(best, ranked[1] if len(ranked) > 1 else None)
    return ranked


def _exposure(m: dict) -> str:
    """'12 mi Severe, 40 mi High' listing only tiers above Low that are present."""
    parts = [
        f"{_mi(m[field])} {label}"
        for field, label in (("no_travel_miles", "No Travel"), ("severe_miles", "Severe"), ("high_miles", "High"), ("moderate_miles", "Moderate"))
        if m[field] > 0
    ]
    return ", ".join(parts) if parts else "No elevated risk"


def advisory(ranked: list[dict]) -> dict:
    """Headline for the map banner, derived only from the recommended route's metrics."""
    best = ranked[0]
    m = best["metrics"]
    peak = m["peak_risk_tier"]
    if all(r["metrics"]["no_travel_miles"] > 0 for r in ranked):
        level, title = "no_travel", "No Travel advisory on every route"
        message = f"Least exposure: Route #1 with {_mi(m['no_travel_miles'])} of No Travel conditions. Consider delaying departure."
    elif peak is None:
        level, title = "unknown", "Weather data unavailable"
        message = "Forecasts could not be retrieved for the recommended route."
    elif peak >= RiskTier.SEVERE:
        level, title = "severe", "Severe weather on the recommended route"
        message = f"{_exposure(m)} along Route #1."
    elif peak >= RiskTier.MODERATE:
        level, title = "caution", "Weather caution on the recommended route"
        message = f"{_exposure(m)} along Route #1."
    else:
        level, title = "clear", "Clear to dispatch"
        message = "Every checkpoint on Route #1 is Low risk at its ETA."
    if m["unavailable_miles"] > 0:
        message += f" Forecast missing for {_mi(m['unavailable_miles'])}."
    return {"level": level, "title": title, "message": message, "peak_risk_tier": peak}
