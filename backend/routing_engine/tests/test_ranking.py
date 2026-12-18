import pytest

from routing_engine.services.ranking import NO_TRAVEL_REASON, advisory, rank_routes, route_metrics
from routing_engine.services.risk import assess


def cp(milepost: float, tier_inputs=None):
    """Checkpoint with weather producing a given tier via (wind, rain, snow)."""
    wind, rain, snow = tier_inputs or (5, 0, 0)
    a = assess(wind, rain, snow, 0).to_dict()
    return {
        "milepost": milepost,
        "weather": {"wind_mph": wind, "gust_mph": wind + 5, "rain_inhr": rain, "snow_inhr": snow},
        "risk": a,
    }


LOW, MOD, HIGH, SEV, NT = (5, 0, 0), (30, 0, 0), (40, 0, 0), (50, 0, 0), (60, 0, 0)


def route(rid, tiers_per_100mi: list, duration_h: float = 10, distance=None):
    """A route made of 100-mile blocks, each block entirely at one tier.

    Checkpoints sit at block centres (plus both ends), so midpoint ownership
    assigns exactly 100 mi per block.
    """
    total = 100.0 * len(tiers_per_100mi)
    posts = [0.0] + [100.0 * i + 50 for i in range(len(tiers_per_100mi))] + [total]
    tiers = [tiers_per_100mi[0], *tiers_per_100mi, tiers_per_100mi[-1]]
    checkpoints = [cp(p, t) for p, t in zip(posts, tiers)]
    r = {"id": rid, "name": rid, "duration_seconds": duration_h * 3600, "checkpoints": checkpoints}
    r["metrics"] = route_metrics(checkpoints, distance or total)
    return r


class TestMetrics:
    def test_tier_miles_sum_to_route_distance(self):
        r = route("a", [LOW, HIGH, SEV], distance=310.0)
        m = r["metrics"]
        total = sum(m[k] for k in ("low_miles", "moderate_miles", "high_miles", "severe_miles", "no_travel_miles"))
        assert total == pytest.approx(310.0, abs=0.2)

    def test_midpoint_ownership(self):
        checkpoints = [cp(0, LOW), cp(10, HIGH), cp(20, LOW)]
        m = route_metrics(checkpoints, 20.0)
        assert m["high_miles"] == pytest.approx(10.0)
        assert m["low_miles"] == pytest.approx(10.0)
        assert m["avg_risk_score"] == pytest.approx(1.0)
        assert [c["segment_miles"] for c in checkpoints] == [5.0, 10.0, 5.0]

    def test_unavailable_weather_is_counted_separately(self):
        checkpoints = [cp(0, LOW), cp(10, LOW), cp(20, LOW)]
        checkpoints[1]["risk"] = None
        m = route_metrics(checkpoints, 20.0)
        assert m["unavailable_miles"] == pytest.approx(10.0)
        assert m["low_miles"] == pytest.approx(10.0)


class TestRanking:
    def test_1_fewest_severe_miles_wins(self):
        a = route("a", [SEV, LOW, LOW], duration_h=8)
        b = route("b", [HIGH, HIGH, HIGH], duration_h=12)
        ranked = rank_routes([a, b])
        assert ranked[0]["id"] == "b"
        assert ranked[0]["recommended"] is True and ranked[1]["recommended"] is False
        assert "Severe" in ranked[0]["recommendation_reason"]

    def test_2_then_fewest_high_miles(self):
        a = route("a", [HIGH, HIGH, LOW], duration_h=8)
        b = route("b", [HIGH, MOD, MOD], duration_h=12)
        ranked = rank_routes([a, b])
        assert ranked[0]["id"] == "b"
        assert "High" in ranked[0]["recommendation_reason"]

    def test_3_then_lowest_average_risk(self):
        a = route("a", [MOD, MOD, LOW], duration_h=8)
        b = route("b", [MOD, LOW, LOW], duration_h=12)
        ranked = rank_routes([a, b])
        assert ranked[0]["id"] == "b"
        assert "average risk" in ranked[0]["recommendation_reason"]

    def test_4_then_shortest_duration(self):
        a = route("a", [LOW, LOW, LOW], duration_h=12)
        b = route("b", [LOW, LOW, LOW], duration_h=9.5)
        ranked = rank_routes([a, b])
        assert ranked[0]["id"] == "b"
        assert "2 h 30 min faster" in ranked[0]["recommendation_reason"]

    def test_no_travel_never_beats_a_route_without_no_travel(self):
        # a: tiny No Travel stretch; b: lots of Severe but never No Travel.
        a = route("a", [NT] + [LOW] * 9, duration_h=10)
        b = route("b", [SEV] * 10, duration_h=10)
        assert a["metrics"]["no_travel_miles"] < b["metrics"]["severe_miles"]
        ranked = rank_routes([a, b])
        assert ranked[0]["id"] == "b"
        assert "without No Travel" in ranked[0]["recommendation_reason"]

    def test_all_routes_no_travel(self):
        a = route("a", [NT, NT, LOW])
        b = route("b", [NT, LOW, LOW])
        ranked = rank_routes([a, b])
        assert ranked[0]["id"] == "b"
        assert ranked[0]["recommendation_reason"] == NO_TRAVEL_REASON
        assert advisory(ranked)["level"] == "no_travel"

    def test_ranks_three_routes_and_reason_only_on_winner(self):
        ranked = rank_routes([route("a", [HIGH]), route("b", [LOW]), route("c", [MOD])])
        assert [r["id"] for r in ranked] == ["b", "c", "a"]
        assert [r["rank"] for r in ranked] == [1, 2, 3]
        assert ranked[1]["recommendation_reason"] is None

    def test_single_route(self):
        ranked = rank_routes([route("a", [LOW])])
        assert "Only one" in ranked[0]["recommendation_reason"]
        assert advisory(ranked)["level"] == "clear"


def test_advisory_lists_only_present_tiers():
    ranked = rank_routes([route("a", [MOD, LOW, LOW])])
    assert advisory(ranked)["message"] == "100 mi Moderate along Route #1."
