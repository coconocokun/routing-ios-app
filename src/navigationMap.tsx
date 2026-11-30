import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Marker, Polyline, type MapHandle } from "./map";
import { navigationBounds, type NavigationMapProps } from "./navigationMapData";
import { endpointBadges } from "./plannerMapData";
import { routeColors } from "./routes";
import { traceLines } from "./trialMapData";
import { palette } from "./ui";

const padding = { left: 30, right: 30, top: 40, bottom: 72 };

export default function NavigationMap({ route, position, segments, mode }: NavigationMapProps) {
  const map = useRef<MapHandle>(null);
  const [ready, setReady] = useState(false);
  const focus = { ...(position ?? route.geometry[0]), latitudeDelta: 0.002, longitudeDelta: 0.002 };
  const { west, south, east, north } = navigationBounds(route.geometry);
  useEffect(() => {
    if (ready && mode === "overview") map.current?.fitToCoordinates([
      { latitude: south, longitude: west }, { latitude: north, longitude: east },
    ], { edgePadding: padding, animated: true });
  }, [ready, mode, west, south, east, north]);

  return <View style={StyleSheet.absoluteFill}>
    <MapView ref={map} style={{ flex: 1 }} initialRegion={focus} region={mode === "follow" ? focus : undefined}
      onMapReady={() => setReady(true)}>
      {traceLines(segments.slice(-500)).map((line, index) =>
        <Polyline key={index} coordinates={line} strokeColor={palette.green} strokeWidth={4} />)}
      <Polyline coordinates={route.geometry} strokeColor="#fff" strokeWidth={10} />
      <Polyline coordinates={route.geometry} strokeColor={routeColors[route.labels[0]]} strokeWidth={6} />
      <Marker coordinate={route.geometry[route.geometry.length - 1]} title="Destination" pinColor={endpointBadges.destination.color} />
      {position && <Marker coordinate={position} title="Last accepted location" pinColor="#164dad" />}
    </MapView>
  </View>;
}
