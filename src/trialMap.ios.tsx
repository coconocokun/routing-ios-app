import { Camera, GeoJSONSource, Layer, Map, type LngLat, type LngLatBounds, type MapProps } from "@maplibre/maplibre-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { heatColor } from "./charts";
import { routeColors, type Point } from "./routes";
import { traceLines, type TrialMapProps } from "./trialMapData";
import { Body, palette, styles } from "./ui";

const styleUrl = process.env.EXPO_PUBLIC_TRIAL_MAP_STYLE_URL?.trim() || "https://tiles.openfreemap.org/styles/positron";
const localStyle: MapProps["mapStyle"] = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": palette.paper } }],
};
const padding = { left: 25, right: 25, top: 30, bottom: 30 };
const roundedLine = { "line-cap": "round", "line-join": "round" } as const;
const emptySource = { type: "FeatureCollection" as const, features: [] };
const toLngLat = ({ longitude, latitude }: Point): LngLat => [longitude, latitude];

export default function TrialMap({ route, trace, segments, cursor, follow, onSelectSegment }: TrialMapProps) {
  const [basemapFailed, setBasemapFailed] = useState(false);
  const heat = Boolean(onSelectSegment);
  const bounds = useMemo(() => {
    const [longitude, latitude] = toLngLat(route.geometry[0]);
    const bounds: LngLatBounds = [longitude, latitude, longitude, latitude];
    for (const point of [...route.geometry, ...trace.map((fix) => fix.point)]) {
      bounds[0] = Math.min(bounds[0], point.longitude);
      bounds[1] = Math.min(bounds[1], point.latitude);
      bounds[2] = Math.max(bounds[2], point.longitude);
      bounds[3] = Math.max(bounds[3], point.latitude);
    }
    return bounds;
  }, [route.geometry, trace]);
  const planned = useMemo(() => ({ type: "LineString" as const, coordinates: route.geometry.map(toLngLat) }), [route.geometry]);
  const observed = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: (heat ? segments.map(({ start, end, bpm }) => ({ points: [start, end], color: heatColor(bpm) })) :
      traceLines(segments).map((points) => ({ points, color: palette.green }))).map(({ points, color }, index) => ({
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: points.map(toLngLat) },
      properties: { index, color },
    })),
  }), [heat, segments]);

  return <>
    <View style={styles.map}>
      <Map style={{ flex: 1 }} mapStyle={basemapFailed ? localStyle : styleUrl} attribution={!basemapFailed}
        onDidFailLoadingMap={() => setBasemapFailed(true)}>
        <Camera initialViewState={{ bounds, padding }} maxZoom={19}
          center={follow && cursor ? toLngLat(cursor) : undefined} zoom={follow && cursor ? 16 : undefined} duration={0} />
        <GeoJSONSource id="planned-route" data={planned}>
          <Layer id="planned-line" type="line" layout={roundedLine} paint={{ "line-color": routeColors[route.labels[0]],
            "line-width": 3, "line-dasharray": [2, 1.7] }} />
        </GeoJSONSource>
        <GeoJSONSource id="observed-trace" data={observed} onPress={onSelectSegment ? ({ nativeEvent }) => {
          const index = nativeEvent.features[0]?.properties?.index;
          if (typeof index === "number") onSelectSegment(index);
        } : undefined}>
          <Layer id="observed-outline" type="line" afterId="planned-line" layout={roundedLine}
            paint={{ "line-color": "#fff", "line-width": 7 }} />
          <Layer id="observed-line" type="line" afterId="observed-outline" layout={roundedLine}
            paint={{ "line-color": ["get", "color"], "line-width": 5 }} />
        </GeoJSONSource>
        <GeoJSONSource id="review-position" data={cursor ? { type: "Point", coordinates: toLngLat(cursor) } : emptySource}>
          <Layer id="review-position-dot" type="circle" afterId="observed-line" paint={{ "circle-color": palette.green,
            "circle-radius": 6, "circle-stroke-width": 2, "circle-stroke-color": "#fff" }} />
        </GeoJSONSource>
      </Map>
    </View>
    {basemapFailed && <Body>Basemap unavailable. Showing the planned route and recorded trace.</Body>}
  </>;
}
