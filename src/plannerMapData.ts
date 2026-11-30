import type { Ref } from "react";
import type { Point, Route } from "./routes";
import { palette } from "./ui";

export const plannerMapStyle = process.env.EXPO_PUBLIC_PLANNER_MAP_STYLE_URL?.trim() || "https://tiles.openfreemap.org/styles/liberty";
export const plannerRegion = { latitude: 37.772, longitude: -122.482, latitudeDelta: 0.023, longitudeDelta: 0.023 };
export const endpointBadges = {
  start: { text: "A", color: palette.green },
  destination: { text: "B", color: "#ad4635" },
} as const;

type Padding = { top: number; bottom: number; left: number; right: number };
export type PlannerMapHandle = {
  focus: (point: Point) => void;
  fit: (points: Point[], padding: Padding) => void;
};

export type PlannerMapProps = {
  ref?: Ref<PlannerMapHandle>;
  pins: { id: string; point: Point; title: string; text: string; color: string; onPress?: () => void }[];
  paths?: { id: string; points: Point[] }[];
  choices?: Route[];
  selectedId?: string;
  attributionBottom: number;
  onReady: () => void;
  onMove: (point: Point) => void;
  onPickPoint: (point: Point) => void;
  onPickRoute?: (id: string) => void;
};
