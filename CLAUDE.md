# CLAUDE.md

Weather-aware truck routing: React + TypeScript + MapLibre frontend, Django + DRF backend (stateless,
no database). Take-home for Spotter; graded 40% routing/weather/risk/recommendation logic, 40% UI/map/
heatmap smoothness, 15% code quality, 5% docs. Correctness and real API data beat extra features.

## Commands

```bash
# Backend (from backend/, venv at backend/venv)
venv/Scripts/python -m pip install -r requirements-dev.txt
venv/Scripts/python manage.py runserver 127.0.0.1:8000      # API + built frontend if frontend/dist exists
venv/Scripts/python -m pytest                                # 128 tests, all upstreams mocked
venv/Scripts/python manage.py check

# Frontend (from frontend/)
npm install
npm run dev          # http://localhost:5173, proxies /api -> :8000
npm run typecheck    # tsc --noEmit
npm run build        # tsc + vite build -> frontend/dist (served by Django/WhiteNoise)

# Production image (repo root)
docker build -t spotter-routing . && docker run -p 8000:8000 -e DJANGO_SECRET_KEY=x -e DJANGO_ALLOWED_HOSTS=localhost spotter-routing
```

There are no migrations. `DATABASES = {}` and only `staticfiles`, `corsheaders`, `rest_framework` and `routing_engine` are installed.

## Architecture map

Backend `backend/routing_engine/services/`. Every module except views is plain Python that can be tested without HTTP:

| Module | Responsibility |
| --- | --- |
| `analysis.py` | Orchestrator: resolve → routes → checkpoints → one batched forecast fetch → assess → metrics → rank → heatmap |
| `routing.py` | OSRM client, `RouteOption`, lateral-waypoint detours, overlap de-dup, `highway_segments`, 30 min cache |
| `geo.py` | `Track` (cumulative Haversine miles + OSRM segment seconds), `sample_checkpoints`, `remove_backtracks`, RDP `simplify`, `SpatialIndex` |
| `weather.py` | Open-Meteo batching (100 loc/request, 4 threads), grid snapping (0.05° → coarser if > 450 cells), 12 min cache, `sample_at` |
| `risk.py` | `Scale` tables, `assess()`, load rules, continuous `risk_score` (heatmap only) |
| `ranking.py` | Mile attribution, `ranking_key`, `explain`, `advisory` |
| `heatmap.py` | Corridor lattice (≤ 320 points), 50 hourly values per point |
| `http.py` | Pooled session + retries; `UpstreamError` (502), `UpstreamUnavailable` (503), `UpstreamTimeout` (504), `NotFound` (422) |
| `geocoding.py` / `health.py` / `units.py` | Photon with Open-Meteo geocoding fallback (Photon refuses Render) + "lat, lon" / live upstream checks / unit conversion |

Endpoints (`routing_engine/urls.py`): `GET /api/health/`, `GET /api/geocode/?q=`, `POST /api/routes/analyze/`.
Error bodies are uniform via `routing_engine/exceptions.py`. Non-API paths serve `frontend/dist/index.html`.

Frontend `frontend/src/`:

- `App.tsx` owns state. The map is **never unmounted**: the checkpoints tab overlays it.
- `components/map/MapView.tsx` creates one MapLibre instance. A theme change calls
  `setStyle(basemap, { transformStyle: carryOverAppLayers })` so app sources and layers (prefix `sr-`)
  and the camera survive. Don't recreate the map.
- `hooks/usePlayback.ts` keeps the forecast hour in an external store (`timeline`). The map subscribes
  imperatively and calls `setData` at most once per animation frame. Never put the hour in React state at App level.
- `lib/palette.ts` holds the WebGL colour literals. Keep them in sync with the CSS variables in `index.css`.
- Thresholds are **not** duplicated in TS. `lib/risk.ts#scaleScore` reads `analysis.rules` from the API.

## Rules that are easy to get wrong

