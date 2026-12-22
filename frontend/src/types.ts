// Shapes returned by the Django API (backend/routing_engine/services/analysis.py).

export type Tier = 0 | 1 | 2 | 3 | 4;
export type Hazard = 'wind' | 'rain' | 'snow' | 'none';
export type WeatherStatus = 'ok' | 'interpolated' | 'unavailable';

export interface Place {
  label: string;
  lat: number;
  lon: number;
}

export interface Weather {
  wind_mph: number | null;
  gust_mph: number | null;
  rain_inhr: number | null;
  snow_inhr: number | null;
  temperature_f: number | null;
  weather_code: number | null;
  weather_status: WeatherStatus;
}

export interface Risk {
  wind_tier: Tier;
  rain_tier: Tier;
  snow_tier: Tier;
  base_risk_tier: Tier;
  base_risk_label: string;
  final_risk_tier: Tier;
  final_risk_label: string;
  dominant_hazard: Hazard;
  load_rule_triggered: string | null;
  risk_score: number;
}

export interface Checkpoint {
  index: number;
  milepost: number;
  lat: number;
  lon: number;
  elapsed_seconds: number;
  eta_utc: string;
  kind: 'origin' | 'checkpoint' | 'destination';
  weather: Weather;
  weather_status: WeatherStatus;
  risk: Risk | null;
  segment_miles: number;
}

export interface RouteMetrics {
  low_miles: number;
  moderate_miles: number;
  high_miles: number;
  severe_miles: number;
  no_travel_miles: number;
  unavailable_miles: number;
  avg_risk_score: number | null;
  peak_risk_tier: Tier | null;
  peak_risk_label: string | null;
  peak_wind_mph: number | null;
  peak_gust_mph: number | null;
  peak_rain_inhr: number | null;
  peak_snow_inhr: number | null;
  load_rule_checkpoints: number;
  checkpoint_count: number;
}

/** One stretch of the drive on a single road. */
export interface ItineraryLeg {
  road: string;
  start_mile: number;
  end_mile: number;
  start_seconds: number;
  end_seconds: number;
}

export interface RouteResult {
  id: string;
  name: string;
  source: 'osrm' | 'osrm_alternative' | 'lateral_waypoint';
  distance_miles: number;
  duration_seconds: number;
  arrival_utc: string;
  highway_segments: { name: string; miles: number }[];
  itinerary: ItineraryLeg[];
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  geometry_elapsed_seconds: number[];
  checkpoints: Checkpoint[];
  metrics: RouteMetrics;
  rank: 1 | 2 | 3;
  recommended: boolean;
  recommendation_reason: string | null;
}

export interface Scale {
  unit: string;
  moderate: number;
  high: number;
  severe: number;
  no_travel: number;
  no_travel_inclusive: boolean;
}

export interface Rules {
  tiers: { tier: Tier; label: string }[];
  wind: Scale;
  rain: Scale;
  snow: Scale;
  load_rules: string[];
}

export interface HeatmapProps {
  wind_mph: (number | null)[];
  rain_inhr: (number | null)[];
  snow_inhr: (number | null)[];
  risk_score: (number | null)[];
}

export interface Heatmap {
  start_utc: string;
  hours: number;
  departure_offset_hours: number;
  spacing_miles: number;
  corridor_radius_miles: number;
  points: GeoJSON.FeatureCollection<GeoJSON.Point, HeatmapProps>;
}

export interface Advisory {
  level: 'clear' | 'caution' | 'severe' | 'no_travel' | 'unknown';
  title: string;
  message: string;
  peak_risk_tier: Tier | null;
}

export interface Analysis {
  query: {
    origin: Place;
    destination: Place;
    departure_utc: string;
    load_weight_lb: number;
    checkpoint_interval_miles: 10 | 25 | 50;
  };
  routes: RouteResult[];
  recommended_route_id: string;
  advisory: Advisory;
  notice: string | null;
  heatmap: Heatmap;
  rules: Rules;
  generated_at: string;
}

export interface AnalyzeRequest {
  origin: string | Place;
  destination: string | Place;
  departure_time: string;
  load_weight_lb: number;
  checkpoint_interval_miles: 10 | 25 | 50;
  /** Open-Meteo responses fetched by the browser after a 503 `forecasts_required`. */
  forecasts?: RelayedForecasts;
}

/** What the server asks the browser to fetch when it cannot reach Open-Meteo itself. */
export interface ForecastRequest {
  url: string;
  chunks: { cells: [number, number][]; params: Record<string, string> }[];
}

export interface RelayedForecasts {
  cells: [number, number][];
  locations: unknown[];
}

export type ServiceStatus = 'ok' | 'down';

export interface Health {
  status: 'ok' | 'degraded' | 'down';
  services: Record<'osrm' | 'open_meteo' | 'geocoding', {
    status: ServiceStatus;
    latency_ms: number;
    detail: string | null;
    /** Set by the frontend when the server is refused but this browser can reach the service. */
    via_browser?: boolean;
  }>;
  checked_at: string;
}

export type Metric = 'risk' | 'wind' | 'rain' | 'snow';
export type Theme = 'light' | 'dark';
