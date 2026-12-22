# Spotter Routing — Weather-Aware Truck Routing

A React + Django app that helps a truck driver pick the safest of three routes. Every route is
sampled every 10, 25 or 50 miles. Each checkpoint is scored with the **forecast for the hour the truck
actually reaches it**, adjusted for load weight, and the routes are ranked by Severe, High and average risk,
then travel time. A 0–48 h heatmap animates the weather along the whole corridor.

- **Live app:** https://spotter-weather-routing-soc1.onrender.com (Render free plan: the first visit after
  ~15 min idle wakes the service and takes about a minute)
- **Walkthrough (Loom):** https://www.loom.com/share/3b01bbc7f56f4abda0a5b9da17a9275d

All data is live from keyless public APIs: [OSRM](https://project-osrm.org/) (routing),
[Open-Meteo](https://open-meteo.com/) (hourly forecasts) and [Photon](https://photon.komoot.io/) (geocoding, with
Open-Meteo's geocoder as the fallback when Photon refuses a host, as it does Render).
Nothing is mocked or simulated. When an upstream fails, the API returns a 502/503/504 that names the service.
It never substitutes fake weather.

---

## What it does

| Requirement | Where |
| --- | --- |
| Origin, destination, departure time, load weight | Trip bar across the top, always editable. Place autocomplete, `lat, lon` input, and three example trips that run in one click |
| 3 route options from a routing API | `services/routing.py`: OSRM alternatives, plus lateral-waypoint detours when OSRM returns fewer than 3 |
| Weather every 10 / 25 / 50 mi at each checkpoint's ETA | `services/geo.py` (sampling, ETA) + `services/weather.py` (sampling the forecast at the ETA) |
| Risk from the rule table + load rules | `services/risk.py` (pure, exhaustively tested) |
| Recommend the best route | `services/ranking.py`, with a reason generated from the real comparison |
| Routes, checkpoints, risk, ETAs, summaries on a map | MapLibre map: route lines with a hover summary (distance, time, arrival, peak and average risk, miles per tier), checkpoints coloured by tier with ETA popups, and a card on the truck marker with wind, rain and snow at the chosen hour. **Deck** under the map: every route as a straight road over 0–48 h that widens and changes colour with the tier the truck meets, next to its worst wind, rain and snow. *Route details* opens the reasons, miles per tier, the drive road by road (click a road to zoom to it) and checkpoints to watch. *All checkpoints* opens the full table |
| Weather heatmap along the corridor, 0–48 h slider | Corridor grid from the API, scrubbed from the deck (drag, click or arrow keys); the browser blends hourly values with no requests per tick |

## Architecture

```text
React + TypeScript (Vite, Tailwind, MapLibre GL)              Django + DRF (stateless, no DB)
┌──────────────────────────────────────┐   POST /api/routes/analyze/   ┌──────────────────────────────────────────┐
│ TripBar ─ PlaceInput ─ examples      │ ────────────────────────────▶ │ serializers.py   validate inputs (400)   │
│ MapView     ─ routes, checkpoints,   │                               │ analysis.py      orchestrates:           │
│               heatmap, truck marker  │ ◀──────────────────────────── │   geocoding.py   Photon → Open-Meteo     │
│ Deck    (routes × 0–48 h, scrubber)  │   routes + checkpoints +      │   routing.py     OSRM, 3 distinct routes │
│ ResultsPanel / CheckpointsTable      │   ranking + heatmap grid      │   geo.py         Haversine, ETAs         │
└──────────────────────────────────────┘                               │   weather.py     Open-Meteo, batched     │
            GET /api/geocode/?q=   GET /api/health/                    │   risk.py        tiers + load rules      │
                                                                       │   ranking.py     metrics + recommendation│
                                                                       │   heatmap.py     corridor grid, 50 h     │
                                                                       └──────────────────────────────────────────┘
```

One analysis makes 1–5 OSRM requests and a few batched Open-Meteo requests (≤100 locations each, run in
parallel). Typical latency is 5–8 s on a cold cache and ~1 s on a warm one. Routes are cached for 30 min,
forecasts for 12 min and geocoding for 24 h.

## Risk rules

The brief's ranges share edges ("25–34", "0.10–0.25"), so the boundaries are resolved as **half-open
intervals: the lower bound belongs to the higher tier**. The exception is No Travel for rain and snow,
which the brief states as strictly greater (">1.00", ">3.0").

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| Wind (mph) | `< 25` | `[25, 35)` | `[35, 45)` | `[45, 55)` | `≥ 55` |
| Rain (in/hr) | `< 0.10` | `[0.10, 0.25)` | `[0.25, 0.50)` | `[0.50, 1.00]` | `> 1.00` |
| Snow (in/hr) | `< 0.5` | `[0.5, 1.0)` | `[1.0, 2.0)` | `[2.0, 3.0]` | `> 3.0` |

The checkpoint's base tier is the worst of the three. **Load rules** are then applied to sustained wind:

- `wind ≥ 55 mph` → No Travel for any load
- `45 ≤ wind < 55` and `load > 30,000 lb` → No Travel
- `35 ≤ wind < 45` and `load > 40,000 lb` → Severe

Load rules only raise a tier. Each checkpoint returns `base_risk_tier`, `final_risk_tier`,
`dominant_hazard` (`wind | rain | snow | none`) and `load_rule_triggered`. The rule text appears only when
the rule actually raised the tier.

**Wind:** the sustained 10 m wind (`wind_speed_10m`). Gusts (`wind_gusts_10m`) are shown but never used
for classification.

## Weather at the ETA

- `ETA = departure (UTC) + elapsed drive seconds at the milepost`. Elapsed time comes from OSRM's
  per-segment `duration` annotations, so slow city stretches and fast interstates are timed correctly.
  When annotations are missing, time is distributed in proportion to distance.
- Open-Meteo is called with `wind_speed_unit=mph` and `precipitation_unit=inch`. Every response is
  still checked against its `hourly_units`, and km/h, mm or cm would be converted explicitly
  (`units.py`; 1 km/h = 0.621371 mph, 1 mm = 0.0393701 in, 1 cm = 0.393701 in).
- **Time semantics:** wind is instantaneous, so it is interpolated linearly between the two
  surrounding hours. `rain + showers` and `snowfall` are sums over the *preceding* hour, so a truck at
  10:40 uses the value stamped 11:00 (the 10:00–11:00 bucket), which is already a rate in in/hr.
- Missing values are never treated as 0. A gap of ≤ 2 h is filled from neighbouring hours and marked
  `weather_status: "interpolated"`. Anything else is `"unavailable"`: that checkpoint has no tier, and
  its miles are reported as `unavailable_miles`.
- One request window covers departure through `max(longest ETA, departure + 48 h)`.

## Routes

1. OSRM `/route` with `alternatives=3` (`alternatives=true` caps the result at one alternative),
   `overview=full`, `geometries=geojson`, `steps=true`, `annotations=distance,duration`.
2. If fewer than 3 distinct routes come back, detours are forced through **deterministic waypoints
   perpendicular to the base route**: at 50%, then 35% and 65% of its length, offset 12% and 25% of the
   route length (bounded), on both sides.
   - Out-and-back spurs that OSRM produces at a snapped waypoint are cut.
   - A detour is rejected if it takes more than 1.6× the fastest route's time, or if ≥85% of either route
     lies within 1 mi of the other.
3. If the road network still doesn't yield 3 distinct routes, the API returns the ones that exist with
   a `notice`. It never invents geometry.

Distance is `meters / 1609.344`. Highway segments come from OSRM step `ref`s (`I 80` → `I-80`).

## Metrics and recommendation

Each checkpoint **owns the road halfway to its neighbours**. Owned miles are scaled so that
`low + moderate + high + severe + no_travel + unavailable` equals the route distance exactly.
`avg_risk_score` is the mile-weighted mean tier (0–4).

Ranking, best first:

1. Routes with **zero No Travel miles** beat every route that has any. Without this step, 1 mi of No
   Travel would beat 50 mi of Severe under a plain "fewest Severe miles" rule.
2. Fewest **Severe + No Travel** miles (ties: fewer No Travel miles).
3. Fewest **High** miles.
4. Lowest **average risk**.
5. Shortest **drive time**.

`recommendation_reason` cites the first criterion that separated #1 from #2, for example
*"Fewest Severe-or-worse miles: 0 mi vs 45 mi on Route #2 (via I-70 / I-76)."* If every route has No
Travel miles, it reads *"Best available — No Travel advisory active"*.

## Heatmap

- The backend builds a staggered grid of points (≤ 320) inside a 20–60 mi corridor around all three
  routes. Each point carries 50 hourly values (+0…+49 h) of `wind_mph`, `rain_inhr`, `snow_inhr` and the
  load-adjusted `risk_score`.
- `risk_score` is continuous, and its integer part always equals the tier.
- The browser blends the two surrounding hours for any slider position and pushes ~300 points to a
  MapLibre `heatmap` layer with `setData`, once per animation frame. Scrubbing makes **no HTTP
  requests**, and the hour lives outside React state, so only the log's playhead and readouts re-render.
- The kernel radius follows the grid spacing at every zoom, and the intensity is normalised
  (`layers.ts`), so colour reflects the value rather than the point density.
- Colour stops sit on the rule thresholds, and each tier keeps its own hue.
- The selected route's truck marker moves with the log's playhead.

## API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/health/` | Real reachability of `osrm`, `open_meteo`, `geocoding` (cached 30 s, `?fresh=1` bypasses). `503` if all down |
| `GET` | `/api/geocode/?q=` | Photon suggestions, Open-Meteo place search if Photon is unreachable; `lat, lon` is parsed locally |
| `POST` | `/api/routes/analyze/` | Full analysis (routes, checkpoints, ranking, advisory, heatmap, rules) |

If the server cannot reach Open-Meteo (it refuses some shared cloud IPs, Render's free tier among them),
`/analyze/` answers `503 forecasts_required` with the exact Open-Meteo requests it needs. The browser makes
them directly and resends the analysis with the raw responses in `forecasts`. The server parses and scores
them exactly like its own fetch. Nothing is synthesised: if neither side reaches Open-Meteo, the request fails.

```json
POST /api/routes/analyze/
{
  "origin": "Chicago, IL",                       // text, "41.88, -87.63", or {"lat", "lon", "label"}
  "destination": {"lat": 39.7392, "lon": -104.9903, "label": "Denver, CO"},
  "departure_time": "2026-12-18T08:00:00-06:00", // ISO 8601 with offset; stored as UTC
  "load_weight_lb": 42000,                        // 0..200,000
  "checkpoint_interval_miles": 25                 // 10 | 25 | 50
}
```

Errors return `{"error", "detail", "fields"?, "service"?}`:
- `400` invalid input (no timezone, interval not 10/25/50, departure outside −12 h…+7 days)
- `422` unknown place or no drivable route
- `502 / 503 / 504` upstream error, unavailable or timed out

## Run locally

Requirements: Python 3.11+ and Node 18+.

```bash
# Backend (http://127.0.0.1:8000)
cd backend
python -m venv venv
venv/Scripts/activate            # Windows; use `source venv/bin/activate` on macOS/Linux
pip install -r requirements-dev.txt
python manage.py runserver

# Frontend (http://localhost:5173, proxies /api to :8000)
cd frontend
npm install
npm run dev
```

There is no database and no migrations.

**Tests:** `cd backend && pytest` (131 tests, no network: every upstream is mocked).
**Type-check:** `cd frontend && npm run typecheck`.

## Deploy

The `Dockerfile` builds the React app and serves it from Django with WhiteNoise, so one service
hosts everything.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/tommmmm1215/spotter-truck-routing)

- **Render:** the button above, or *New → Blueprint →* select the repo (`render.yaml`). The secret key is
  generated by Render. On the free plan the service sleeps after ~15 min idle, so the first request
  after a pause takes about a minute.
- **Any Docker host:**
  `docker build -t spotter-routing . && docker run -p 8000:8000 -e DJANGO_SECRET_KEY=... -e DJANGO_ALLOWED_HOSTS=your.host spotter-routing`

Environment variables are listed in `backend/.env.example`. To host the frontend separately, set
`VITE_API_BASE_URL` at build time and `CORS_ALLOWED_ORIGINS` on the backend.

## Limitations and next steps

- **No truck-specific routing.** The public OSRM server uses a car profile, so there are no
  height/weight restrictions and travel times are car times. A self-hosted OSRM truck profile or a
  commercial HGV router can be swapped in via `OSRM_URL` or a new client in `routing.py`.
- **No hours-of-service rest stops.** ETAs assume continuous driving, which matters for trips longer than ~11 h.
- **Rate limits.** The public OSRM and Open-Meteo endpoints are for light use. Open-Meteo's free tier is
  non-commercial; set `OPEN_METEO_API_KEY` to use the customer endpoint.
- **Cache is per process.** It is an in-memory LocMem cache; use Redis when running several instances.
- **Forecast horizon.** Departure is limited to the next 7 days so every ETA plus 48 h stays inside the forecast.

## Project layout

```text
backend/
  config/                 settings (env-driven), urls (API + SPA fallback)
  routing_engine/
    services/             analysis, routing, geo, weather, risk, ranking, heatmap, geocoding, health, http, units
    tests/                risk boundaries, load rules, units, ETA sampling, weather timing, ranking, API
frontend/src/
  components/map/         MapView (single map instance), layers, popup, icon toolbar, map key (heatmap metric + legend)
  components/deck/        verdict, routes as straightened roads over 0–48 h, playhead scrubber, worst readings
  components/results/     route details drawer, checkpoints to watch
  components/layout/      trip bar, place autocomplete, service-health popover, help
  components/checkpoints/ Weather Checkpoints table
  lib/                    API client, palette, risk helpers, formatting
  hooks/                  theme, health polling, playback store
```
