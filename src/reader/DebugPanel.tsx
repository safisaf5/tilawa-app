import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { TrackerState } from "@tilawa/core";
import { quran } from "../quran/data";
import { useDebug, type DebugEntry } from "../recite/debug";
import { isPronunciation, readable } from "../recite/pronunciation";
import { Segmented } from "./sheets";
import { useI18n } from "../ui/i18n";
import { Icon } from "../ui/icons";
import { fonts, type Palette, TOUCH, useColors } from "../ui/theme";

type Heard = Extract<DebugEntry, { kind: "heard" }>;
type Position = Extract<DebugEntry, { kind: "pos" }>;
type Check = Extract<DebugEntry, { kind: "chk" }>;
type Visit = { key: string; g: number | null; pos?: Position; heard: Heard[]; checks: Map<string, Check> };

/**
 * One row per word the tracker was on: the words heard meanwhile, and the checker's verdicts on that word. The tracker
 * names a word once it has begun, so a heard word (the listener's sounds up to its `|`) goes to the row showing when
 * it ends.
 */
export function groupDebug(entries: readonly DebugEntry[]) {
  const rows: Visit[] = [];
  const latest = new Map<number, Visit>();
  const verdicts = new Map<string, Visit>();
  let current: Visit | undefined;
  let heard: Heard[] = [];
  let word: Heard[] = [];

  function visit(key: string, g: number | null, pos?: Position): Visit {
    const row: Visit = { key, g, pos, heard: [], checks: new Map() };
    rows.push(row);
    return row;
  }
  function flush() {
    if (!word.length) return;
    current ??= visit(`heard:${word[0].t}`, null);
    current.heard.push(...word);
    word = [];
  }

  // Evidence arrives in batches, sometimes ahead of the position for the same audio.
  const order = { session: 0, pos: 1, heard: 2, chk: 3 };
  for (const e of [...entries].sort((a, b) => a.t - b.t || order[a.kind] - order[b.kind])) {
    switch (e.kind) {
      case "session":
        flush();
        latest.clear();
        current = undefined;
        heard = [];
        break;
      case "pos":
        current = visit(`pos:${e.t}:${e.g}:${e.state}`, e.g, e);
        if (e.g !== null) latest.set(e.g, current);
        break;
      case "heard":
        heard.push(e);
        if (e.p === "|") flush();
        else word.push(e);
        break;
      case "chk": {
        // A verdict can change after a repeat. Keep it on the original visit, even across a handover.
        const row = verdicts.get(e.id) ?? (e.g === null ? undefined : latest.get(e.g)) ?? visit(e.id, e.g);
        verdicts.set(e.id, row);
        const wasDue = e.state === "suspected" && row.checks.get(e.id)?.due;
        row.checks.set(e.id, wasDue ? { ...e, due: true } : e);
        break;
      }
    }
  }
  flush();
  return { rows, position: current?.pos, recent: heard.slice(-40) };
}

const HARAKA: Record<string, string> = { a: "\u064e", i: "\u0650", u: "\u064f", A: "\u064eا", I: "\u0650ي", U: "\u064fو" };
const LETTER = /[\u0621-\u064a\u06ba]$/;

/**
 * The listener's phonemes as vowelled Arabic: its consonants are Arabic letters, a/i/u the short vowels, A/I/U the
 * long ones, `|` a word break and `~` breath. A vowel with no letter before it sits on an alif.
 */
export function arabicOf(phones: string): string {
  let out = "";
  for (const p of readable(phones)) {
    if (p === "|") out += " ";
    else if (p === "~") out += " … ";
    else if (HARAKA[p]) out += (LETTER.test(out) ? "" : "ا") + HARAKA[p];
    else out += p;
  }
  return out.replace(/\s+/g, " ").trim();
}

const said = (heard: Heard[]) => arabicOf(heard.map((h) => h.p).join(""));
/** A verdict the reader sees as a mark: the ones worth tracing. */
const shown = (c: Check) => c.state === "confirmed" || (c.state === "suspected" && !!c.due);

/** A mark's colour, as on the page: a memorization mistake red, a pronunciation note teal. */
const markColor = (m: Check, c: Palette) => (isPronunciation(m.errorClass) ? c.note : c.checker);
/** The pronunciation check reports sounds, or names of how a letter is made: only sounds read as Arabic. */
const soundOf = (s: string) => (/[\u0621-\u064a]/.test(s) ? arabicOf(s) : s);

