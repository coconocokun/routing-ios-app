import type { analyze, GPS } from "./analysis.ts";
import { distance, type Point, type project, type Route } from "./routes.ts";

export type NavigationMapMode = "follow" | "overview" | "explore";
export type NavigationMapProps = {
  route: Route;
  position?: Point;
  bearing: number;
  segments: ReturnType<typeof analyze>["traceSegments"];
  mode: NavigationMapMode;
  onExplore: () => void;
};

const radians = Math.PI / 180;
const normalize = (degrees: number) => (degrees + 360) % 360;

function bearingBetween(from: Point, to: Point) {
  const start = from.latitude * radians;
  const end = to.latitude * radians;
  const longitude = (to.longitude - from.longitude) * radians;
  return normalize(Math.atan2(Math.sin(longitude) * Math.cos(end),
    Math.cos(start) * Math.sin(end) - Math.sin(start) * Math.cos(end) * Math.cos(longitude)) / radians);
}

export function navigationBearing(route: Route, match?: ReturnType<typeof project>, fix?: GPS) {
  const course = fix?.heading_deg;
  if ((fix?.speed_mps ?? 0) >= 0.8 && course != null && Number.isFinite(course) && course >= 0 && course <= 360) {
    return normalize(course);
  }

  const index = match?.segmentIndex ?? 0;
  const segment = route.segments[index];
  const next = route.segments[index + 1];
  const remaining = distance(segment.start, segment.end) * (1 - (match?.fraction ?? 0));
  // Align with the upcoming leg near a corner when GPS has no usable course.
  const leg = remaining < 8 && next ? next : segment;
  return bearingBetween(leg.start, leg.end);
}

export function stableNavigationBearing(previous: number, next: number) {
  const change = (next - previous + 540) % 360 - 180;
  return Math.abs(change) < 8 ? previous : next;
}

export function navigationBounds(geometry: Point[]) {
  const [{ latitude, longitude }] = geometry;
  let west = longitude, south = latitude, east = longitude, north = latitude;
  for (const point of geometry) {
    west = Math.min(west, point.longitude);
    south = Math.min(south, point.latitude);
    east = Math.max(east, point.longitude);
    north = Math.max(north, point.latitude);
  }
  return { west, south, east, north };
}
