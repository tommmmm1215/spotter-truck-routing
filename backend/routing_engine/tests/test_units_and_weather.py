from datetime import datetime, timedelta, timezone

import pytest

from routing_engine.services import weather
from routing_engine.services.http import UpstreamError
from routing_engine.services.units import (
    UnitError,
    cm_to_in,
    converter_for,
    kmh_to_mph,
    meters_to_miles,
    mm_to_in,
)
from routing_engine.services.weather import HourlySeries, forecast_window, sample_at

T0 = datetime(2026, 12, 18, 10, tzinfo=timezone.utc)


class TestUnits:
    def test_conversions(self):
        assert meters_to_miles(1609.344) == pytest.approx(1.0)
        assert kmh_to_mph(100) == pytest.approx(62.1371)
        assert mm_to_in(25.4) == pytest.approx(1.0, rel=1e-4)
        assert cm_to_in(2.54) == pytest.approx(1.0, rel=1e-4)

    def test_converter_lookup(self):
        assert converter_for("wind_speed_10m", "km/h")(40) == pytest.approx(24.85484)
        assert converter_for("wind_speed_10m", "mp/h")(40) == 40
        assert converter_for("rain", "mm")(10) == pytest.approx(0.393701)
        assert converter_for("snowfall", "cm")(1) == pytest.approx(0.393701)
        assert converter_for("snowfall", "inch")(1) == 1

    def test_unknown_unit_is_an_error(self):
        with pytest.raises(UnitError):
            converter_for("wind_speed_10m", "knots")


def series(**overrides) -> HourlySeries:
    n = 6
    base = dict(
        start=T0,
        wind=[10.0, 20.0, 30.0, 40.0, 50.0, 60.0],
        gust=[15.0] * n,
        rain=[0.0, 0.05, 0.30, 0.0, 0.0, 0.0],
        snow=[0.0] * n,
        temp=[30.0] * n,
        code=[0] * n,
    )
    base.update(overrides)
    return HourlySeries(**base)


class TestSampling:
    def test_wind_is_interpolated_between_hours(self):
        sample = sample_at(series(), T0 + timedelta(minutes=30))
        assert sample.wind_mph == pytest.approx(15.0)
        assert sample.status == "ok"

    def test_precipitation_uses_the_bucket_containing_the_eta(self):
        # 11:40 lies in the 11:00-12:00 bucket, which Open-Meteo stamps 12:00 (index 2).
        sample = sample_at(series(), T0 + timedelta(hours=1, minutes=40))
        assert sample.rain_inhr == pytest.approx(0.30)

    def test_on_the_hour(self):
        sample = sample_at(series(), T0 + timedelta(hours=1))
        assert sample.wind_mph == pytest.approx(20.0)
        assert sample.rain_inhr == pytest.approx(0.30)

    def test_short_gap_is_filled_and_flagged(self):
        sample = sample_at(series(wind=[10.0, None, 30.0, 40.0, 50.0, 60.0]), T0 + timedelta(hours=1))
        assert sample.wind_mph == pytest.approx(20.0)
        assert sample.status == "interpolated"

    def test_missing_data_is_unavailable_not_zero(self):
        sample = sample_at(series(rain=[None] * 6), T0 + timedelta(hours=1))
        assert sample.status == "unavailable"
        assert sample.rain_inhr is None

    def test_missing_gusts_do_not_downgrade_status(self):
        assert sample_at(series(gust=[None] * 6), T0).status == "ok"


def test_forecast_window_covers_48h_and_longest_eta():
    departure = T0 + timedelta(minutes=20)
    start, end = forecast_window(departure, longest_drive_s=10 * 3600, heatmap_hours=48)
    assert start == T0
    assert end == T0 + timedelta(hours=50)
    start, end = forecast_window(departure, longest_drive_s=60 * 3600, heatmap_hours=48)
    assert end >= departure + timedelta(hours=60, minutes=60)


class TestFetch:
    def _payload(self, n_locations: int, unit_wind="mp/h", unit_rain="inch"):
        hours = 4
        location = {
            "hourly_units": {
                "wind_speed_10m": unit_wind,
                "wind_gusts_10m": unit_wind,
                "rain": unit_rain,
                "showers": unit_rain,
                "snowfall": "inch" if unit_rain == "inch" else "cm",
            },
            "hourly": {
                "time": [(T0 + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(hours)],
                "wind_speed_10m": [10.0] * hours,
                "wind_gusts_10m": [20.0] * hours,
                "rain": [1.0] * hours,
                "showers": [0.5] * hours,
                "snowfall": [None] * hours,
                "temperature_2m": [32] * hours,
                "weather_code": [61] * hours,
            },
        }
        return [location] * n_locations if n_locations > 1 else location

    def test_batches_dedupes_and_converts_units(self, monkeypatch):
        calls = []

        def fake_get_json(service, url, params=None, **kwargs):
            n = len(params["latitude"].split(","))
            calls.append(n)
            return self._payload(n, unit_wind="km/h", unit_rain="mm")

        monkeypatch.setattr(weather, "get_json", fake_get_json)
        monkeypatch.setattr(weather, "CHUNK_SIZE", 2)
        points = [(41.0, -87.0), (41.001, -87.001), (42.0, -88.0), (43.0, -89.0)]  # first two share a cell
        result = weather.fetch_hourly(points, T0, T0 + timedelta(hours=3))
        assert sorted(calls) == [1, 2]
        assert result[0] is result[1]
        assert result[0].wind[0] == pytest.approx(6.21371)
        assert result[0].rain[0] == pytest.approx(round((1.0 + 0.5) * 0.0393701, 3))
        assert result[0].snow[0] is None

    def test_wrong_location_count_is_an_upstream_error(self, monkeypatch):
        monkeypatch.setattr(weather, "get_json", lambda *a, **k: self._payload(1))
        with pytest.raises(UpstreamError):
            weather.fetch_hourly([(10.0, 10.0), (20.0, 20.0)], T0, T0 + timedelta(hours=3))
