import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "./i18n";
import { Icon } from "./icons";
import { Press } from "./Press";
import { fonts, radius, type as typeScale, useColors, TOUCH } from "./theme";

/** A secondary screen: a back button, its name set large, and its content (scrolling unless `fixed`). */
export function Screen({ title, children, fixed }: { title: string; children: ReactNode; fixed?: boolean }) {
  const { c } = useColors();
  const { t, rtl } = useI18n();
  const insets = useSafeAreaInsets();
  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <Press
        to={0.9}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        accessibilityRole="button"
        accessibilityLabel={t.close}
        hitSlop={8}
        style={[styles.back, { backgroundColor: c.faint }]}
      >
        <View style={{ transform: [{ scaleX: rtl ? 1 : -1 }] }}>
          <Icon name="chevron" color={c.ink} size={20} />
        </View>
      </Press>
      <Text style={[typeScale(rtl).display, { color: c.ink }]} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
  return (
    <View style={[styles.root, { backgroundColor: c.paper }]}>
      {header}
      {fixed ? (
        <View style={[styles.root, { paddingBottom: insets.bottom }]}>{children}</View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]}>
          {children}
        </ScrollView>
      )}
    </View>
  );
}

/** A titled group inside a screen. */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  const { c } = useColors();
  const { rtl } = useI18n();
  return (
    <View style={styles.section}>
      {title ? <Text style={[typeScale(rtl).label, styles.sectionTitle, { color: c.muted }]}>{title}</Text> : null}
      {children}
    </View>
  );
}

/** A raised surface that groups rows or holds one panel of content. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useColors();
  return <View style={[styles.card, { backgroundColor: c.raised, borderColor: c.rule }, style]}>{children}</View>;
}

/** A hairline between the rows of a card. */
export function Divider() {
  const { c } = useColors();
  return <View style={[styles.divider, { backgroundColor: c.rule }]} />;
}

/**
 * A row with a switch. `lead` sits before the text (a small cue, kept from screen readers); `term` follows the label
 * in Arabic, for an English reader who knows the rule by its Arabic name.
 */
export function Toggle({ label, term, help, value, disabled, lead, onChange }: { label: string; term?: string; help: string; value: boolean; disabled?: boolean; lead?: ReactNode; onChange: (on: boolean) => void }) {
  const { c } = useColors();
  const { rtl } = useI18n();
  const ts = typeScale(rtl);
  return (
    <View style={[styles.row, disabled && styles.off]}>
      {lead ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {lead}
        </View>
      ) : null}
      <View style={styles.grow}>
        <View style={styles.label}>
          <Text style={[ts.body, { color: c.ink }]}>{label}</Text>
          {term ? <Text style={[ts.small, { fontFamily: fonts.arabic, color: c.muted }]}>{term}</Text> : null}
        </View>
        <Text style={[ts.small, { color: c.muted }]}>{help}</Text>
      </View>
      <Switch value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: c.fill }} accessibilityLabel={label} accessibilityHint={help} />
    </View>
  );
}

/** A row that leads somewhere, with a line under its label for where it leads (`help`). */
export function Link({ label, help, onPress }: { label: string; help?: string; onPress: () => void }) {
  const { c } = useColors();
  const { rtl } = useI18n();
  const ts = typeScale(rtl);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityHint={help} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.grow}>
        <Text style={[ts.body, { color: c.ink }]}>{label}</Text>
        {help ? <Text style={[ts.small, { color: c.muted }]}>{help}</Text> : null}
      </View>
      <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
        <Icon name="chevron" color={c.muted} size={18} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10 },
  grow: { flex: 1, gap: 2 },
  off: { opacity: 0.45 },
  /** A label and its Arabic term: the term wraps as a whole, never mid-phrase. */
  label: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 10 },
  header: { paddingHorizontal: 20, paddingBottom: 14, gap: 14, alignItems: "flex-start" },
  back: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 20, gap: 30, paddingTop: 6 },
  section: { gap: 10 },
  sectionTitle: { paddingHorizontal: 4 },
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
});
