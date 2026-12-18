from datetime import datetime, timedelta, timezone

import pytest

from routing_engine.services.geo import (
    Track,
    checkpoint_mileposts,
    haversine_mi,
    remove_backtracks,
    sample_checkpoints,
    simplify,
)
from routing_engine.services.heatmap import MAX_POINTS, corridor_grid

DEPARTURE = datetime(2026, 12, 18, 14, 0, tzinfo=timezone.utc)


def straight_track(miles: float, hours: float) -> Track:
    """Due-north track along a meridian (1 deg lat ~= 69.09 mi) with uniform speed."""
    deg = miles / haversine_mi(0, 0, 1, 0)
    n = 200
    coords = [(-100.0, 35.0 + deg * i / n) for i in range(n + 1)]
    return Track.build(coords, segment_seconds=[hours * 3600 / n] * n)


def test_haversine_known_distance():
    # Chicago -> Denver great-circle distance is about 920 mi.
    assert haversine_mi(41.8781, -87.6298, 39.7392, -104.9903) == pytest.approx(920, rel=0.01)


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_checkpoints_every_interval_with_proportional_eta(interval):
    track = straight_track(miles=120, hours=2)
    checkpoints = sample_checkpoints(track, interval, DEPARTURE)
    posts = [cp["milepost"] for cp in checkpoints]

    expected = [float(m) for m in range(0, 120, interval)] + [round(track.total_mi, 2)]
    assert posts == pytest.approx(expected, abs=0.01)
    assert checkpoints[0]["kind"] == "origin" and checkpoints[-1]["kind"] == "destination"

    for cp in checkpoints:
        expected_elapsed = cp["milepost"] / track.total_mi * 2 * 3600  # 60 mph
        assert cp["elapsed_seconds"] == pytest.approx(expected_elapsed, abs=2)
        eta = datetime.fromisoformat(cp["eta_utc"].replace("Z", "+00:00"))
        assert eta == DEPARTURE + timedelta(seconds=cp["elapsed_seconds"])


def test_eta_follows_uneven_segment_durations():
    # First half driven twice as slowly as the second half.
    coords = [(-100.0, 35.0), (-100.0, 35.5), (-100.0, 36.0)]
    track = Track.build(coords, segment_seconds=[2000, 1000])
    _, _, elapsed = track.locate(track.total_mi / 4)
    assert elapsed == pytest.approx(1000, abs=1)
    _, _, elapsed = track.locate(track.total_mi * 0.75)
    assert elapsed == pytest.approx(2500, abs=1)


def test_mileposts_do_not_duplicate_destination():
    assert checkpoint_mileposts(50.0, 25) == [0.0, 25.0, 50.0]
    assert checkpoint_mileposts(51.0, 25) == [0.0, 25.0, 50.0, 51.0]


def test_naive_departure_rejected():
    with pytest.raises(ValueError):
        sample_checkpoints(straight_track(30, 1), 10, datetime(2026, 1, 1))


def test_remove_backtracks_cuts_out_and_back_spur():
    a, b, spur, c = [0, 0], [1, 0], [1, 1], [2, 0]
    coords = [a, b, spur, b, c]
    dist = [10.0, 5.0, 5.0, 10.0]
    dur = [1.0, 9.0, 9.0, 1.0]
    out_c, out_d, out_t = remove_backtracks(coords, dist, dur)
    assert out_c == [a, b, c]
    assert out_d == [10.0, 10.0]
    assert out_t == [1.0, 1.0]


def test_simplify_keeps_endpoints_and_corners():
    coords = [(0, 0), (1, 0.00001), (2, 0), (2, 2)]
    assert simplify(coords, epsilon_deg=0.001) == [0, 2, 3]


def test_corridor_grid_is_bounded_and_near_route():
    track = straight_track(miles=900, hours=15)
    points, spacing, radius = corridor_grid([track])
    assert 0 < len(points) <= MAX_POINTS
    for lat, lon in points:
        # Distance to the meridian at lon -100 must be within the corridor radius.
        assert haversine_mi(lat, lon, lat, -100.0) <= radius + 0.01
