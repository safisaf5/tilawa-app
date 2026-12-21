import { memo, useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { bookmarks, useProgressVersion } from "../src/progress";
import { quran } from "../src/quran/data";
import { openPage } from "../src/reader/nav";
import { Segmented } from "../src/reader/sheets";
import { useI18n } from "../src/ui/i18n";
import { Icon } from "../src/ui/icons";
import { Screen } from "../src/ui/Screen";
import { fonts, radius, type as typeScale, useColors } from "../src/ui/theme";
import type { Palette } from "../src/ui/theme";

type Tab = "surahs" | "juz" | "bookmarks";
type Row = { key: string; page: number; lead: string; title: string; sub: string; arabic?: string; pageLabel: string; accessibilityLabel: string };

const ROW_H = 64;
const SEP_H = StyleSheet.hairlineWidth;
const getItemLayout = (_: unknown, index: number) => ({ length: ROW_H, offset: (ROW_H + SEP_H) * index, index });

const SurahRow = memo(function SurahRow({ r, c, rtl }: { r: Row; c: Palette; rtl: boolean }) {
  const ts = typeScale(rtl);
  return (
    <Pressable
      onPress={() => openPage(r.page)}
      accessibilityRole="button"
      accessibilityLabel={r.accessibilityLabel}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {r.lead ? (
        <View style={[styles.lead, { backgroundColor: c.faint }]}>
          <Text style={[ts.label, styles.leadText, { color: c.ink }]}>{r.lead}</Text>
        </View>
      ) : (
        <View style={styles.lead}>
          <Icon name="bookmarkFilled" color={c.accent} size={18} />
        </View>
      )}
      <View style={styles.grow}>
        <Text style={[ts.body, { color: c.ink }]}>{r.title}</Text>
        <Text style={[ts.small, { color: c.muted }]}>{r.sub}</Text>
      </View>
      {r.arabic ? (
        <Text style={[styles.arabic, { color: c.accent }]}>
          <Text style={styles.arabicGuard}>{"\u00A0"}</Text>
          {r.arabic}
          <Text style={styles.arabicGuard}>{"\u00A0"}</Text>
        </Text>
      ) : null}
      <Text style={[ts.small, styles.page, { color: c.muted }]}>{r.pageLabel}</Text>
    </Pressable>
  );
});

const Separator = memo(function Separator({ color }: { color: string }) {
  return <View style={[styles.sep, { backgroundColor: color }]} />;
});

export default function Surahs() {
  const { c } = useColors();
  const { t, rtl, num, lang } = useI18n();
  const ts = typeScale(rtl);
  const [tab, setTab] = useState<Tab>("surahs");
  const [opened, setOpened] = useState<Tab[]>(["surahs"]);
  const [goto, setGoto] = useState("");
  const version = useProgressVersion();

  // Rows are data, built once per language; each row element is built only when the list draws it.
  const lists = useMemo(() => {
    const name = (s: { nameAr: string; nameEn: string }) => (lang === "ar" ? s.nameAr : s.nameEn);
    return {
      surahs: quran.surahs.map((s): Row => {
        const title = name(s);
        const sub = `${t.ayahs(num(s.ayahs))} · ${s.revelation === "meccan" ? t.meccan : t.medinan}`;
        return {
          key: `s${s.n}`,
          page: s.startPage,
          lead: num(s.n),
          title,
          sub,
          arabic: lang === "ar" ? undefined : s.nameAr,
          pageLabel: num(s.startPage),
          accessibilityLabel: `${title}, ${sub}, ${t.page} ${s.startPage}`,
        };
      }),
      juz: quran.juzStartPage.map((p, i): Row => {
        const title = `${t.juz} ${num(i + 1)}`;
        const sub = name(quran.surahOfPage(p));
        return { key: `j${i}`, page: p, lead: num(i + 1), title, sub, pageLabel: num(p), accessibilityLabel: `${title}, ${sub}, ${t.page} ${p}` };
      }),
    };
  }, [lang, t, num]);

  const bookmarkRows = useMemo(() => {
    void version;
    const name = (s: { nameAr: string; nameEn: string }) => (lang === "ar" ? s.nameAr : s.nameEn);
    return bookmarks().map((p): Row => {
      const title = `${t.page} ${num(p)}`;
      const sub = `${name(quran.surahOfPage(p))} · ${t.juz} ${num(quran.juzOfPage(p))}`;
      return { key: `b${p}`, page: p, lead: "", title, sub, pageLabel: num(p), accessibilityLabel: `${title}, ${sub}, ${t.page} ${p}` };
    });
  }, [version, lang, t, num]);

  const renderRow = useCallback(({ item }: { item: Row }) => <SurahRow r={item} c={c} rtl={rtl} />, [c, rtl]);
  const renderSep = useCallback(() => <Separator color={c.rule} />, [c.rule]);

  const go = () => {
    const p = Number(goto.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
    if (p >= 1 && p <= quran.pageCount) openPage(p);
  };

  return (
    <Screen title={t.surahs} fixed>
      <View style={styles.top}>
        <Segmented
          value={tab}
          options={[
            ["surahs", t.surahs],
            ["juz", t.juz],
            ["bookmarks", t.bookmarks],
          ]}
          onChange={(v) => {
            setTab(v);
            setOpened((o) => (o.includes(v) ? o : [...o, v]));
          }}
        />
        <View style={[styles.goto, { backgroundColor: c.faint }]}>
          <TextInput
            value={goto}
            onChangeText={setGoto}
            onSubmitEditing={go}
            placeholder={`${t.goToPage} (${num(1)}–${num(quran.pageCount)})`}
            placeholderTextColor={c.muted}
            keyboardType="number-pad"
            returnKeyType="go"
            accessibilityLabel={t.goToPage}
            style={[ts.body, styles.input, { color: c.ink, textAlign: rtl ? "right" : "left" }]}
          />
          <Pressable onPress={go} accessibilityRole="button" style={styles.goBtn}>
            <Text style={[ts.label, { color: c.accent }]}>{t.go}</Text>
          </Pressable>
        </View>
      </View>
      {opened.map((k) => (
        <FlatList
          key={k}
          style={k === tab ? styles.grow : styles.gone}
          data={k === "bookmarks" ? bookmarkRows : lists[k]}
          renderItem={renderRow}
          keyExtractor={(r) => r.key}
          getItemLayout={getItemLayout}
          initialNumToRender={14}
          maxToRenderPerBatch={10}
          windowSize={5}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={renderSep}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: c.wash }]}>
                <Icon name="bookmark" color={c.accent} size={24} />
              </View>
              <Text style={[ts.body, styles.emptyText, { color: c.muted }]}>{t.noBookmarks}</Text>
            </View>
          }
          keyboardShouldPersistTaps="handled"
        />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 20, gap: 10, paddingBottom: 6 },
  goto: { flexDirection: "row", alignItems: "center", borderRadius: radius.control, paddingHorizontal: 14 },
  input: { flex: 1, minHeight: 46 },
  goBtn: { minHeight: 46, minWidth: 44, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingVertical: 8 },
  lead: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  leadText: { fontVariant: ["tabular-nums"] },
  grow: { flex: 1, gap: 1 },
  gone: { display: "none" },
  arabic: { fontFamily: fonts.quran, fontSize: 23, lineHeight: 42 },
  arabicGuard: { fontFamily: fonts.display, fontSize: 18 },
  page: { minWidth: 30, textAlign: "right", fontVariant: ["tabular-nums"] },
  // Starts under the names, past the number.
  sep: { height: StyleSheet.hairlineWidth, marginStart: 50 },
  empty: { alignItems: "center", gap: 14, paddingTop: 56, paddingHorizontal: 24 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  emptyText: { textAlign: "center" },
});
