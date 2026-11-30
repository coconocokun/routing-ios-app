export type RouteOptions = { energyMode: "total" | "average"; maxDetourPercent: number };

export const defaultRouteOptions: RouteOptions = { energyMode: "total", maxDetourPercent: 30 };

export function parseDetourPercent(input: string) {
  const value = input.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return undefined;
  const percent = Number(value);
  return Number.isFinite(percent) ? percent : undefined;
}
