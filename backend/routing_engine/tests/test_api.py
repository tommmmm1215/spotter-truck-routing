"""API tests with every upstream service mocked (no network)."""

from datetime import datetime, timedelta, timezone

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from routing_engine.services import analysis, geocoding, routing, weather
from routing_engine.services.geo import Track
from routing_engine.services.http import UpstreamTimeout, UpstreamUnavailable
from routing_engine.services.routing import RouteOption
from routing_engine.services.weather import HourlySeries


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()


@pytest.fixture
def client():
    return APIClient()


def departure(hours_ahead: float = 1) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours_ahead)).isoformat()


def body(**overrides):
    payload = {
        "origin": "41.8781, -87.6298",
        "destination": {"lat": 39.7392, "lon": -104.9903, "label": "Denver, CO"},
        "departure_time": departure(),
        "load_weight_lb": 42_000,
        "checkpoint_interval_miles": 25,
    }
    payload.update(overrides)
    return payload


def fake_option(offset: float, hours: float) -> RouteOption:
    coords = [(-104.99 + offset * 0, 39.74 + offset), (-96.0, 41.0 + offset), (-87.63, 41.88 + offset)]
    track = Track.build(coords, total_seconds=hours * 3600)
    return RouteOption(
        track=track,
        distance_m=track.total_mi * 1609.344,
        duration_s=hours * 3600,
        highway_segments=[{"name": "I-80", "miles": 500.0}],
        source="osrm",
    )


