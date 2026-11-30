import { defaultRouteOptions, type RouteOptions } from "./routeOptions.ts";
import { studyRouteParameters, summarizeRoute, walkingCostSlopeAtZero, type Route, type RouteLabel, type Segment } from "./routes.ts";

class MinHeap<T extends { priority: number }> {
  private items: T[] = [];

  push(item: T) {
    const items = this.items;
    let index = items.length;
    items.push(item);
    while (index > 0) {
      const parent = (index - 1) >>> 1;
      if (items[parent].priority <= item.priority) break;
      items[index] = items[parent];
      index = parent;
    }
    items[index] = item;
  }

  pop(): T | undefined {
    const items = this.items;
    const first = items[0];
    const last = items.pop();
    if (!last || !items.length) return first;
    let index = 0;
    while (index * 2 + 1 < items.length) {
      let child = index * 2 + 1;
      if (child + 1 < items.length && items[child + 1].priority < items[child].priority) child++;
      if (last.priority <= items[child].priority) break;
      items[index] = items[child];
      index = child;
    }
    items[index] = last;
    return first;
  }
}

type Adjacency = Map<string, Segment[]>;
type Path = { node: string; meters: number; energy: number; edge?: Segment; previous?: Path };
type QueuedPath = Path & { priority: number };
const distanceTolerance = 1e-6;
const meanTolerance = 1e-9;
const maxSearchLabels = 50_000;

function adjacency(segments: Segment[], key: "from" | "to"): Adjacency {
  const result: Adjacency = new Map();
  for (const edge of segments) {
    const list = result.get(edge[key]);
    if (list) list.push(edge);
    else result.set(edge[key], [edge]);
  }
  return result;
}

// Search from the destination on incoming edges. The edge cost still uses its original travel direction.
function pathsTo(incoming: Adjacency, destination: string, weight: "meters" | "energy",
  edgeEnergy = (edge: Segment) => edge.cost * edge.meters) {
  const start = { node: destination, meters: 0, energy: 0, priority: 0 };
  const best = new Map<string, QueuedPath>([[destination, start]]);
  const queue = new MinHeap<QueuedPath>();
  queue.push(start);
  const tiebreak = weight === "meters" ? "energy" : "meters";
  for (let path = queue.pop(); path; path = queue.pop()) {
    if (best.get(path.node) !== path) continue;
    for (const edge of incoming.get(path.node) ?? []) {
      const next = { node: edge.from, meters: path.meters + edge.meters,
        energy: path.energy + edge.cost * edge.meters, edge, previous: path };
      const priority = weight === "meters" ? next.meters : path.priority + edgeEnergy(edge);
      const prior = best.get(next.node);
      if (prior && (prior.priority < priority ||
          (prior.priority === priority && prior[tiebreak] <= next[tiebreak]))) continue;
      const entry = { ...next, priority };
      best.set(next.node, entry);
      queue.push(entry);
    }
  }
  return best;
}

function unpack(path: Path) {
  const segments: Segment[] = [];
  for (let step: Path | undefined = path; step?.edge; step = step.previous) segments.push(step.edge);
  return segments;
}

function visits(path: Path, node: string) {
  for (let step: Path | undefined = path; step; step = step.previous) {
    if (step.node === node) return true;
  }
  return false;
}

