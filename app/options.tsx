import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Switch, TextInput, View } from "react-native";
import { readRouteOptions, saveRouteOptions } from "../src/db";
import { parseDetourPercent, type RouteOptions } from "../src/routeOptions";
import { Body, Button, Card, Label, Notice, Screen, message, palette, styles } from "../src/ui";

export default function Options() {
  const [energyMode, setEnergyMode] = useState<RouteOptions["energyMode"]>();
  const [detour, setDetour] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let mounted = true;
    void readRouteOptions().then((options) => {
      if (!mounted) return;
      setEnergyMode(options.energyMode);
      setDetour(String(options.maxDetourPercent));
    }).catch((error: unknown) => { if (mounted) setProblem(message(error)); });
    return () => { mounted = false; };
  }, []);

  const maxDetourPercent = parseDetourPercent(detour);
  const save = async () => {
    if (!energyMode || maxDetourPercent === undefined || saving) return;
    setSaving(true);
    setProblem("");
    try {
      await saveRouteOptions({ energyMode, maxDetourPercent });
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (error) { setProblem(message(error)); }
    finally { setSaving(false); }
  };

  return <Screen>
    {problem ? <Notice>{problem}</Notice> : null}
    {energyMode ? <>
      <Card>
        <View style={optionsStyles.switchRow}>
          <View style={optionsStyles.switchText}>
            <Label>Minimize average energy per meter</Label>
            <Body>{energyMode === "average" ? "Lowest average energy (J/kg/m)" : "Lowest total energy (J/kg)"}</Body>
          </View>
          <Switch accessibilityLabel="Minimize average energy per meter" value={energyMode === "average"} disabled={saving}
            onValueChange={(enabled) => setEnergyMode(enabled ? "average" : "total")} trackColor={{ true: palette.green }} />
        </View>
      </Card>
      <Card>
        <Label>Maximum extra distance (%)</Label>
        <Body>How much farther the average-energy route can be than the shortest route.</Body>
        <TextInput accessibilityLabel="Maximum extra distance (%)" style={styles.input} inputMode="decimal"
          value={detour} onChangeText={setDetour} editable={!saving} />
        {maxDetourPercent === undefined && <Notice>Enter a percentage of 0 or more.</Notice>}
      </Card>
      <Button title={saving ? "Saving…" : "Save options"} disabled={saving || maxDetourPercent === undefined}
        onPress={() => void save()} />
    </> : !problem && <Body>Loading options…</Body>}
  </Screen>;
}

const optionsStyles = StyleSheet.create({
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  switchText: { flex: 1, gap: 4 },
});
