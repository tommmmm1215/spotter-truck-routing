"""Deterministic weather + load risk rules.

Every threshold below comes straight from the assessment brief. The brief
lists ranges such as "25-34" and "0.10-0.25" whose shared edges are
ambiguous, so they are resolved as half-open intervals (lower bound
inclusive), except at the top of the rain / snow scales where the brief is
explicit that No Travel starts *above* the value (">1.00", ">3.0"):

    Wind (mph)   Low <25 | Moderate [25,35)  | High [35,45)   | Severe [45,55)    | No Travel >=55
    Rain (in/hr) Low <0.10 | Moderate [0.10,0.25) | High [0.25,0.50) | Severe [0.50,1.00] | No Travel >1.00
    Snow (in/hr) Low <0.5 | Moderate [0.5,1.0) | High [1.0,2.0)  | Severe [2.0,3.0]  | No Travel >3.0

Load rules (applied to sustained wind only, after the weather tiers):
    wind >= 55 mph                       -> No Travel (any load)
    45 <= wind < 55 and load > 30,000 lb -> No Travel
    35 <= wind < 45 and load > 40,000 lb -> Severe
Load rules can only raise a tier, never lower it.

Gusts are reported for context but are never used for classification.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from enum import IntEnum
from typing import Literal, Optional


class RiskTier(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return TIER_LABELS[self]


TIER_LABELS: dict[RiskTier, str] = {
    RiskTier.LOW: "Low",
    RiskTier.MODERATE: "Moderate",
    RiskTier.HIGH: "High",
    RiskTier.SEVERE: "Severe",
    RiskTier.NO_TRAVEL: "No Travel",
}

Hazard = Literal["wind", "rain", "snow", "none"]


@dataclass(frozen=True)
class Scale:
    """Lower bounds of Moderate, High, Severe and No Travel for one condition."""

    unit: str
    moderate: float
    high: float
    severe: float
    no_travel: float
    # True when No Travel starts *at* the bound (wind), False when strictly above it.
    no_travel_inclusive: bool

    def classify(self, value: float) -> RiskTier:
        if value > self.no_travel or (self.no_travel_inclusive and value == self.no_travel):
            return RiskTier.NO_TRAVEL
        if value >= self.severe:
            return RiskTier.SEVERE
        if value >= self.high:
            return RiskTier.HIGH
        if value >= self.moderate:
            return RiskTier.MODERATE
        return RiskTier.LOW

    def score(self, value: float) -> float:
        """Continuous 0..4 score whose integer part always equals `classify(value)`.

        Used only to draw a smooth heatmap; never used for ranking.
        """
        tier = self.classify(value)
        if tier == RiskTier.NO_TRAVEL:
            return 4.0
        lows = (0.0, self.moderate, self.high, self.severe)
        highs = (self.moderate, self.high, self.severe, self.no_travel)
        lo, hi = lows[tier], highs[tier]
        fraction = (value - lo) / (hi - lo) if hi > lo else 0.0
        return tier + min(max(fraction, 0.0), 0.999)

    def to_dict(self) -> dict:
        return asdict(self)


WIND = Scale(unit="mph", moderate=25, high=35, severe=45, no_travel=55, no_travel_inclusive=True)
RAIN = Scale(unit="in/hr", moderate=0.10, high=0.25, severe=0.50, no_travel=1.00, no_travel_inclusive=False)
SNOW = Scale(unit="in/hr", moderate=0.5, high=1.0, severe=2.0, no_travel=3.0, no_travel_inclusive=False)

LOAD_RULE_NO_TRAVEL_ANY = "Wind >= 55 mph: No Travel for any load"
LOAD_RULE_NO_TRAVEL_30K = "Wind 45-54 mph with load > 30,000 lb: No Travel"
LOAD_RULE_SEVERE_40K = "Wind 35-44 mph with load > 40,000 lb: Severe"


def classify_wind(mph: float) -> RiskTier:
    return WIND.classify(mph)


def classify_rain(in_per_hr: float) -> RiskTier:
    return RAIN.classify(in_per_hr)


def classify_snow(in_per_hr: float) -> RiskTier:
    return SNOW.classify(in_per_hr)


def load_rule(wind_mph: float, load_weight_lb: float) -> Optional[tuple[RiskTier, str]]:
    """Return the (minimum tier, rule text) imposed by wind + load, if any."""
    if wind_mph >= 55:
        return RiskTier.NO_TRAVEL, LOAD_RULE_NO_TRAVEL_ANY
    if 45 <= wind_mph < 55 and load_weight_lb > 30_000:
        return RiskTier.NO_TRAVEL, LOAD_RULE_NO_TRAVEL_30K
    if 35 <= wind_mph < 45 and load_weight_lb > 40_000:
        return RiskTier.SEVERE, LOAD_RULE_SEVERE_40K
    return None


@dataclass(frozen=True)
class RiskAssessment:
    wind_tier: RiskTier
    rain_tier: RiskTier
    snow_tier: RiskTier
    base_risk_tier: RiskTier
    final_risk_tier: RiskTier
    dominant_hazard: Hazard
    # Rule text only when the rule actually raised the tier above the weather tier.
    load_rule_triggered: Optional[str]
    risk_score: float

    def to_dict(self) -> dict:
        return {
            "wind_tier": int(self.wind_tier),
            "rain_tier": int(self.rain_tier),
            "snow_tier": int(self.snow_tier),
            "base_risk_tier": int(self.base_risk_tier),
            "base_risk_label": self.base_risk_tier.label,
            "final_risk_tier": int(self.final_risk_tier),
            "final_risk_label": self.final_risk_tier.label,
            "dominant_hazard": self.dominant_hazard,
            "load_rule_triggered": self.load_rule_triggered,
            "risk_score": round(self.risk_score, 3),
        }


def assess(wind_mph: float, rain_in_hr: float, snow_in_hr: float, load_weight_lb: float) -> RiskAssessment:
    """Classify one point in space and time."""
    wind = max(0.0, float(wind_mph))
    rain = max(0.0, float(rain_in_hr))
    snow = max(0.0, float(snow_in_hr))
    load = max(0.0, float(load_weight_lb))

    scores: dict[Hazard, float] = {"wind": WIND.score(wind), "rain": RAIN.score(rain), "snow": SNOW.score(snow)}
    wind_tier, rain_tier, snow_tier = WIND.classify(wind), RAIN.classify(rain), SNOW.classify(snow)
    base = max(wind_tier, rain_tier, snow_tier)

    final = base
    triggered: Optional[str] = None
    rule = load_rule(wind, load)
    if rule is not None and rule[0] > base:
        final, triggered = rule[0], rule[1]

    if triggered is not None:
        dominant: Hazard = "wind"
    elif base == RiskTier.LOW:
        dominant = "none"
    else:
        # Highest tier wins; within the same tier the condition closest to the next tier wins.
        dominant = max(scores, key=lambda hazard: scores[hazard])

    score = max(scores.values())
    if final > int(score):
        score = float(final)

    return RiskAssessment(
        wind_tier=wind_tier,
        rain_tier=rain_tier,
        snow_tier=snow_tier,
        base_risk_tier=base,
        final_risk_tier=final,
        dominant_hazard=dominant,
        load_rule_triggered=triggered,
        risk_score=score,
    )


def rules_payload() -> dict:
    """The rule tables, served to the UI so thresholds live in exactly one place."""
    return {
        "tiers": [{"tier": int(t), "label": t.label} for t in RiskTier],
        "wind": WIND.to_dict(),
        "rain": RAIN.to_dict(),
        "snow": SNOW.to_dict(),
        "load_rules": [LOAD_RULE_NO_TRAVEL_ANY, LOAD_RULE_NO_TRAVEL_30K, LOAD_RULE_SEVERE_40K],
    }
