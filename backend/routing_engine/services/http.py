"""Shared outbound HTTP session and the error types the API maps to status codes."""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Optional

import requests
from django.conf import settings
from requests.adapters import HTTPAdapter
from rest_framework import status
from rest_framework.exceptions import APIException
from urllib3.util.retry import Retry

logger = logging.getLogger(__name__)

_local = threading.local()


def session() -> requests.Session:
    """One pooled session per thread (weather chunks are fetched concurrently)."""
    s: Optional[requests.Session] = getattr(_local, "session", None)
    if s is None:
        s = requests.Session()
        retry = Retry(
            total=2,
            backoff_factor=0.4,
            status_forcelist=(500, 502, 503, 504),
            allowed_methods=frozenset({"GET"}),
            raise_on_status=False,
        )
        adapter = HTTPAdapter(max_retries=retry, pool_connections=8, pool_maxsize=8)
        s.mount("https://", adapter)
        s.mount("http://", adapter)
        s.headers["User-Agent"] = settings.OUTBOUND_USER_AGENT
        _local.session = s
    return s


class UpstreamError(APIException):
    """A third-party service failed. `service` is reported to the client."""

    status_code = status.HTTP_502_BAD_GATEWAY
    default_code = "upstream_error"

    def __init__(self, service: str, message: str, status_code: Optional[int] = None):
        super().__init__(detail=message)
        self.service = service
        if status_code is not None:
            self.status_code = status_code


class UpstreamTimeout(UpstreamError):
    status_code = status.HTTP_504_GATEWAY_TIMEOUT
    default_code = "upstream_timeout"


class UpstreamUnavailable(UpstreamError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "upstream_unavailable"


class NotFound(APIException):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
    default_code = "not_found"


def get_json(
    service: str,
    url: str,
    params: Optional[dict] = None,
    timeout: float = 15.0,
    allow_client_errors: bool = False,
) -> Any:
    """GET a JSON document, translating every failure into an UpstreamError.

    With `allow_client_errors`, 4xx JSON bodies are returned to the caller
    (OSRM reports "NoRoute" as a 400 that callers want to turn into a 422).
    """
    started = time.perf_counter()
    try:
        resp = session().get(url, params=params, timeout=(4.0, timeout))
    except requests.Timeout as exc:
        logger.warning("%s timed out: %s", service, exc)
        raise UpstreamTimeout(service, f"{service} did not respond in time") from exc
    except requests.ConnectionError as exc:
        logger.warning("%s unreachable: %s", service, exc)
        raise UpstreamUnavailable(service, f"{service} is unreachable") from exc

    elapsed = time.perf_counter() - started
    if elapsed > 3:
        logger.info("%s answered HTTP %s in %.1f s", service, resp.status_code, elapsed)
    if resp.status_code == 429:
        raise UpstreamUnavailable(service, f"{service} rate limit reached, retry in a minute")
    if resp.status_code >= 500:
        raise UpstreamError(service, f"{service} returned HTTP {resp.status_code}")
    try:
        payload = resp.json()
    except ValueError as exc:
        raise UpstreamError(service, f"{service} returned a non-JSON response") from exc
    if resp.status_code >= 400 and not allow_client_errors:
        # Both OSRM and Open-Meteo explain 4xx errors in the body; keep that message.
        reason = payload.get("message") or payload.get("reason") if isinstance(payload, dict) else None
        raise UpstreamError(service, f"{service} rejected the request: {reason or resp.status_code}")
    return payload
