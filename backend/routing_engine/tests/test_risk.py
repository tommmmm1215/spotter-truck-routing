import pytest

from routing_engine.services.risk import (
    LOAD_RULE_NO_TRAVEL_30K,
    LOAD_RULE_SEVERE_40K,
    RiskTier,
    assess,
    classify_rain,
    classify_snow,
    classify_wind,
)

L, M, H, S, N = (RiskTier.LOW, RiskTier.MODERATE, RiskTier.HIGH, RiskTier.SEVERE, RiskTier.NO_TRAVEL)


@pytest.mark.parametrize(
    "mph, tier",
    [(0, L), (24.9, L), (25, M), (34.9, M), (35, H), (44.9, H), (45, S), (54.9, S), (55, N), (80, N)],
)
def test_wind_boundaries(mph, tier):
    assert classify_wind(mph) == tier


@pytest.mark.parametrize(
    "inhr, tier",
    [(0, L), (0.09, L), (0.10, M), (0.24, M), (0.25, H), (0.49, H), (0.50, S), (1.00, S), (1.01, N)],
)
def test_rain_boundaries(inhr, tier):
    assert classify_rain(inhr) == tier


@pytest.mark.parametrize(
    "inhr, tier",
    [(0, L), (0.4, L), (0.5, M), (0.9, M), (1.0, H), (1.9, H), (2.0, S), (3.0, S), (3.1, N)],
)
def test_snow_boundaries(inhr, tier):
    assert classify_snow(inhr) == tier


class TestLoadRules:
    def test_55_mph_is_no_travel_even_empty(self):
        result = assess(55, 0, 0, load_weight_lb=0)
        assert result.final_risk_tier == N
        # Already No Travel from weather alone, so the load rule did not change anything.
        assert result.base_risk_tier == N
        assert result.load_rule_triggered is None

    @pytest.mark.parametrize("load, expected", [(30_000, S), (30_001, N)])
    def test_45_54_mph_over_30k_is_no_travel(self, load, expected):
        for wind in (45, 50, 54.9):
            result = assess(wind, 0, 0, load)
            assert result.base_risk_tier == S
            assert result.final_risk_tier == expected
            assert result.load_rule_triggered == (LOAD_RULE_NO_TRAVEL_30K if expected == N else None)

    @pytest.mark.parametrize("load, expected", [(40_000, H), (40_001, S)])
    def test_35_44_mph_over_40k_is_severe(self, load, expected):
        for wind in (35, 40, 44.9):
            result = assess(wind, 0, 0, load)
            assert result.base_risk_tier == H
            assert result.final_risk_tier == expected
            assert result.load_rule_triggered == (LOAD_RULE_SEVERE_40K if expected == S else None)

    def test_load_rule_does_not_apply_below_35_mph(self):
        assert assess(34.9, 0, 0, 80_000).final_risk_tier == M

    def test_load_rule_never_lowers_a_weather_tier(self):
        # 40 mph + heavy load -> Severe, but 1.5 in/hr rain is already No Travel.
        result = assess(40, 1.5, 0, 45_000)
        assert result.final_risk_tier == N
        assert result.load_rule_triggered is None
        assert result.dominant_hazard == "rain"

    def test_load_rule_marks_wind_as_dominant(self):
        result = assess(36, 0.3, 0, 41_000)  # rain High, wind High -> load rule Severe
        assert result.final_risk_tier == S
        assert result.dominant_hazard == "wind"


class TestAssessment:
    def test_final_tier_is_worst_condition(self):
        result = assess(wind_mph=20, rain_in_hr=0.3, snow_in_hr=1.2, load_weight_lb=10_000)
        assert (result.wind_tier, result.rain_tier, result.snow_tier) == (L, H, H)
        assert result.final_risk_tier == H

    def test_dominant_hazard_none_when_all_low(self):
        assert assess(10, 0.01, 0, 0).dominant_hazard == "none"

    def test_dominant_hazard_breaks_ties_by_closeness_to_next_tier(self):
        # Both Moderate; snow 0.95 is closer to High than wind 26.
        assert assess(26, 0, 0.95, 0).dominant_hazard == "snow"

    @pytest.mark.parametrize("wind", [0, 12, 25, 30, 35, 44.9, 45, 54.9, 55, 70])
    @pytest.mark.parametrize("load", [0, 35_000, 45_000])
    def test_risk_score_floor_matches_final_tier(self, wind, load):
        result = assess(wind, 0.2, 0.7, load)
        assert int(result.risk_score) == result.final_risk_tier
        assert 0 <= result.risk_score <= 4

    def test_negative_inputs_are_clamped(self):
        assert assess(-5, -1, -1, -100).final_risk_tier == L