function averageEnergyPath(segments: Segment[], from: string, to: string, distances: Map<string, QueuedPath>,
  shortest: Path, minEnergy: Path, maxDetourPercent: number, gradeConstrained: Segment[] | undefined) {
  // The shortest-distance search already breaks equal-distance ties on energy.
  if (maxDetourPercent === 0) return { segments: unpack(shortest), exhausted: false };
  const limit = shortest.meters * (1 + maxDetourPercent / 100) + distanceTolerance;
  let best = { meters: shortest.meters, mean: shortest.energy / shortest.meters, segments: unpack(shortest) };
  const improves = (meters: number, mean: number) => meters <= limit &&
    (mean < best.mean - meanTolerance || (Math.abs(mean - best.mean) <= meanTolerance && meters < best.meters));
  const consider = (prefix: Path | undefined, suffix: Path | undefined) => {
    const meters = (prefix?.meters ?? 0) + (suffix?.meters ?? 0);
    const mean = ((prefix?.energy ?? 0) + (suffix?.energy ?? 0)) / meters;
    if (!improves(meters, mean)) return;
    if (prefix && suffix) {
      const visited = new Set<string>();
      for (let step: Path | undefined = prefix; step; step = step.previous) visited.add(step.node);
      for (let step = suffix.previous; step; step = step.previous) if (visited.has(step.node)) return;
    }
    best = { meters, mean, segments: [...(prefix ? unpack(prefix).reverse() : []), ...(suffix ? unpack(suffix) : [])] };
  };
  consider(undefined, minEnergy);
  if (gradeConstrained) {
    const meters = gradeConstrained.reduce((sum, edge) => sum + edge.meters, 0);
    const mean = gradeConstrained.reduce((sum, edge) => sum + edge.cost * edge.meters, 0) / meters;
    if (improves(meters, mean)) best = { meters, mean, segments: gradeConstrained };
  }

  const usable = segments.filter(({ to: node, meters }) => {
    const remaining = distances.get(node);
    return remaining && meters + remaining.meters <= limit;
  });
  const elevationEnergy = new Map<string, number>();
  for (const edge of usable) {
    elevationEnergy.set(edge.from, walkingCostSlopeAtZero * edge.elevationStart);
    elevationEnergy.set(edge.to, walkingCostSlopeAtZero * edge.elevationEnd);
  }
  // The elevation term cancels at intermediate nodes. Removing it gives a tighter bound on hilly routes.
  const elevationChange = (from: string, to: string) => elevationEnergy.get(to)! - elevationEnergy.get(from)!;
  const adjustedCost = (edge: Segment) => edge.cost - elevationChange(edge.from, edge.to) / edge.meters;
  const costFloor = usable.reduce((cost, edge) => Math.min(cost, adjustedCost(edge)), Infinity);
  const excess = pathsTo(adjacency(usable, "to"), to, "energy", (edge) => (adjustedCost(edge) - costFloor) * edge.meters);
  const outgoing = adjacency(usable, "from");
  const lowerBound = (node: string, meters: number, energy: number, minimumMeters: number) => {
    const residual = energy - costFloor * meters + elevationChange(node, to) + excess.get(node)!.priority;
    return costFloor + residual / (residual < 0 ? minimumMeters : limit);
  };
  const cannotImprove = (bound: number, meters: number) => bound > best.mean + meanTolerance ||
    (bound >= best.mean - meanTolerance && meters >= best.meters - distanceTolerance);

  const queue = new MinHeap<QueuedPath>();
  queue.push({ node: from, meters: 0, energy: 0, priority: lowerBound(from, 0, 0, shortest.meters) });
  let labels = 1;
  for (let path = queue.pop(); path; path = queue.pop()) {
    if (cannotImprove(path.priority, path.meters + distances.get(path.node)!.meters)) continue;
    consider(path, excess.get(path.node));
    for (const edge of outgoing.get(path.node) ?? []) {
      const meters = path.meters + edge.meters;
      const minimumMeters = meters + distances.get(edge.to)!.meters;
      if (minimumMeters > limit) continue;
      const energy = path.energy + edge.cost * edge.meters;
      if (edge.to === to) {
        consider({ node: to, meters, energy, edge, previous: path }, undefined);
        continue;
      }
      const priority = lowerBound(edge.to, meters, energy, minimumMeters);
      if (cannotImprove(priority, minimumMeters) || visits(path, edge.to)) continue;
      if (++labels > maxSearchLabels) return { segments: best.segments, exhausted: true };
      queue.push({ node: edge.to, meters, energy, priority, edge, previous: path });
    }
  }
  return { segments: best.segments, exhausted: false };
}

