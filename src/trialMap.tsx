import { useMemo, useRef } from "react";
import { View } from "react-native";
import { heatColor } from "./charts";
import MapView, { Marker, Polyline, type MapHandle } from "./map";
import { routeColors } from "./routes";
import { traceLines, type TrialMapProps } from "./trialMapData";
import { palette, styles } from "./ui";

export default function TrialMap({ route, trace, segments, cursor, follow, onSelectSegment }: TrialMapProps) {
  const map = useRef<MapHandle>(null);
  const heat = Boolean(onSelectSegment);
  const lines = useMemo(() => heat ? segments.map(({ start, end, bpm }) => ({ points: [start, end], color: heatColor(bpm) })) :
    traceLines(segments).map((points) => ({ points, color: palette.green })), [heat, segments]);

  return <View style={styles.map}><MapView ref={map} style={{ flex: 1 }}
    initialRegion={{ ...route.geometry[0], latitudeDelta: 0.012, longitudeDelta: 0.012 }}
    region={follow && cursor ? { ...cursor, latitudeDelta: 0.004, longitudeDelta: 0.004 } : undefined}
    onMapReady={() => map.current?.fitToCoordinates([...route.geometry, ...trace.map((fix) => fix.point)],
      { animated: false, edgePadding: { left: 25, right: 25, top: 30, bottom: 30 } })}>
    <Polyline coordinates={route.geometry} strokeColor={routeColors[route.labels[0]]} strokeWidth={3} lineDashPattern={[6, 5]} />
    {lines.map(({ points, color }, index) => <Polyline key={index} coordinates={points} strokeWidth={5} strokeColor={color}
      tappable={heat} onPress={onSelectSegment ? () => onSelectSegment(index) : undefined} />)}
    {cursor && <Marker coordinate={cursor} pinColor={palette.green} title={heat ? "Selected segment" : "Replay position"} />}
  </MapView></View>;
}