function stateColor(state: TrackerState | undefined, c: Palette) {
  return state ? { locked: c.accent, ambiguous: c.gold, lost: c.checker, acquiring: c.muted }[state] : c.rule;
}

/** What needs explaining: each mark, and each time the tracker lost the reader, with the row it happened on. */
type Issue = { key: string; row: Visit; mark?: Check; after?: number | null };
export function issuesOf(rows: readonly Visit[]): Issue[] {
  return rows.flatMap((row, i) => {
    const lost: Issue[] = row.pos?.state === "lost" && rows[i - 1]?.pos?.state !== "lost" ? [{ key: `lost:${row.key}`, row, after: rows[i - 1]?.g ?? null }] : [];
    return [...lost, ...[...row.checks.values()].filter(shown).map((mark) => ({ key: mark.id, row, mark }))];
  });
}

const Word = ({ g, color }: { g: number; color: string }) => <Text style={[styles.word, { color }]}>{`\u00a0${quran.wordText(g)}\u00a0`}</Text>;

/** One mark: the word and what Tilawa heard there (and, for a skip, the words skipped). Comparing them says whose mistake it is. */
function MarkCard({ row, mark, c }: { row: Visit; mark: Check; c: Palette }) {
  const { t } = useI18n();
  const kind = t.mistakeClass[mark.errorClass] ?? t.noteTitle[mark.errorClass] ?? t.otherMistake;
  const color = markColor(mark, c);
  return (
    <View style={[styles.card, { borderColor: c.rule }]}>
      <View style={styles.line}>
        {mark.g !== null && <Word g={mark.g} color={color} />}
        <Text style={[styles.small, { color }]}>{kind}</Text>
      </View>
      {mark.errorClass === "skipped_passage" && mark.expected && (
        <View style={styles.line}>
          <Text style={[styles.label, { color: c.muted }]}>{t.skipped}</Text>
          <Text style={[styles.sound, { color: c.ink }]}>{arabicOf(mark.expected)}</Text>
        </View>
      )}
      <View style={styles.line}>
        <Text style={[styles.label, { color: c.muted }]}>{t.tilawaHeard}</Text>
        <Text style={[styles.sound, { color: c.ink }]}>{said(row.heard) || "—"}</Text>
      </View>
      {isPronunciation(mark.errorClass) && <Text style={[styles.small, { color: c.muted }]}>{t.pronJudged}</Text>}
      {isPronunciation(mark.errorClass) && mark.observed && (
        <>
          <View style={styles.line}>
            <Text style={[styles.label, { color: c.muted }]}>{t.pronExpected}</Text>
            <Text style={[styles.sound, { color: c.ink }]}>{mark.expected ? soundOf(mark.expected) : "—"}</Text>
          </View>
          <View style={styles.line}>
            <Text style={[styles.label, { color: c.muted }]}>{t.pronHeard}</Text>
            <Text style={[styles.sound, { color: c.ink }]}>{soundOf(mark.observed)}</Text>
          </View>
        </>
      )}
    </View>
  );
}

function LostCard({ after, c }: { after?: number | null; c: Palette }) {
  const { t } = useI18n();
  return (
    <View style={[styles.card, styles.line, { borderColor: c.rule }]}>
      <View style={[styles.dot, { backgroundColor: c.checker }]} />
      <Text style={[styles.small, { color: c.ink }]}>{after != null ? t.lostAfter : t.lostHere}</Text>
      {after != null && <Word g={after} color={c.ink} />}
    </View>
  );
}

/** Every word, for a closer look: the word, then what Tilawa heard while on it. */
function WordRow({ row, c }: { row: Visit; c: Palette }) {
  const { t } = useI18n();
  const { pos, g } = row;
  const mark = [...row.checks.values()].find(shown);
  return (
    <View style={[styles.row, styles.line, { borderColor: c.rule }]}>
      {g !== null && <Word g={g} color={mark ? markColor(mark, c) : c.ink} />}
      {pos && pos.state !== "locked" && <Text style={[styles.small, { color: stateColor(pos.state, c) }]}>{t.trackerState[pos.state]}</Text>}
      <Text style={[styles.sound, { color: c.muted }]}>{said(row.heard)}</Text>
      {mark && <Text style={[styles.small, { color: markColor(mark, c) }]}>{t.mistakeClass[mark.errorClass] ?? t.noteTitle[mark.errorClass] ?? t.otherMistake}</Text>}
    </View>
  );
}

