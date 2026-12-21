import { StyleSheet, Text, View } from "react-native";
import { GroupBadge, Legend, usePronunciationSummary } from "../src/reader/pronunciation";
import { CHECKING_PRESETS, enabledGroups } from "../src/recite/pronunciation";
import type { PronGroup } from "../src/recite/pronunciation";
import { useRecite } from "../src/recite/store";
import { useI18n } from "../src/ui/i18n";
import { Icon } from "../src/ui/icons";
import { Card, Divider, Screen, Section, Toggle } from "../src/ui/Screen";
import { setSettings, useSettings } from "../src/ui/settings";
import { type as typeScale, useColors } from "../src/ui/theme";

/** Pronunciation Mode: one switch, then six checks in two plain groups, how they look, and what they are not. */
export default function Pronunciation() {
  const { c } = useColors();
  const { t, rtl } = useI18n();
  const ts = typeScale(rtl);
  const s = useSettings();
  const summary = usePronunciationSummary();
  const reciting = useRecite((r) => r.status !== "idle" && r.status !== "error");
  const groups = enabledGroups(s.pronunciationGroups);
  const set = (g: PronGroup, on: boolean) =>
    setSettings({ pronunciationGroups: on ? [...groups, g] : groups.filter((x) => x !== g) });
  const rows = (list: PronGroup[]) =>
    list.map((g, i) => (
      <View key={g}>
        {i ? <Divider /> : null}
        <Toggle
          label={t.groups[g].name}
          term={t.groups[g].term || undefined}
          help={t.groups[g].about}
          value={groups.includes(g)}
          disabled={!s.pronunciation}
          lead={<GroupBadge group={g} />}
          onChange={(on) => set(g, on)}
        />
      </View>
    ));
  return (
    <Screen title={t.pronunciationTitle}>
      <Section title={t.activeLevel(t.levels[s.checkingLevel])}>
        <Card>
          <Toggle label={t.checkPronunciation} help={s.pronunciation ? summary : t.checkPronunciationHelp} value={s.pronunciation} onChange={(pronunciation) => setSettings(
            pronunciation && !groups.length ? { pronunciation, pronunciationGroups: [...CHECKING_PRESETS.normal.groups] } : { pronunciation }
          )} />
        </Card>
        {reciting ? <Text style={[ts.small, styles.aside, { color: c.muted }]}>{t.appliesNext}</Text> : null}
      </Section>
      <Section title={t.whatToCheck}>
        <Card>{rows(["letters", "vowels", "madd"])}</Card>
      </Section>
      <Section title={t.tajweed}>
        <Card>{rows(["tafkheem", "ghunna", "qalqalah"])}</Card>
      </Section>
      <Section title={t.onThePage}>
        <Legend />
        <View style={styles.aside}>
          <Icon name="spark" color={c.muted} size={16} />
          <Text style={[ts.small, styles.grow, { color: c.muted }]}>{t.practiceNote}</Text>
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  aside: { flexDirection: "row", gap: 8, paddingHorizontal: 4, alignItems: "flex-start" },
  grow: { flex: 1 },
});
