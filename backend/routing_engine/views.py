from __future__ import annotations

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import AnalyzeRequestSerializer
from .services import geocoding, health
from .services.analysis import AnalysisRequest, analyze


class HealthView(APIView):
    """Reachability of OSRM, Open-Meteo and Photon (cached 30 s; `?fresh=1` bypasses)."""

    def get(self, request: Request) -> Response:
        payload = health.check_all(use_cache=request.query_params.get("fresh") != "1")
        return Response(payload, status=200 if payload["status"] != "down" else 503)


class GeocodeView(APIView):
    def get(self, request: Request) -> Response:
        query = request.query_params.get("q", "")
        return Response({"results": geocoding.search(query, limit=6)})


class AnalyzeRoutesView(APIView):
    def post(self, request: Request) -> Response:
        serializer = AnalyzeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        result = analyze(
            AnalysisRequest(
                origin=data["origin"],
                destination=data["destination"],
                departure_utc=data["departure_time"],
                load_weight_lb=data["load_weight_lb"],
                checkpoint_interval_miles=data["checkpoint_interval_miles"],
                forecasts=data.get("forecasts"),
            )
        )
        return Response(result)