def windy_series(points, start, end, relayed=None):
    """Every location: 50 mph sustained wind, dry."""
    n = int((end - start).total_seconds() // 3600) + 1
    s = HourlySeries(start=start, wind=[50.0] * n, gust=[65.0] * n, rain=[0.0] * n, snow=[0.0] * n, temp=[20.0] * n, code=[3] * n)
    return [s for _ in points]


class TestValidation:
    @pytest.mark.parametrize(
        "overrides, field",
        [
            ({"checkpoint_interval_miles": 15}, "checkpoint_interval_miles"),
            ({"load_weight_lb": -1}, "load_weight_lb"),
            ({"departure_time": "2026-12-18T10:00:00"}, "departure_time"),  # no timezone
            ({"departure_time": "tomorrow"}, "departure_time"),
            ({"departure_time": departure(24 * 30)}, "departure_time"),
            ({"origin": ""}, "origin"),
            ({"destination": {"lat": 120, "lon": 0}}, "destination"),
        ],
    )
    def test_invalid_inputs_return_400(self, client, overrides, field):
        res = client.post("/api/routes/analyze/", body(**overrides), format="json")
        assert res.status_code == 400
        assert res.json()["error"] == "invalid_request"
        assert field in res.json()["fields"]


class TestAnalyze:
    def test_full_pipeline(self, client, monkeypatch):
        monkeypatch.setattr(analysis, "build_routes", lambda o, d: ([fake_option(0, 16), fake_option(0.5, 18)], "Only 2 distinct routes exist"))
        monkeypatch.setattr(analysis, "fetch_hourly", windy_series)

        res = client.post("/api/routes/analyze/", body(), format="json")
        assert res.status_code == 200, res.json()
        data = res.json()

        assert len(data["routes"]) == 2
        assert data["notice"].startswith("Only 2")
        best = data["routes"][0]
        assert best["recommended"] is True and best["rank"] == 1
        assert best["recommendation_reason"] == "Best available — No Travel advisory active"
        assert data["advisory"]["level"] == "no_travel"

        cp = best["checkpoints"][1]
        assert cp["milepost"] == 25
        assert cp["weather"]["wind_mph"] == 50.0 and cp["weather"]["gust_mph"] == 65.0
        # 50 mph is Severe by weather; 42,000 lb > 30,000 lb raises it to No Travel.
        assert cp["risk"]["base_risk_tier"] == 3
        assert cp["risk"]["final_risk_tier"] == 4
        assert cp["risk"]["load_rule_triggered"].startswith("Wind 45-54 mph")
        assert cp["weather_status"] == "ok"

        heatmap = data["heatmap"]
        assert heatmap["hours"] == 50
        feature = heatmap["points"]["features"][0]
        assert len(feature["properties"]["risk_score"]) == 50
        assert feature["properties"]["risk_score"][0] == 4.0
        assert data["rules"]["wind"]["no_travel"] == 55

    def test_text_locations_are_geocoded(self, client, monkeypatch):
        seen = []

        def fake_search(query, limit=6):
            seen.append(query)
            return [{"label": query.title(), "lat": 41.0, "lon": -90.0 if "chi" in query.lower() else -100.0}]

        monkeypatch.setattr(geocoding, "search", fake_search)
        monkeypatch.setattr(analysis, "build_routes", lambda o, d: ([fake_option(0, 10)], None))
        monkeypatch.setattr(analysis, "fetch_hourly", windy_series)
        res = client.post("/api/routes/analyze/", body(origin="Chicago", destination="Omaha"), format="json")
        assert res.status_code == 200
        assert seen == ["Chicago", "Omaha"]

    def test_unknown_place_is_422(self, client, monkeypatch):
        monkeypatch.setattr(geocoding, "search", lambda q, limit=6: [])
        res = client.post("/api/routes/analyze/", body(origin="Nowhereville"), format="json")
        assert res.status_code == 422

    @pytest.mark.parametrize("exc, status", [(UpstreamTimeout, 504), (UpstreamUnavailable, 503)])
    def test_upstream_failures_map_to_5xx(self, client, monkeypatch, exc, status):
        def boom(o, d):
            raise exc("osrm", "osrm failed")

        monkeypatch.setattr(analysis, "build_routes", boom)
        res = client.post("/api/routes/analyze/", body(), format="json")
        assert res.status_code == status
        assert res.json()["service"] == "osrm"


class TestRoutingFallback:
    def test_lateral_waypoints_fill_to_three_routes(self, monkeypatch):
        base = {
            "geometry": {"coordinates": [[-104.99, 39.74], [-87.63, 41.88]]},
            "distance": 1_500_000.0,
            "duration": 60_000.0,
            "legs": [{"annotation": {"distance": [1_500_000.0], "duration": [60_000.0]}, "steps": []}],
        }

        def fake_query(points, alternatives):
            if len(points) == 2:
                return [base]
            via = list(points[1])
            return [
                {
                    "geometry": {"coordinates": [[-104.99, 39.74], via, [-87.63, 41.88]]},
                    "distance": 1_700_000.0,
                    "duration": 70_000.0,
                    "legs": [
                        {"annotation": {"distance": [850_000.0], "duration": [35_000.0]}, "steps": []},
                        {"annotation": {"distance": [850_000.0], "duration": [35_000.0]}, "steps": []},
                    ],
                }
            ]

        monkeypatch.setattr(routing, "_query", fake_query)
        options, notice = routing.build_routes(
            {"label": "Denver", "lat": 39.74, "lon": -104.99}, {"label": "Chicago", "lat": 41.88, "lon": -87.63}
        )
        assert len(options) == 3
        assert notice is None
        assert [o.source for o in options] == ["osrm", "lateral_waypoint", "lateral_waypoint"]
        # The two detours go to opposite sides of the (roughly west-east) base route.
        assert (options[1].via[1] - 40.8) * (options[2].via[1] - 40.8) < 0

    def test_flags_when_fewer_than_three_exist(self, monkeypatch):
        base = {
            "geometry": {"coordinates": [[-87.63, 41.88], [-87.60, 41.90]]},
            "distance": 3000.0,
            "duration": 300.0,
            "legs": [{"annotation": {"distance": [3000.0], "duration": [300.0]}, "steps": []}],
        }
        monkeypatch.setattr(routing, "_query", lambda points, alternatives: [base])
        options, notice = routing.build_routes(
            {"label": "A", "lat": 41.88, "lon": -87.63}, {"label": "B", "lat": 41.90, "lon": -87.60}
        )
        assert len(options) == 1
        assert "Only 1 distinct route" in notice


def test_geocode_parses_coordinates_without_network(client):
    res = client.get("/api/geocode/", {"q": "41.8781, -87.6298"})
    assert res.status_code == 200
    assert res.json()["results"][0]["lat"] == pytest.approx(41.8781)


def test_geocode_falls_back_to_open_meteo_when_photon_is_refused(client, monkeypatch):
    calls = []

    def fake_get_json(service, url, params=None, timeout=15.0, allow_client_errors=False):
        calls.append(service)
        if service == "photon":
            raise UpstreamUnavailable("photon", "photon is unreachable")
        assert params["name"] == "Denver"  # "Denver, CO" -> name only
        return {"results": [{"name": "Denver", "admin1": "Colorado", "country_code": "US", "latitude": 39.73915, "longitude": -104.9847}]}

    monkeypatch.setattr(geocoding, "get_json", fake_get_json)
    res = client.get("/api/geocode/", {"q": "Denver, CO"})
    assert res.status_code == 200
    assert res.json()["results"][0]["label"] == "Denver, Colorado, US"

    # Photon is skipped for a while after it fails.
    client.get("/api/geocode/", {"q": "Denver"})
    assert calls == ["photon", "open_meteo_geocoding", "open_meteo_geocoding"]


def test_geocode_uses_photon_when_it_answers(monkeypatch):
    feature = {"geometry": {"coordinates": [-96.8, 32.78]}, "properties": {"name": "Dallas", "state": "Texas", "countrycode": "us"}}
    monkeypatch.setattr(geocoding, "get_json", lambda service, *a, **k: {"features": [feature, feature]})
    assert geocoding.search("Dallas") == [{"label": "Dallas, Texas, US", "lat": 32.78, "lon": -96.8}]


def test_health_reports_each_service(client, monkeypatch):
    from routing_engine.services import health

    monkeypatch.setattr(health, "CHECKS", {"osrm": lambda: None, "open_meteo": lambda: None, "geocoding": lambda: None})
    res = client.get("/api/health/", {"fresh": "1"})
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert set(data["services"]) == {"osrm", "open_meteo", "geocoding"}


def test_upstream_errors_carry_the_services_own_reason(monkeypatch):
    from routing_engine.services import http

    class FakeResponse:
        status_code = 429

        def iter_content(self, chunk_size):
            yield b'{"error": true, "reason": "Minutely API request limit exceeded"}'

        def close(self):
            pass

    class FakeSession:
        def get(self, *args, **kwargs):
            return FakeResponse()

    monkeypatch.setattr(http, "session", lambda: FakeSession())
    with pytest.raises(UpstreamUnavailable, match="Minutely API request limit exceeded"):
        http.get_json("open_meteo", "https://example.invalid")


def _open_meteo_location(start, hours, wind=50.0):
    return {
        "hourly_units": {"wind_speed_10m": "mp/h", "wind_gusts_10m": "mp/h", "rain": "inch", "showers": "inch", "snowfall": "inch"},
        "hourly": {
            "time": [start.strftime("%Y-%m-%dT%H:%M")],  # the browser may send only the first stamp
            "wind_speed_10m": [wind] * hours,
            "wind_gusts_10m": [wind + 10] * hours,
            "rain": [0.0] * hours,
            "showers": [0.0] * hours,
            "snowfall": [0.0] * hours,
            "temperature_2m": [30] * hours,
            "weather_code": [3] * hours,
        },
    }


class TestForecastRelay:
    """Open-Meteo refuses the server: the browser fetches and relays the forecasts."""

    def test_unreachable_open_meteo_asks_the_client_to_fetch(self, client, monkeypatch):
        monkeypatch.setattr(analysis, "build_routes", lambda o, d: ([fake_option(0, 16)], None))

        def refused(service, *a, **k):
            raise UpstreamUnavailable(service, f"{service} rate limit reached: Minutely API request limit exceeded")

        monkeypatch.setattr(weather, "get_json", refused)
        res = client.post("/api/routes/analyze/", body(), format="json")
        assert res.status_code == 503
        data = res.json()
        assert data["error"] == "forecasts_required"
        chunks = data["forecast_request"]["chunks"]
        assert chunks and all(len(c["cells"]) == len(c["params"]["latitude"].split(",")) for c in chunks)
        assert chunks[0]["params"]["wind_speed_unit"] == "mph"

    def test_relayed_forecasts_complete_the_analysis_without_server_fetch(self, client, monkeypatch):
        monkeypatch.setattr(analysis, "build_routes", lambda o, d: ([fake_option(0, 16)], None))

        def refused(service, *a, **k):
            raise UpstreamUnavailable(service, "unreachable")

        monkeypatch.setattr(weather, "get_json", refused)
        ask = client.post("/api/routes/analyze/", body(), format="json").json()
        cells, locations = [], []
        for chunk in ask["forecast_request"]["chunks"]:
            start = datetime.fromisoformat(chunk["params"]["start_hour"])
            end = datetime.fromisoformat(chunk["params"]["end_hour"])
            hours = int((end - start).total_seconds() // 3600) + 1
            cells += chunk["cells"]
            locations += [_open_meteo_location(start, hours) for _ in chunk["cells"]]

        res = client.post("/api/routes/analyze/", body(forecasts={"cells": cells, "locations": locations}), format="json")
        assert res.status_code == 200, res.json()
        cp = res.json()["routes"][0]["checkpoints"][1]
        assert cp["weather"]["wind_mph"] == 50.0
        assert cp["risk"]["final_risk_tier"] == 4  # 50 mph and 42,000 lb

    def test_malformed_relay_is_a_400(self, client, monkeypatch):
        monkeypatch.setattr(analysis, "build_routes", lambda o, d: ([fake_option(0, 16)], None))
        res = client.post("/api/routes/analyze/", body(forecasts={"cells": [[1, 2]], "locations": []}), format="json")
        assert res.status_code == 400


def test_health_answers_even_when_a_service_hangs(client, monkeypatch):
    import threading

    from routing_engine.services import health

    release = threading.Event()
    monkeypatch.setattr(health, "DEADLINE_S", 0.2)
    monkeypatch.setattr(health, "CHECKS", {"osrm": lambda: release.wait(5) and None, "open_meteo": lambda: None, "geocoding": lambda: None})
    try:
        data = client.get("/api/health/", {"fresh": "1"}).json()
    finally:
        release.set()
    assert data["status"] == "degraded"
    assert data["services"]["osrm"]["status"] == "down"
    assert data["services"]["open_meteo"]["status"] == "ok"


def test_highway_segments_skip_short_streets_and_keep_driving_order():
    step = lambda ref, name, meters: {"ref": ref, "name": name, "distance": meters}
    route = {
        "distance": 1_000_000.0,
        "legs": [{"steps": [step("", "Main Street", 1_500), step("US 175", "", 25_000), step("I 20", "", 900_000), step("I 20 Bus", "", 20_000), step("I 459", "", 40_000)]}],
    }
    segments = routing.highway_segments(route)
    assert [s["name"] for s in segments] == ["US-175", "I-20", "I-459"]
    assert segments[1]["miles"] == pytest.approx((900_000 + 20_000) / 1609.344, abs=0.1)


def _step(lon, ref, distance=1.0):
    return {"ref": ref, "name": "", "distance": distance, "maneuver": {"location": [lon, 40.0]}}


def test_itinerary_merges_one_road_and_absorbs_short_links():
    track = Track.build([(-100 + i * 0.5, 40.0) for i in range(9)] + [(-95.99, 40.0), (-95.0, 40.0)], total_seconds=18_000)
    steps = [_step(-100, "I 80"), _step(-99, "I 80"), _step(-98, "I 76"), _step(-96, "US 6"), _step(-95.99, "I 25"), _step(-95, "", 0)]
    legs = routing.itinerary({"legs": [{"steps": steps}]}, track)
    assert [leg["road"] for leg in legs] == ["I-80", "I-76", "I-25"]
    assert legs[0]["start_mile"] == 0
    assert legs[-1]["end_mile"] == round(track.total_mi, 1)
    assert legs[-1]["end_seconds"] == 18_000
    assert all(a["end_mile"] == b["start_mile"] for a, b in zip(legs, legs[1:]))


def test_itinerary_skips_steps_cut_with_a_spur():
    track = Track.build([(-100, 40.0), (-99, 40.0), (-98, 40.0)], total_seconds=7_200)
    side_road = {"ref": "", "name": "Side Road", "distance": 1.0, "maneuver": {"location": [-99, 40.0]}}
    spur_end = {"ref": "", "name": "Side Road", "distance": 1.0, "maneuver": {"location": [-99, 40.1]}}
    steps = [_step(-100, "I 80"), side_road, spur_end, _step(-99, "I 80")]
    legs = routing.itinerary({"legs": [{"steps": steps}]}, track)
    assert [(leg["road"], leg["start_seconds"], leg["end_seconds"]) for leg in legs] == [("I-80", 0, 7_200)]


def test_itinerary_is_empty_without_steps():
    track = Track.build([(-100, 40.0), (-99, 40.0)], total_seconds=3_600)
    assert routing.itinerary({"legs": [{"steps": []}]}, track) == []
