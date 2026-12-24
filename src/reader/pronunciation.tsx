/** Pronunciation Mode in the reader: a note opened from the page, and the notes of a take. */
import { StyleSheet, Text, View } from "react-native";
import { quran } from "../quran/data";
import { enabledGroups, groupOf, GROUPS, omittedVowel, slipOf, VOWELS } from "../recite/pronunciation";
import type { PronGroup, Vowel } from "../recite/pronunciation";
import type { Mistake } from "../recite/state";
import { useI18n } from "../ui/i18n";
import { Icon } from "../ui/icons";
import { Press } from "../ui/Press";
import { Card, Divider } from "../ui/Screen";
import { useSetting } from "../ui/settings";
import { fonts, radius, type as typeScale, useColors } from "../ui/theme";
import { Underline } from "./Word";

/** Each group's cue: the letters or marks it is about, as a reader would recognise them. */
export const GLYPH: Record<PronGroup, string> = { letters: "ق ك", vowels: "بَّ", madd: "آ", tafkheem: "ص", ghunna: "نّ", qalqalah: "دْ" };

/** A group's cue in a small teal tile. */
export function GroupBadge({ group }: { group: PronGroup }) {
  const { c } = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: c.noteWash }]}>
      <Text style={[styles.glyph, { color: c.note }]}>{GLYPH[group]}</Text>
    </View>
  );
}

/** What Pronunciation Mode checks, in one line: off, nothing, everything, or the groups that are on. */
export function usePronunciationSummary() {
  const { t, lang } = useI18n();
  const on = useSetting("pronunciation");
  const groups = enabledGroups(useSetting("pronunciationGroups"));
  if (!on) return t.pronunciationOff;
  if (!groups.length) return t.pronunciationNone;
  if (groups.length === GROUPS.length) return t.pronunciationAll;
  return groups.map((g) => t.groups[g].name).join(lang === "ar" ? "، " : ", ");
}

const vowelOf = (p: string) => (p in VOWELS ? (p as Vowel) : null);

const SHORT_VOWELS = new Set(["a", "i", "u"]);

/** One side of a slip: the letter, or the vowel with its name. */
function Sound({ label, sound, tone }: { label: string; sound: string; tone: string }) {
  const { c } = useColors();
  const { t, rtl } = useI18n();
  const ts = typeScale(rtl);
  const vowel = vowelOf(sound);
  const glyph = vowel ? (SHORT_VOWELS.has(vowel) ? `ـ${VOWELS[vowel]}ـ` : VOWELS[vowel]) : sound;
  return (
    <View style={styles.sound}>
      <Text style={[ts.small, { color: c.muted }]}>{label}</Text>
      <Text style={[styles.sign, { color: tone }]}>{glyph}</Text>
      {vowel ? <Text style={[ts.label, { color: tone }]}>{t.vowelNames[vowel]}</Text> : null}
    </View>
  );
}

/**
 * A pronunciation note opened from the page: which rule, the word, what was expected and heard where the SDK says (a
 * letter or vowel), and what to do about it. Never the SDK's phoneme strings themselves.
 */
export function NoteBody({ note }: { note: Mistake }) {
  const { c } = useColors();
  const { t, rtl, num } = useI18n();
  const ts = typeScale(rtl);
  const group = groupOf(note.errorClass);
  const key = group === "letters" ? "letters" : note.errorClass;
  const missing = note.errorClass === "short_vowel" ? omittedVowel(note.expected, note.observed) : null;
  const slip =
    group === "letters" || note.errorClass === "short_vowel" || note.errorClass === "long_vowel" || note.errorClass === "vowel_length"
      ? slipOf(note.expected, note.observed)
      : null;
  const madd = note.errorClass === "madd_natural" ? note.madd : undefined;
  const fmtCount = (n: number) => num(Number.isInteger(n) ? String(n) : n.toFixed(1));
  const maddExpected = madd
    ? madd.expected.min === madd.expected.max
      ? fmtCount(madd.expected.min)
      : `${fmtCount(madd.expected.min)}–${fmtCount(madd.expected.max)}`
    : "";
  const maddHeld = madd ? fmtCount(madd.held) : "";
  const about = madd
    ? madd.direction === "long"
      ? t.maddLongAbout(maddHeld, maddExpected)
      : t.maddShortAbout(maddHeld, maddExpected)
    : (slip && group === "letters" && t.letterTips[slip.expected]) || (t.noteAbout[note.errorClass] ?? t.noteAbout[key]);
  return (
    <View style={styles.note}>
      <View style={styles.heading} accessible accessibilityRole="header">
        <View style={styles.eyebrow}>
          <View style={[styles.dot, { backgroundColor: c.note }]} />
          <Text style={[ts.label, { color: c.note }]}>{t.noteEyebrow}</Text>
        </View>
        <Text style={[ts.title, { color: c.ink }]}>{t.noteTitle[key] ?? t.pronunciation}</Text>
      </View>
      <View style={[styles.cell, { backgroundColor: c.raised, borderColor: c.rule }]}>
        <Text style={[styles.word, { color: c.ink }]}>{quran.wordText(note.g)}</Text>
        {slip ? (
          <View style={[styles.slip, { borderTopColor: c.rule }]}>
            <Sound label={t.expected} sound={slip.expected} tone={c.ink} />
            <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
              <Icon name="chevron" color={c.muted} size={18} />
            </View>
            <Sound label={t.heard} sound={slip.heard} tone={c.note} />
          </View>
        ) : madd ? (
          <View style={[styles.slip, { borderTopColor: c.rule }]}>
            <View style={styles.sound}>
              <Text style={[ts.small, { color: c.muted }]}>{t.expected}</Text>
              <Text style={[styles.sign, { color: c.ink }]}>{maddExpected}</Text>
              <Text style={[ts.label, { color: c.ink }]}>{t.maddCounts}</Text>
            </View>
            <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
              <Icon name="chevron" color={c.muted} size={18} />
            </View>
            <View style={styles.sound}>
              <Text style={[ts.small, { color: c.muted }]}>{t.heard}</Text>
              <Text style={[styles.sign, { color: c.note }]}>{`~${maddHeld}`}</Text>
              <Text style={[ts.label, { color: c.note }]}>{t.maddCounts}</Text>
            </View>
          </View>
        ) : null}
      </View>
      <Text style={[ts.body, { color: c.ink }]}>
        {missing ? t.missingShortVowel(t.vowelNames[missing.vowel], missing.letter) : about}
      </Text>
      <Text style={[ts.small, { color: c.muted }]}>{t.practiceNote}</Text>
    </View>
  );
}

