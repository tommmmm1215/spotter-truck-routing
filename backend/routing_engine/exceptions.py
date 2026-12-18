"""Uniform JSON error bodies: {"error": code, "detail": message, ...}."""

from __future__ import annotations

import logging

from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from .services.http import UpstreamError

logger = logging.getLogger(__name__)


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        logger.exception("Unhandled error in %s", context.get("view"))
        return Response({"error": "internal_error", "detail": "Unexpected server error."}, status=500)

    if isinstance(exc, ValidationError):
        response.data = {"error": "invalid_request", "detail": "Some inputs are invalid.", "fields": response.data}
        return response

    body = {"error": getattr(exc, "default_code", "error"), "detail": str(getattr(exc, "detail", exc))}
    if isinstance(exc, UpstreamError):
        body["service"] = exc.service
    if hasattr(exc, "forecast_request"):
        body["forecast_request"] = exc.forecast_request
    response.data = body
    return response
