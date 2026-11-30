import { Camera, GeoJSONSource, Layer, Map, ViewAnnotation, type CameraRef, type LngLat, type MapProps } from "@maplibre/maplibre-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { navigationBounds, stableNavigationBearing, type NavigationMapProps } from "./navigationMapData";
import { endpointBadges, plannerMapStyle } from "./plannerMapData";
import { routeColors, type Point } from "./routes";
import { traceLines } from "./trialMapData";
import { palette } from "./ui";

const localStyle: MapProps["mapStyle"] = {
  version: 8, sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": palette.paper } }],
};
const toLngLat = ({ longitude, latitude }: Point): LngLat => [longitude, latitude];
const roundLine = { "line-cap": "round", "line-join": "round" } as const;
const overviewPadding = { top: 42, right: 40, bottom: 76, left: 40 };
const followZoom = 17.8;
const followPitch = 35;

export default function NavigationMap({ route, position, bearing, segments, mode, onExplore }: NavigationMapProps) {
  const camera = useRef<CameraRef>(null);
  const [basemapFailed, setBasemapFailed] = useState(false);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [height, setHeight] = useState(0);
  const lastBearing = useRef<number | undefined>(undefined);
  const { latitude, longitude } = position ?? route.geometry[0];
  const { west, south, east, north } = navigationBounds(route.geometry);

  useEffect(() => {
    const view = camera.current;
    if (!view || !height || !styleLoaded) return;
    if (mode === "explore") {
      lastBearing.current = undefined;
      return;
    }
    if (mode === "overview") {
      lastBearing.current = undefined;
      // MapLibre calculates bounds against the current orientation before applying camera options.
      void view.setStop({ bearing: 0, pitch: 0 });
      view.fitBounds([west, south, east, north], { padding: overviewPadding, duration: 550, easing: "ease" });
    }
  }, [mode, west, south, east, north, height, styleLoaded]);

  useEffect(() => {
    if (mode !== "follow" || !height || !styleLoaded || !camera.current) return;
    const previous = lastBearing.current;
    const heading = stableNavigationBearing(previous ?? bearing, bearing);
    lastBearing.current = heading;
    camera.current.easeTo({ center: [longitude, latitude], bearing: heading, zoom: followZoom, pitch: followPitch,
      padding: { top: Math.round(height * 0.28) }, duration: previous === undefined ? 650 : 450 });
  }, [mode, latitude, longitude, bearing, height, styleLoaded]);

  const planned = { type: "LineString" as const, coordinates: route.geometry.map(toLngLat) };
  const observed = { type: "MultiLineString" as const, coordinates: traceLines(segments.slice(-500)).map((line) => line.map(toLngLat)) };

  return <View style={StyleSheet.absoluteFill} onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
    <Map style={StyleSheet.absoluteFill} mapStyle={basemapFailed ? localStyle : plannerMapStyle}
      compass compassPosition={{ right: 12, top: 12 }} scaleBar={false} logo={false} touchPitch={false}
      attribution={!basemapFailed} attributionPosition={{ left: 8, bottom: 8 }}
      onDidFinishLoadingStyle={() => setStyleLoaded(true)}
      onDidFailLoadingMap={() => { setStyleLoaded(false); setBasemapFailed(true); }}
      onRegionWillChange={({ nativeEvent }) => { if (mode !== "explore" && nativeEvent.userInteraction) onExplore(); }}>
      <Camera ref={camera} maxZoom={19} initialViewState={{ center: [longitude, latitude], zoom: followZoom,
        bearing: mode === "follow" ? bearing : 0, pitch: mode === "follow" ? followPitch : 0 }} />
      <GeoJSONSource id="navigation-trace" data={observed}>
        <Layer id="navigation-trace-line" type="line" layout={roundLine} paint={{ "line-color": palette.green, "line-width": 4 }} />
      </GeoJSONSource>
      <GeoJSONSource id="navigation-route" data={planned}>
        <Layer id="navigation-route-outline" type="line" afterId="navigation-trace-line" layout={roundLine}
          paint={{ "line-color": "#fff", "line-width": 11 }} />
        <Layer id="navigation-route-line" type="line" afterId="navigation-route-outline" layout={roundLine}
          paint={{ "line-color": routeColors[route.labels[0]], "line-width": 7 }} />
      </GeoJSONSource>
      <ViewAnnotation id="navigation-destination" lngLat={toLngLat(route.geometry[route.geometry.length - 1])}>
        <View style={styles.destination} accessible accessibilityLabel="Destination">
          <Text style={styles.destinationText}>{endpointBadges.destination.text}</Text>
        </View>
      </ViewAnnotation>
      {position && <ViewAnnotation id="navigation-position" lngLat={toLngLat(position)}>
        <View style={styles.position} accessible accessibilityLabel="Last accepted location">
          {mode === "follow" ? <Svg width={22} height={22} viewBox="0 0 24 24">
            <Path d="M12 3 20 20 12 16 4 20Z" fill="#fff" stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
          </Svg> : <View style={styles.positionDot} />}
        </View>
      </ViewAnnotation>}
    </Map>
  </View>;
}

const styles = StyleSheet.create({
  position: { width: 36, height: 36, borderRadius: 18, borderColor: "#fff", borderWidth: 3,
    backgroundColor: "#164dad", alignItems: "center", justifyContent: "center" },
  positionDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#fff" },
  destination: { width: 30, height: 30, borderRadius: 15, borderColor: "#fff", borderWidth: 2,
    backgroundColor: endpointBadges.destination.color, alignItems: "center", justifyContent: "center" },
  destinationText: { color: "#fff", fontSize: 14, fontWeight: "800" },
});
