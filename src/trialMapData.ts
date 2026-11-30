import type { analyze } from "./analysis";
import type { Point, Route } from "./routes";

type Analysis = ReturnType<typeof analyze>;
type TraceSegment = Analysis["traceSegments"][number];

export type TrialMapProps = {
  route: Route;
  trace: Analysis["trace"];
  segments: TraceSegment[];
  cursor?: Point;
  follow: boolean;
  onSelectSegment?: (index: number) => void;
};

export function traceLines(segments: readonly TraceSegment[]) {
  const lines: Point[][] = [];
  for (const { start, end } of segments) {
    const line = lines.at(-1);
    // Reference equality preserves gaps between separate fixes with equal coordinates.
    if (line && line.at(-1) === start) line.push(end);
    else lines.push([start, end]);
  }
  return lines;
}
