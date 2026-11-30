import { Camera, GeoJSONSource, Layer, Map, ViewAnnotation, type CameraRef, type LngLat, type LngLatBounds, type MapProps } from "@maplibre/maplibre-react-native";
import { useImperativeHandle, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { plannerMapStyle, plannerRegion, type PlannerMapProps } from "./plannerMapData";
import { routeColors, type Point } from "./routes";
import { palette } from "./ui";

const plainStyle: MapProps["mapStyle"] = {
  version: 8, sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": palette.paper } }],
};
const toLngLat = ({ longitude, latitude }: Point): LngLat => [longitude, latitude];
const toPoint = ([longitude, latitude]: LngLat): Point => ({ longitude, latitude });
const lineGeometry = (points: Point[]) => ({ type: "LineString" as const, coordinates: points.map(toLngLat) });
const rounded = { "line-cap": "round", "line-join": "round" } as const;

export default function PlannerMap({ ref, pins, paths, choices, selectedId, attributionBottom,
  onReady, onMove, onPickPoint, onPickRoute }: PlannerMapProps) {
  const camera = useRef<CameraRef>(null);
  const [basemapFailed, setBasemapFailed] = useState(false);
  useImperativeHandle(ref, () => ({
    focus: (point) => camera.current?.easeTo({ center: toLngLat(point), zoom: 15.5, duration: 350 }),
    fit: (points, padding) => {
      if (!points.length) return;
      const [longitude, latitude] = toLngLat(points[0]);
      const bounds: LngLatBounds = [longitude, latitude, longitude, latitude];
      for (const point of points) {
        bounds[0] = Math.min(bounds[0], point.longitude);
        bounds[1] = Math.min(bounds[1], point.latitude);
        bounds[2] = Math.max(bounds[2], point.longitude);
        bounds[3] = Math.max(bounds[3], point.latitude);
      }
      if (bounds[0] === bounds[2] && bounds[1] === bounds[3]) {
        camera.current?.easeTo({ center: toLngLat(points[0]), zoom: 16, padding, duration: 350 });
      } else camera.current?.fitBounds(bounds, { padding, duration: 400, easing: "ease" });
    },
  }), []);

  const pathsData = useMemo(() => ({ type: "FeatureCollection" as const,
    features: paths?.map(({ id, points }) => ({ type: "Feature" as const, id, properties: {}, geometry: lineGeometry(points) })) ?? [],
  }), [paths]);
  const routesData = useMemo(() => ({ type: "FeatureCollection" as const,
    features: choices?.map((choice) => ({ type: "Feature" as const, geometry: lineGeometry(choice.geometry),
      properties: { routeId: choice.id, color: routeColors[choice.labels[0]], selected: choice.id === selectedId },
    })) ?? [],
  }), [choices, selectedId]);

  return <Map style={StyleSheet.absoluteFill} mapStyle={basemapFailed ? plainStyle : plannerMapStyle}
    touchPitch={false} touchRotate={false} compass={false} scaleBar={false} logo={false}
    attribution={!basemapFailed} attributionPosition={{ right: 8, bottom: attributionBottom }}
    onDidFailLoadingMap={() => setBasemapFailed(true)} onDidFinishLoadingStyle={onReady}
    onRegionDidChange={({ nativeEvent }) => onMove(toPoint(nativeEvent.center))}
    onPress={({ nativeEvent }) => onPickPoint(toPoint(nativeEvent.lngLat))}>
    <Camera ref={camera} initialViewState={{ center: toLngLat(plannerRegion), zoom: 13.2 }} maxZoom={19} />
    <GeoJSONSource id="planner-paths" data={pathsData}>
      <Layer type="line" id="planner-path-lines" layout={rounded}
        paint={{ "line-color": "#626b69", "line-width": 2, "line-dasharray": [2, 2], "line-opacity": 0.75 }} />
    </GeoJSONSource>
    <GeoJSONSource id="planner-routes" data={routesData} onPress={onPickRoute ? (event) => {
      const routeId = event.nativeEvent.features[0]?.properties?.routeId;
      if (typeof routeId === "string") { event.stopPropagation(); onPickRoute(routeId); }
    } : undefined}>
      <Layer type="line" id="planner-alternatives" afterId="planner-path-lines" filter={["==", ["get", "selected"], false]}
        layout={rounded} paint={{ "line-color": ["get", "color"], "line-width": 4, "line-opacity": 0.76 }} />
      <Layer type="line" id="planner-route-casing" afterId="planner-alternatives" filter={["==", ["get", "selected"], true]}
        layout={rounded} paint={{ "line-color": "#fff", "line-width": 10 }} />
      <Layer type="line" id="planner-active-route" afterId="planner-route-casing" filter={["==", ["get", "selected"], true]}
        layout={rounded} paint={{ "line-color": ["get", "color"], "line-width": 6 }} />
    </GeoJSONSource>
    {pins.map((pin) => <ViewAnnotation key={pin.id} id={pin.id} lngLat={toLngLat(pin.point)}
      onPress={pin.onPress}>
      <View style={[pinStyle.badge, { backgroundColor: pin.color }]} accessible accessibilityLabel={pin.title}>
        <Text style={pinStyle.text}>{pin.text}</Text>
      </View>
    </ViewAnnotation>)}
  </Map>;
}

const pinStyle = StyleSheet.create({
  badge: { height: 30, width: 30, borderWidth: 2, borderColor: "#fff", borderRadius: 15,
    alignItems: "center", justifyContent: "center" },
  text: { color: "#fff", fontSize: 13, fontWeight: "800" },
});
