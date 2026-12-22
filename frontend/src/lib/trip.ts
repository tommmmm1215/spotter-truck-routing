import type { AnalyzeRequest, Place } from '../types';
import { localInputToIso, toLocalInput } from './format';

export interface PlaceValue {
  text: string;
  place: Place | null;
}

/** What the trip bar edits. `load` stays text so a half-typed number is not rewritten. */
export interface Trip {
  origin: PlaceValue;
  destination: PlaceValue;
  departure: string;
  load: string;
  interval: 10 | 25 | 50;
}

export interface Example {
  name: string;
  origin: Place;
  destination: Place;
}

export const EXAMPLES: Example[] = [
  {
    name: 'Chicago to Denver',
    origin: { label: 'Chicago, Illinois, US', lat: 41.8781, lon: -87.6298 },
    destination: { label: 'Denver, Colorado, US', lat: 39.7392, lon: -104.9903 },
  },
  {
    name: 'Dallas to Atlanta',
    origin: { label: 'Dallas, Texas, US', lat: 32.7767, lon: -96.797 },
    destination: { label: 'Atlanta, Georgia, US', lat: 33.749, lon: -84.388 },
  },
  {
    name: 'Seattle to Salt Lake City',
    origin: { label: 'Seattle, Washington, US', lat: 47.6062, lon: -122.3321 },
    destination: { label: 'Salt Lake City, Utah, US', lat: 40.7608, lon: -111.891 },
  },
];

export const asValue = (place: Place): PlaceValue => ({ text: place.label, place });

export function initialTrip(): Trip {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return {
    origin: asValue(EXAMPLES[0].origin),
    destination: asValue(EXAMPLES[0].destination),
    departure: toLocalInput(d),
    load: '32000',
    interval: 25,
  };
}

export function loadIsValid(load: string): boolean {
  const lb = Number(load);
  return load.trim() !== '' && Number.isFinite(lb) && lb >= 0 && lb <= 200_000;
}

/** The API request for a trip, or null while a field is still missing or invalid. */
export function toRequest(trip: Trip): AnalyzeRequest | null {
  if (!trip.origin.text.trim() || !trip.destination.text.trim() || !trip.departure || !loadIsValid(trip.load)) return null;
  return {
    origin: trip.origin.place ?? trip.origin.text.trim(),
    destination: trip.destination.place ?? trip.destination.text.trim(),
    departure_time: localInputToIso(trip.departure),
    load_weight_lb: Number(trip.load),
    checkpoint_interval_miles: trip.interval,
  };
}
