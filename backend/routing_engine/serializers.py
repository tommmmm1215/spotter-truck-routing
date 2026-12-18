from __future__ import annotations

from datetime import timedelta, timezone

from django.utils import timezone as dj_timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers

MAX_DEPARTURE_PAST = timedelta(hours=12)
MAX_DEPARTURE_AHEAD = timedelta(days=7)  # keeps arrival + 48 h inside Open-Meteo's 16-day horizon


class LocationField(serializers.Field):
    """Free text ('Chicago, IL'), a 'lat, lon' string, or {lat, lon, label?}."""

    default_error_messages = {
        "invalid": "Expected a place name, a 'lat, lon' string, or an object with lat and lon.",
        "blank": "Location cannot be empty.",
    }

    def to_internal_value(self, data):
        if isinstance(data, str):
            text = data.strip()
            if not text:
                self.fail("blank")
            if len(text) > 200:
                self.fail("invalid")
            return text
        if isinstance(data, dict):
            try:
                lat, lon = float(data["lat"]), float(data["lon"])
            except (KeyError, TypeError, ValueError):
                self.fail("invalid")
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                raise serializers.ValidationError("Coordinates out of range.")
            label = str(data.get("label") or "")[:200]
            return {"lat": lat, "lon": lon, "label": label}
        self.fail("invalid")

    def to_representation(self, value):
        return value


class AnalyzeRequestSerializer(serializers.Serializer):
    origin = LocationField()
    destination = LocationField()
    departure_time = serializers.CharField(help_text="ISO 8601 with a timezone offset, e.g. 2026-12-18T14:00:00-06:00")
    load_weight_lb = serializers.FloatField(min_value=0, max_value=200_000)
    checkpoint_interval_miles = serializers.ChoiceField(choices=[10, 25, 50])
    forecasts = serializers.JSONField(required=False, help_text="Open-Meteo responses relayed after a 503 forecasts_required")

    def validate_forecasts(self, value):
        if not isinstance(value, dict) or len(value.get("cells") or []) > 2000:
            raise serializers.ValidationError("Expected {cells: [...], locations: [...]} with at most 2000 cells.")
        return value

    def validate_departure_time(self, value: str):
        parsed = parse_datetime(value.strip())
        if parsed is None:
            raise serializers.ValidationError("Not a valid ISO 8601 datetime.")
        if parsed.tzinfo is None:
            raise serializers.ValidationError("Include a timezone offset (e.g. 'Z' or '-06:00').")
        parsed = parsed.astimezone(timezone.utc)
        now = dj_timezone.now()
        if parsed < now - MAX_DEPARTURE_PAST:
            raise serializers.ValidationError("Departure is more than 12 hours in the past.")
        if parsed > now + MAX_DEPARTURE_AHEAD:
            raise serializers.ValidationError("Departure must be within the next 7 days (forecast horizon).")
        return parsed

    def validate(self, attrs):
        if attrs["origin"] == attrs["destination"]:
            raise serializers.ValidationError("Origin and destination must differ.")
        return attrs
