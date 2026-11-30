import "maplibre-gl/dist/maplibre-gl.css";
import { Fragment, useImperativeHandle, useRef } from "react";
import MapView, { Marker, Polyline, type MapHandle } from "./map.web";
import { plannerMapStyle, plannerRegion, type PlannerMapProps } from "./plannerMapData";
import { routeColors } from "./routes";

export default function PlannerMap({ ref, pins, paths, choices, selectedId, attributionBottom,
  onReady, onMove, onPickPoint, onPickRoute }: PlannerMapProps) {
  const map = useRef<MapHandle>(null);
  useImperativeHandle(ref, () => ({
    focus: (point) => map.current?.animateToRegion({ ...point, latitudeDelta: 0.008, longitudeDelta: 0.008 }),
    fit: (points, padding) => map.current?.fitToCoordinates(points, { edgePadding: padding, animated: true }),
  }), []);
  const selected = choices?.find((choice) => choice.id === selectedId);

  return <MapView ref={map} initialRegion={plannerRegion} vectorStyleUrl={plannerMapStyle} zoomControlEnabled={false}
    onMapReady={onReady} onRegionChangeComplete={onMove} onPress={({ nativeEvent }) => onPickPoint(nativeEvent.coordinate)}
    legalLabelInsets={{ left: 0, right: 0, top: 0, bottom: attributionBottom }}>
    {paths?.map(({ id, points }) => <Polyline key={id} coordinates={points} strokeColor="#626b69" strokeWidth={2}
      lineDashPattern={[4, 4]} />)}
    <Fragment key={selectedId}>
      {choices?.filter((choice) => choice !== selected).map((choice) => <Polyline key={choice.id}
        coordinates={choice.geometry} strokeColor={routeColors[choice.labels[0]]} strokeWidth={4} strokeOpacity={0.76}
        tappable={Boolean(onPickRoute)} onPress={() => onPickRoute?.(choice.id)} />)}
      {selected && <>
        <Polyline coordinates={selected.geometry} strokeColor="#fff" strokeWidth={10} />
        <Polyline coordinates={selected.geometry} strokeColor={routeColors[selected.labels[0]]} strokeWidth={6} />
      </>}
    </Fragment>
    {pins.map((pin) => <Marker key={pin.id} coordinate={pin.point} title={pin.title} pinColor={pin.color}
      badge={pin.text} onPress={pin.onPress} />)}
  </MapView>;
}