/** A take's pronunciation notes, apart from its mistakes: how many, and in which groups. A group's chip leads to its words. */
export function NotesSummary({ total, byGroup, onShow }: { total: number; byGroup: Partial<Record<PronGroup, number>>; onShow: (group: PronGroup) => void }) {
  const { c } = useColors();
  const { t, rtl, num } = useI18n();
  const ts = typeScale(rtl);
  return (
    <View style={[styles.notes, { backgroundColor: c.raised, borderColor: c.rule }]}>
      <View style={styles.notesHead}>
        <View style={[styles.dot, { backgroundColor: c.note }]} />
        <Text style={[ts.body, styles.grow, { color: c.ink }]}>{t.pronunciationNotes}</Text>
        <Text style={[ts.title, { color: total ? c.note : c.muted }]}>{num(total)}</Text>
      </View>
      {total ? (
        <View style={styles.chips}>
          {GROUPS.filter((g) => byGroup[g]).map((g) => (
            <Press key={g} onPress={() => onShow(g)} hitSlop={6} accessibilityRole="button" accessibilityHint={t.showOnPage} style={[styles.chip, { backgroundColor: c.noteWash }]}>
              <Text style={[ts.small, { color: c.note }]}>{`${t.groups[g].name} · ${num(byGroup[g]!)}`}</Text>
            </Press>
          ))}
        </View>
      ) : (
        <Text style={[ts.small, { color: c.muted }]}>{t.noNotes}</Text>
      )}
    </View>
  );
}

/** How a mistake and a note look on the page, drawn as the page draws them. */
export function Legend() {
  const { c } = useColors();
  const { t, rtl } = useI18n();
  const ts = typeScale(rtl);
  const rows: [string, "wave" | "line", string, number][] = [
    [t.legendMistake, "wave", c.checker, 1],
    [t.legendNote, "line", c.note, 2],
  ];
  return (
    <Card>
      {rows.map(([label, kind, color, g], i) => (
        <View key={kind}>
          {i ? <Divider /> : null}
          <View style={styles.legend}>
            <View style={styles.sample} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View>
                <Text style={[styles.sampleWord, { color: c.ink }]}>{quran.wordText(g)}</Text>
                <Underline kind={kind} color={color} size={26} />
              </View>
            </View>
            <Text style={[ts.body, styles.grow, { color: c.ink }]}>{label}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  badge: { width: 44, height: 44, borderRadius: radius.control - 2, alignItems: "center", justifyContent: "center" },
  glyph: { fontFamily: fonts.arabicBold, fontSize: 18, lineHeight: 30 },
  note: { gap: 14 },
  heading: { gap: 2 },
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  cell: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingHorizontal: 12, alignItems: "center" },
  word: { fontFamily: fonts.quran, fontSize: 38, lineHeight: 78, textAlign: "center", alignSelf: "stretch" },
  slip: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 28, alignSelf: "stretch", borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  sound: { alignItems: "center", minWidth: 72 },
  sign: { fontFamily: fonts.arabicBold, fontSize: 30, lineHeight: 50 },
  notes: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  notesHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  legend: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingHorizontal: 16, paddingVertical: 6 },
  sample: { width: 92, alignItems: "center" },
  sampleWord: { fontFamily: fonts.quran, fontSize: 26, lineHeight: 54, textAlign: "center", paddingHorizontal: 4 },
});