- Tier boundaries are half-open, lower bound inclusive: wind `[25,35) [35,45) [45,55) ≥55`;
  rain `[0.10,0.25) [0.25,0.50) [0.50,1.00] >1.00`; snow `[0.5,1.0) [1.0,2.0) [2.0,3.0] >3.0`.
  The top of rain and snow is strictly greater (1.00 and 3.0 are Severe).
- Load rules use **sustained** wind only (`wind_speed_10m`); gusts are informational.
  `>30,000` and `>40,000` are strict. Load rules only raise tiers. `load_rule_triggered` is set only
  when the rule raised the tier (55 mph at 0 lb is already No Travel by weather, so it stays `null`).
- Precipitation from Open-Meteo is the sum over the **preceding** hour. A truck at 10:40 uses index
  k+1 (11:00). Wind is interpolated between k and k+1. See `weather.sample_at`.
- Missing forecast values are never 0. A gap of ≤ 2 h → `interpolated`; otherwise `unavailable`
  (`risk: null`, miles go to `unavailable_miles`).
- Ranking key: `(has_no_travel, severe+no_travel, no_travel, high, avg_risk, duration)`. A route with any
  No Travel miles never beats one without. Rounded values are compared so float noise can't decide.
- Tier miles are scaled to sum to the OSRM distance exactly (midpoint ownership between checkpoints).
- Open-Meteo refuses Render's shared IP. The server then answers `503 forecasts_required` and the browser
  relays the raw Open-Meteo responses (`lib/api.ts#relayForecasts`, `weather.fetch_hourly(relayed=...)`).
  The relay must request **every** cell, not only cache misses: the retry can hit another gunicorn worker.
- Never add synthetic or simulated routes or weather. Fewer than 3 routes → return them with a `notice`.
  Upstream failures surface as 5xx.

## Conventions

- Python: type hints, dataclasses, module docstrings explain the *why*. New behaviour needs a test in
  `routing_engine/tests/` (mock `_query`, `get_json` or `analysis.fetch_hourly`; tests never hit the network).
- TypeScript: strict mode. API shapes live in `src/types.ts` and must mirror `analysis.py`.
- UI language is US highway signage: Overpass (the open Highway Gothic cut), uppercase bold headings and
  labels, `tabular-nums` (`.num`) on metrics, squared corners (`.panel` 10px, fields and buttons `rounded-md`).
  Guide-sign green `--sign` for the navbar, presets and the A marker. Yellow `--accent` is the only CTA colour
  (black ink on it). Routes go by rank: blue, brown, magenta (validated for CVD). Interstate, US and state
  shields come from `ui/Shield.tsx`, mileposts from `ui/MileMarker.tsx`, the truck card is a black VMS board.
- Risk tiers are never colour alone: `lib/glyph.ts` gives each a sign shape (Low circle, Moderate/High/Severe
  diamond, No Travel octagon with a bar). Use `TierBadge` / `TierGlyph` in React and `tierGlyphSvg` in popups.
- Accent or tier colour used as *text* goes through `--accent-text` / `--tier-N-text` (WCAG AA 4.5:1). The base
  colours are for fills, lines and the map. Keyboard focus uses the global `:focus-visible` ring.
  Inline separators use `<Sep />` (`.sep` in HTML strings), not a `·` character.
- Every badge or alert must derive from API data. No hard-coded status strings.
- Layout (`App.tsx`) is a ruled grid, not cards floating on the map: column 1 (280 px) holds words, column 2
  pictures. Row 1 = sidebar | map; row 2 = the trip log (`components/logbook`), whose route labels sit under the
  sidebar and whose hour axis starts where the map does. Keep that alignment. The only boxes on the map are
  the map key (a one-line strip, bottom-left) and the icon toolbar. Must work at 1366×640. Map area comes first:
  keep the navbar at 44 px and log rows at 34 px, and don't add decoration (textures, shimmer, plates on headings).
  Sidebar sections are separated by hairlines, not boxes.
- The trip log draws each route on five tier lanes (No Travel on top) with a step line, so tier reads from
  position as well as colour. Hour ownership is half-way between checkpoints, as in `checkpointAt`.
