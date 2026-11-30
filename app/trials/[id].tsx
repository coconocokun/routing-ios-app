import Slider from "@react-native-community/slider";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Platform, Pressable, Text, View } from "react-native";
import { analysisVersion, analyze, policy, walkDuration } from "../../src/analysis";
import { Scatter, heatColor, legend } from "../../src/charts";
import { database, deleteTrial, readTrial, write } from "../../src/db";
import { exportWalk } from "../../src/export";
import TrialMap from "../../src/trialMap";
import { Body, Button, Card, Label, MapAttribution, Metric, Notice, Screen, Title, confirmAction, displayStatus, duration, message, palette, styles } from "../../src/ui";
import { command } from "../../src/watch";

const tabs = ["Overview", "Replay", "HR map", "HR vs distance", "HR vs slope", "Data quality"] as const;
type Tab = typeof tabs[number];
type Walk = NonNullable<Awaited<ReturnType<typeof readTrial>>>;
const number = (value: number | null | undefined, digits = 0) => value == null ? "—" : value.toFixed(digits);

export default function ReviewTrial() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [walk, setWalk] = useState<Walk | null>();
  const [tab, setTab] = useState<Tab>("Overview");
  const [replayAt, setReplayAt] = useState<number>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [lag, setLag] = useState(0);
  const [showExports, setShowExports] = useState(false);
  const refresh = useCallback(async () => {
    try { setWalk(await readTrial(id)); } catch (error) { setProblem(message(error)); }
  }, [id]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  const waiting = walk?.trial.status === "sync_pending";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(refresh, 3700);
    return () => clearInterval(timer);
  }, [waiting, refresh]);
  const analysis = useMemo(() => walk ? analyze(walk.gps, walk.hr, walk.events, walk.route, lag) : null, [walk, lag]);
  if (!walk || !analysis) return <Screen><Title>Review trial</Title><Body>{walk === null ? "Trial unavailable." : "Loading trial…"}</Body>
    {problem ? <Notice>{problem}</Notice> : null}</Screen>;
  const { trial, route, routes } = walk;
  const { summary, aligned, trace } = analysis;
  const elapsed = trial.phone_started_at_ms !== null && trial.phone_stopped_at_ms !== null ?
    walkDuration(walk.events, trial.phone_started_at_ms, trial.phone_stopped_at_ms) : null;
  const open = ["preparing", "recording", "paused"].includes(trial.status);
  const distinct = (value: number | null) => value === null ? "—" : `${Math.round(value * 100)}%`;
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setProblem("");
    try { await work(); } catch (error) { setProblem(message(error)); }
    finally { setBusy(false); }
  };
  const saveTitle = (input: string | null) => {
    const title = input?.trim().slice(0, 80);
    if (!title) return;
    void run(async () => {
      await write(await database(), async (tx) => {
        await tx.runAsync("UPDATE trials SET title = ? WHERE id = ?", title, id);
      });
      await refresh();
    });
  };
  const rename = () => {
    if (Platform.OS === "web") saveTitle(window.prompt("Rename trial. Use a neutral title.", trial.title));
    else Alert.prompt("Rename trial", "Use a neutral title.", saveTitle, "plain-text", trial.title);
  };
  const remove = () => confirmAction("Delete this trial?", trial.mode === "paired"
    ? "The app will remove its local records and request deletion from the Watch. Shared copies and Apple Health workouts are managed separately."
    : "The app will remove its local records. Downloaded or shared copies are managed separately.", "Cancel", "Delete trial",
    () => void run(async () => {
      await deleteTrial(id);
      if (trial.mode === "paired") await command("DELETE", id).catch(() => false);
      router.replace("/trials");
    }));
  const exportDetails = "The full ZIP includes exact locations, UTC times and raw readings. The reduced ZIP includes route metrics and any heart-rate readings.";
  const share = () => {
    if (Platform.OS === "web") { setShowExports(!showExports); return; }
    Alert.alert("Share trial export", exportDetails, [
      { text: "Cancel", style: "cancel" },
      { text: "Without exact locations", onPress: () => void run(() => exportWalk(walk, false, lag)) },
      { text: "Full ZIP", onPress: () => void run(() => exportWalk(walk, true, lag)) },
    ]);
  };

  return <Screen>
    <Title>{trial.title}</Title>
    <Body>{route.labels.join(" · ")} · {displayStatus(trial.status)}{trial.mode === "gps" ? " · GPS-only test" : ""}</Body>
    {trial.mode === "demo" && <Notice>Synthetic demo. All measurements are simulated.</Notice>}
    {trial.reason || problem ? <Notice>{problem || trial.reason}</Notice> : null}
    {waiting && <Card>
      <Body>The Watch import is waiting for a matching final manifest and sample series. You can review available data.</Body>
      <Button title="Retry Watch sync" disabled={busy} secondary onPress={() => run(async () => {
        await command("STOP", id);
        if (!await command("SYNC_REQUEST", id)) throw new Error("Open the companion app on the paired Watch and try again.");
      })} />
    </Card>}
    {open && <Button title="Open current walk" onPress={() => router.replace({ pathname: "/navigate", params: { id } })} />}
    <View style={styles.row}>
      {tabs.map((name) => <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: tab === name }}
        onPress={() => { setReplayAt(undefined); setTab(name); }} style={{ paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10,
          backgroundColor: tab === name ? palette.green : palette.mint }}>
        <Text style={{ color: tab === name ? "white" : palette.green, fontWeight: "700" }}>{name}</Text>
      </Pressable>)}
    </View>
    {tab === "Overview" && <>
      <Card><Label>Observed walk</Label>
        <View style={styles.row}>
          <Metric label="distance" value={`${number(summary.meters / 1000, 2)} km`} />
          <Metric label="elapsed time" value={elapsed ? duration(elapsed.wall) : "—"} />
          <Metric label="active time" value={elapsed ? duration(elapsed.active) : "—"} />
          <Metric label="speed with GPS coverage" value={summary.averageSpeedMps === null ? "—" : `${number(summary.averageSpeedMps, 2)} m/s`} />
          <Metric label="mean HR" value={number(summary.meanBpm)} />
          <Metric label="median HR" value={number(summary.medianBpm)} />
          <Metric label="max HR" value={number(summary.maxBpm)} />
        </View>
      </Card>
      <Card><Label>Planned route</Label>
        <Body>{(route.meters / 1000).toFixed(2)} km · {route.gain.toFixed(0)} m ascent · {route.loss.toFixed(0)} m descent</Body>
        <Body>Predicted {route.total.toFixed(0)} J/kg total · {route.mean.toFixed(2)} J/kg/m</Body>
        <Body>{new Date(trial.created_at_ms).toLocaleString(undefined, { timeZone: trial.timezone })} · {trial.timezone}</Body>
        {trial.participant && <Body>Participant {trial.participant}</Body>}
      </Card>
      {!open && <>
        <Button title="Export ZIP" onPress={share} disabled={busy} />
        {showExports && <Card>
          <Body>{exportDetails}</Body>
          <Button title="Without exact locations" secondary disabled={busy} onPress={() => run(() => exportWalk(walk, false, lag))} />
          <Button title="Full ZIP" secondary disabled={busy} onPress={() => run(() => exportWalk(walk, true, lag))} />
        </Card>}
        <Button title="Rename trial" onPress={rename} secondary disabled={busy} />
        <Button title="Delete trial" onPress={remove} secondary disabled={busy} />
      </>}
    </>}
    {(tab === "Replay" || tab === "HR map") && <TraceView key={tab} walk={walk} data={analysis} heat={tab === "HR map"}
      replayAt={replayAt} onReplay={(time) => { setReplayAt(time); setTab("Replay"); }} />}
    {tab === "HR vs distance" && <Card>
      <Label>Heart rate by distance walked</Label>
      <Scatter xTitle="Observed distance (m)" yTitle="Heart rate (bpm)" points={aligned.flatMap((sample) =>
        sample.meters === null ? [] : [{ x: sample.meters, y: sample.bpm,
          label: `${sample.meters.toFixed(0)} m · ${sample.bpm.toFixed(0)} bpm` }])} />
      <Body>Matched GPS coverage {distinct(summary.matchedFraction)} · mean {number(summary.meanBpm)} · median {number(summary.medianBpm)} · max {number(summary.maxBpm)} bpm</Body>
    </Card>}
    {tab === "HR vs slope" && <>
      <Card><Label>Heart rate and signed grade</Label>
        <Scatter xTitle="Observed distance (m)" yTitle="Heart rate (bpm)" points={aligned.flatMap((row) =>
          row.meters === null ? [] : [{ x: row.meters, y: row.bpm }])} />
        <Scatter xTitle="Observed distance (m)" yTitle="Signed grade (%)" color="#9a561a" points={trace.flatMap((fix) =>
          fix.grade === null ? [] : [{ x: fix.meters, y: fix.grade * 100 }])} />
        <Body>Grade is estimated from {routes.demVersion} over a {policy.gradeWindowM} m window where the trace matches the planned corridor.</Body>
      </Card>
      <Card><Label>Grade and delayed heart rate</Label>
        <View style={styles.row}>{[0, 15, 30, 60].map((value) => <Button key={value} title={`${value}s lag`} secondary={value !== lag} onPress={() => setLag(value)} />)}</View>
        <Scatter key={lag} xTitle="Signed grade (%)" yTitle="Heart rate (bpm)" points={aligned.flatMap((row) =>
          row.grade === null ? [] : [{ x: row.grade * 100, y: row.bpm }])} />
        <Body>{summary.gradePairs} valid pairs · {lag} s lag</Body>
      </Card>
    </>}
    {tab === "Data quality" && <Card>
      <Label>Coverage and provenance</Label>
      <Body>{summary.acceptedGpsCount} of {summary.gpsCount} GPS fixes used · {summary.hrCount} Watch readings imported</Body>
      <Body>{distinct(summary.matchedFraction)} HR matched · {summary.gradePairs} grade pairs · {distinct(summary.offRouteFraction)} of accepted fixes off route</Body>
      <Body>{summary.gpsBreakCount} trace breaks · longest HR gap {number(summary.longestHrGapS, 1)} s</Body>
      {elapsed && <Body>Paused time {duration(elapsed.paused)}</Body>}
      <Body>Algorithm {routes.algorithm} · graph {routes.graphVersion} · elevation {routes.demVersion}</Body>
      <Body>Analysis {analysisVersion} · HR alignment requires nearby GPS and a Watch clock probe with at most {policy.clockMaxUncertaintyMs / 1000} s uncertainty.</Body>
      {walk.events.filter((event) => ["pause", "resume", "off_route", "location_error", "location_unavailable", "recovered", "error"].includes(event.type)).map((event, i) =>
        <Body key={i}>{new Date(event.observed_at_ms).toLocaleTimeString()} · {event.device} · {event.type.replaceAll("_", " ")}</Body>)}
    </Card>}
  </Screen>;
}