function constrainedPath(segments: Segment[], from: string, to: string, limit: number) {
  const { minDownhillGrade, maxUphillGrade } = studyRouteParameters;
  const allowed = segments.filter(({ grade }) => grade >= minDownhillGrade && grade <= maxUphillGrade);
  const incoming = adjacency(allowed, "to");
  const distances = pathsTo(incoming, to, "meters");
  // Different addition orders of the same edge lengths can differ by floating-point roundoff.
  limit += distanceTolerance;
  if ((distances.get(from)?.meters ?? Infinity) > limit) return {};
  const energies = pathsTo(incoming, to, "energy");
  const minEnergy = energies.get(from)!;
  if (minEnergy.meters <= limit) return { segments: unpack(minEnergy) };

  const outgoing = adjacency(allowed, "from");
  const start = { node: from, meters: 0, energy: 0, priority: minEnergy.energy };
  const queue = new MinHeap<QueuedPath>();
  const frontier = new Map<string, QueuedPath[]>([[from, [start]]]);
  queue.push(start);
  let labels = 1;
  for (let path = queue.pop(); path; path = queue.pop()) {
    if (!frontier.get(path.node)?.includes(path)) continue;
    if (path.node === to) return { segments: unpack(path).reverse() };
    for (const edge of outgoing.get(path.node) ?? []) {
      const meters = path.meters + edge.meters;
      if (meters + (distances.get(edge.to)?.meters ?? Infinity) > limit) continue;
      const energy = path.energy + edge.cost * edge.meters;
      const existing = frontier.get(edge.to) ?? [];
      // A longer label can still win on energy, so keep both when neither dominates the other.
      if (existing.some((label) => label.meters <= meters && label.energy <= energy)) continue;
      if (++labels > maxSearchLabels) return { exhausted: true };
      const next = { node: edge.to, meters, energy, edge, previous: path,
        priority: energy + energies.get(edge.to)!.energy };
      frontier.set(edge.to, [...existing.filter((label) => label.meters < meters || label.energy < energy), next]);
      queue.push(next);
    }
  }
  return {};
}

export function findStudyRoutes(segments: Segment[], from: string, to: string, options: RouteOptions = defaultRouteOptions) {
  const incoming = adjacency(segments, "to");
  const distances = pathsTo(incoming, to, "meters");
  const shortest = distances.get(from);
  if (!shortest?.edge) throw new Error("No walking route connects these points with usable terrain data.");
  const energy = pathsTo(incoming, to, "energy").get(from)!;
  const { energyMode, maxDetourPercent } = options;
  const constrained = constrainedPath(segments, from, to, shortest.meters * studyRouteParameters.maxDetour);
  const average = energyMode === "average"
    ? averageEnergyPath(segments, from, to, distances, shortest, energy, maxDetourPercent, constrained.segments) : undefined;
  const routes: Route[] = [];
  const add = (id: string, label: RouteLabel, path: Segment[]) => {
    const identical = routes.find((route) => route.segments.length === path.length &&
      route.segments.every((edge, index) => edge.from === path[index].from && edge.to === path[index].to));
    const route = identical ?? summarizeRoute(id, path);
    route.labels.push(label);
    if (!identical) routes.push(route);
  };
  add("shortest", "Shortest", unpack(shortest));
  if (average) add("minimum-average-energy", "Lowest J/kg/m", average.segments);
  else add("minimum-energy", "Minimum energy", unpack(energy));
  if (constrained.segments) add("grade-constrained", "Grade constrained", constrained.segments);
  const warnings = [];
  if (average?.exhausted) warnings.push("The average-energy search reached its processing limit. Showing the best route found within your distance limit.");
  if (constrained.exhausted) warnings.push("The grade-constrained search reached its processing limit.");
  else if (!constrained.segments) warnings.push("No route meets the grade and detour limits.");
  const warning = warnings.join(" ") || undefined;
  return { candidates: routes, choices: routes, warning };
}
