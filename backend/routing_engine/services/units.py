"""Unit conversions and normalisation of Open-Meteo hourly units.

We request imperial units from Open-Meteo directly (`wind_speed_unit=mph`,
`precipitation_unit=inch`), but every response is still checked against its
declared `hourly_units` so a silent unit change upstream can never feed
km/h or millimetres into the risk thresholds.
"""

from __future__ import annotations

from typing import Callable, Optional, Sequence

METERS_PER_MILE = 1609.344
KMH_TO_MPH = 0.621371
MS_TO_MPH = 2.236936
MM_TO_IN = 0.0393701
CM_TO_IN = 0.393701


def meters_to_miles(meters: float) -> float:
    return meters / METERS_PER_MILE


def kmh_to_mph(kmh: float) -> float:
    return kmh * KMH_TO_MPH


def mm_to_in(mm: float) -> float:
    return mm * MM_TO_IN


def cm_to_in(cm: float) -> float:
    return cm * CM_TO_IN


_SPEED_TO_MPH: dict[str, Callable[[float], float]] = {
    "mp/h": lambda v: v,
    "mph": lambda v: v,
    "km/h": kmh_to_mph,
    "m/s": lambda v: v * MS_TO_MPH,
}

_DEPTH_TO_IN: dict[str, Callable[[float], float]] = {
    "inch": lambda v: v,
    "in": lambda v: v,
    "mm": mm_to_in,
    "cm": cm_to_in,
}


class UnitError(ValueError):
    """Raised when Open-Meteo reports a unit we do not know how to convert."""


def converter_for(variable: str, unit: str) -> Callable[[float], float]:
    """Return a function converting `variable` from `unit` to mph / inches."""
    if variable in ("wind_speed_10m", "wind_gusts_10m"):
        table = _SPEED_TO_MPH
    elif variable in ("rain", "showers", "snowfall"):
        table = _DEPTH_TO_IN
    else:
        return lambda v: v
    try:
        return table[unit]
    except KeyError as exc:
        raise UnitError(f"Unsupported unit '{unit}' for {variable}") from exc


def convert_series(
    values: Sequence[Optional[float]], convert: Callable[[float], float]
) -> list[Optional[float]]:
    """Convert a series, preserving `None` (missing) entries."""
    return [None if v is None else convert(float(v)) for v in values]