type Analysis = ReturnType<typeof analyze>;
function TraceView({ walk, data, heat, replayAt, onReplay }: {
  walk: Walk; data: Analysis; heat: boolean; replayAt?: number; onReplay: (time: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [follow, setFollow] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>();
  const start = walk.trial.phone_started_at_ms ?? data.trace[0]?.observed_at_ms ?? 0;
  const stop = walk.trial.phone_stopped_at_ms ?? data.trace.at(-1)?.observed_at_ms ?? start;
  const total = Math.max(0, stop - start);
  const [elapsed, setElapsed] = useState(() => Math.max(0, Math.min(total, (replayAt ?? start) - start)));
  const selected = selectedIndex === undefined ? undefined : data.traceSegments[selectedIndex];
  const time = selected?.midpointMs ?? start + elapsed;
  const cursor = data.interpolate(time);
  useEffect(() => {
    if (!playing) return;
    const tick = setInterval(() => setElapsed((value) => Math.min(total, value + 250 * rate)), 250);
    return () => clearInterval(tick);
  }, [playing, rate, total]);
  useEffect(() => { if (playing && elapsed >= total) setPlaying(false); }, [elapsed, total, playing]);
  const nearest = data.aligned.reduce<(typeof data.aligned)[number] | null>((best, sample) =>
    sample.meters !== null && (!best || Math.abs(sample.time - time) < Math.abs(best.time - time)) ? sample : best, null);
  const accuracy = data.trace.reduce<(typeof data.trace)[number] | null>((best, row) =>
    !best || Math.abs(row.observed_at_ms - time) < Math.abs(best.observed_at_ms - time) ? row : best, null);
  return <Card>
    <Label>{heat ? "Observed heart rate (bpm)" : "Trace replay"}</Label>
    {data.trace.length ? <TrialMap route={walk.route} trace={data.trace} segments={data.traceSegments}
      cursor={(!heat || selected) ? cursor?.point : undefined} follow={follow}
      onSelectSegment={heat ? setSelectedIndex : undefined} /> : <Body>No usable GPS fixes for this trial.</Body>}
    {data.trace.length > 0 && !walk.routes.demo && <MapAttribution />}
    {heat ? <>
      <View style={styles.row}>{legend.map(([value, label]) => <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <View style={{ width: 11, height: 11, backgroundColor: heatColor(value), borderRadius: 3 }} /><Body>{label}</Body>
      </View>)}</View>
      <Body>Same scale across trials. Colors use nearby observed readings within {policy.heatMs / 1000} s of both segment ends.</Body>
      {selected ? <>
        <Body>{duration(Math.max(0, selected.midpointMs - start))} into the walk · {selected.bpm === null ?
          "No reliable HR for this segment" : `${number(selected.bpm)} bpm observed`}</Body>
        <Button title="Replay this segment" secondary onPress={() => onReplay(selected.midpointMs)} />
      </> : data.traceSegments.length > 0 && <Body>Tap a segment to inspect its reading and open it in replay.</Body>}
    </> : <>
      {Platform.OS === "web"
        ? <input type="range" aria-label="Replay time" value={elapsed} min={0} max={Math.max(1, total)}
          onChange={(event) => setElapsed(event.currentTarget.valueAsNumber)} disabled={!data.trace.length} style={{ accentColor: palette.green }} />
        : <Slider accessibilityLabel="Replay time" value={elapsed} minimumValue={0} maximumValue={Math.max(1, total)}
          onValueChange={setElapsed} disabled={!data.trace.length} minimumTrackTintColor={palette.green} />}
      <Body>{duration(elapsed)} / {duration(total)} · {new Date(time).toLocaleTimeString(undefined, { timeZone: walk.trial.timezone })}</Body>
      <Body>{cursor ? `${number(cursor.meters)} m walked · GPS accuracy ${number(accuracy?.horizontal_accuracy_m)} m` :
        "Position unavailable during this interval."}</Body>
      {cursor && nearest && Math.abs(nearest.time - time) <= policy.heatMs && <Body>{number(nearest.bpm)} bpm · observed</Body>}
      <View style={styles.row}>
        <Button title={playing ? "Pause" : "Play"} disabled={!total || !data.trace.length} onPress={() => {
          if (!playing && elapsed >= total) setElapsed(0);
          setPlaying(!playing);
        }} />
        {[1, 2, 5].map((speed) => <Button key={speed} title={`${speed}×`} secondary={rate !== speed} onPress={() => setRate(speed)} />)}
      </View>
      <Button title={follow ? "Keep map fixed" : "Follow replay position"} secondary onPress={() => setFollow(!follow)} />
      <Body>Dashed line shows the plan. Gaps in the solid trace indicate missing or paused intervals.</Body>
    </>}
  </Card>;
}