/**
 * Debug view. Closed: what Tilawa hears now, and a dot for whether it knows where the reader is. Open: each mark with
 * how the word should sound and what Tilawa heard (heard right: the checker erred; heard wrong: it misheard), and where
 * it lost the reader. "Every word" shows the whole recitation word by word.
 */
/** `onStrip`: the closed strip's height, which the page leaves room for. `onCover`: how much more the open panel covers. */
export function DebugPanel({ bottom, onStrip, onCover }: { bottom: number; onStrip: (h: number) => void; onCover: (h: number) => void }) {
  const { c } = useColors();
  const { t, num } = useI18n();
  const { height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<"marks" | "words">("marks");
  useEffect(() => {
    if (!expanded) onCover(0);
  }, [expanded, onCover]);
  const entries = useDebug();
  const { rows, position, recent } = groupDebug(entries);
  // Any entry, even just the session's start, means this recitation is being recorded.
  const empty = entries.length ? t.noMarks : t.appliesNext;
  const issues = issuesOf(rows);
  const marks = issues.filter((i) => i.mark).length;
  return (
    <View style={[styles.panel, { bottom, backgroundColor: c.raised, borderColor: c.rule }]}>
      <Pressable onLayout={(e) => onStrip(e.nativeEvent.layout.height)} accessibilityRole="button" accessibilityLabel={t.debug} accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={[styles.line, styles.header]}>
        <View style={[styles.dot, { backgroundColor: stateColor(position?.state, c) }]} accessibilityLabel={position && t.trackerState[position.state]} />
        <Text style={[styles.small, { color: c.muted }]}>{t.hearing}</Text>
        <Text numberOfLines={1} ellipsizeMode="head" style={[styles.sound, { color: c.ink }]}>
          {said(recent)}
        </Text>
        {marks > 0 && <Text style={[styles.badge, { backgroundColor: c.checker, color: c.raised }]}>{num(String(marks))}</Text>}
        <View style={{ transform: [{ rotate: expanded ? "90deg" : "-90deg" }] }}>
          <Icon name="chevron" color={c.muted} size={16} />
        </View>
      </Pressable>
      {expanded && (
        <View style={{ backgroundColor: c.sheet }} onLayout={(e) => onCover(e.nativeEvent.layout.height)}>
          <View style={styles.tabs}>
            <Segmented
              value={view}
              options={[
                ["marks", t.marksTab],
                ["words", t.wordsTab],
              ]}
              onChange={setView}
            />
            {view === "marks" && <Text style={[styles.small, { color: c.muted }]}>{t.marksHint}</Text>}
          </View>
          {view === "marks" ? (
            <FlatList
              key="marks"
              style={{ maxHeight: Math.min(260, height * 0.3) }}
              inverted
              data={issues.reverse()}
              renderItem={({ item }) => (item.mark ? <MarkCard row={item.row} mark={item.mark} c={c} /> : <LostCard after={item.after} c={c} />)}
              ListEmptyComponent={<Text style={[styles.small, styles.empty, { color: c.muted }]}>{empty}</Text>}
            />
          ) : (
            <FlatList
              key="words"
              style={{ maxHeight: Math.min(260, height * 0.3) }}
              inverted
              data={rows.reverse()}
              maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 12 }}
              initialNumToRender={6}
              windowSize={3}
              renderItem={({ item }) => <WordRow row={item} c={c} />}
              ListEmptyComponent={<Text style={[styles.small, styles.empty, { color: c.muted }]}>{entries.length ? "" : t.appliesNext}</Text>}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { position: "absolute", left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  header: { minHeight: TOUCH, paddingHorizontal: 12 },
  tabs: { paddingHorizontal: 12, paddingTop: 8, gap: 6 },
  row: { paddingHorizontal: 12, paddingVertical: 2, borderTopWidth: StyleSheet.hairlineWidth },
  card: { marginHorizontal: 12, marginVertical: 4, paddingHorizontal: 10, paddingVertical: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  line: { flexDirection: "row", alignItems: "center", columnGap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  word: { fontFamily: fonts.quran, fontSize: 20, lineHeight: 36 },
  sound: { flex: 1, fontFamily: fonts.arabic, fontSize: 17, lineHeight: 30 },
  label: { width: 72, fontFamily: fonts.arabic, fontSize: 13, lineHeight: 22 },
  small: { fontFamily: fonts.arabic, fontSize: 13, lineHeight: 22 },
  empty: { padding: 12 },
  badge: { minWidth: 20, paddingHorizontal: 6, borderRadius: 10, overflow: "hidden", textAlign: "center", fontSize: 12, lineHeight: 20, fontWeight: "700" },
});
