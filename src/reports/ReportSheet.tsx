/** The consent sheet: what will be sent, the consent wording, and Send. Tapping Send is the consent. */
import { SDK_VERSION } from "@tilawa/core";
import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { quran } from "../quran/data";
import { MODEL_LABEL } from "../recite/engine";
import { reciteStore } from "../recite/store";
import { cutReport } from "../recite/take";
import { AudioExpired, withConsent } from "../recite/tape";
import type { Clip } from "../recite/tape";
import { useI18n } from "../ui/i18n";
import { Sheet, SheetButton, useLast } from "../ui/Sheet";
import { type as typeScale, useColors } from "../ui/theme";
import { consentFor, reportsAvailable, submit } from ".";

export type ReportTarget = { kind: "dispute"; mistakeId: string } | { kind: "missed" };

type Phase =
  | { at: "preparing" }
  | { at: "ready"; clip: Clip }
  | { at: "sending"; clip: Clip }
  | { at: "sent" }
  | { at: "queued" }
  /** The moment left the 5 minutes of audio the app keeps: there is nothing to send. */
  | { at: "expired" }
  | { at: "failed"; why: string; clip?: Clip };

export const VERSIONS = `Tilawa ${Constants.expoConfig?.version ?? "?"} · @tilawa/core ${SDK_VERSION} · ${MODEL_LABEL}`;

/** Take ms as m:ss. */
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export function ReportSheet({ target: live, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const { t } = useI18n();
  const target = useLast(live);
  return (
    <Sheet visible={!!live} onClose={onClose} title={target?.kind === "dispute" ? t.reportTitleDispute : t.reportTitleMissed}>
      {/* Keyed per report, so nothing chosen for one report (the training opt-in) carries over to the next. */}
      {target ? <ReportBody key={target.kind === "dispute" ? target.mistakeId : "missed"} target={target} onClose={onClose} /> : null}
    </Sheet>
  );
}

function ReportBody({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { c } = useColors();
  const { t, rtl, num } = useI18n();
  const ts = typeScale(rtl);
  const [training, setTraining] = useState(false);
  const [phase, setPhase] = useState<Phase>({ at: "preparing" });
  const mistake = target.kind === "dispute" ? reciteStore.get().mistakes.get(target.mistakeId) : undefined;

  // The clip is cut when the sheet opens, so the reader sees exactly which stretch will be sent.
  useEffect(() => {
    if (!reportsAvailable) return;
    let open = true;
    const cut = target.kind === "dispute" ? cutReport("false_warning", consentFor(false), target.mistakeId) : cutReport("missed_mistake", consentFor(false));
    cut.then(
      (clip) => open && setPhase({ at: "ready", clip }),
      (e) => open && setPhase(e instanceof AudioExpired ? { at: "expired" } : { at: "failed", why: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      open = false;
    };
  }, [target]);

  const clip = "clip" in phase ? phase.clip : undefined;
  const send = async () => {
    if (!clip) return;
    // The reader may have kept reciting with the sheet open: a moment that has left the tape since isn't sent.
    if (clip.expired()) return setPhase({ at: "expired" });
    setPhase({ at: "sending", clip });
    try {
      const results = await Promise.all((await withConsent(clip, consentFor(training))).map(submit));
      setPhase(results.every((r) => r.status === "sent") ? { at: "sent" } : { at: "queued" });
    } catch (e) {
      setPhase({ at: "failed", why: e instanceof Error ? e.message : String(e), clip });
    }
  };

  const items = [
    target.kind === "dispute" ? t.reportClip : t.reportTake,
    ...(clip ? [t.reportInterval(num(clock(clip.fromMs)), num(clock(clip.toMs)))] : []),
    ...(mistake ? [t.reportText(quran.wordText(mistake.g))] : []),
    t.reportShown,
    t.reportVersions(VERSIONS),
  ];

  if (!reportsAvailable)
    return (
      <>
        <Text style={[ts.body, { color: c.ink }]}>{t.reportsUnavailable}</Text>
        <SheetButton label={t.close} onPress={onClose} />
      </>
    );
  if (phase.at === "sent" || phase.at === "queued")
    return (
      <>
        <Text style={[ts.body, { color: c.ink }]}>{phase.at === "sent" ? t.sent : t.queued}</Text>
        <Text style={[ts.small, { color: c.muted }]}>{t.sentWhere}</Text>
        <SheetButton label={t.done} onPress={onClose} primary />
      </>
    );
  return (
    <>
      <Text style={[ts.body, { color: c.ink }]}>{t.reportWillSend}</Text>
      <View style={styles.list}>
        {items.map((item) => (
          <View key={item} style={styles.item}>
            <View style={[styles.dot, { backgroundColor: c.accent }]} />
            <Text style={[ts.small, styles.itemText, { color: c.ink }]}>{item}</Text>
          </View>
        ))}
      </View>
      <Text style={[ts.small, { color: c.muted }]}>{t.reportNoIdentity}</Text>
      <Text style={[ts.small, { color: c.ink }]}>{t.reportConsent}</Text>
      <Pressable style={styles.toggle} onPress={() => setTraining(!training)} accessibilityRole="switch" accessibilityState={{ checked: training }}>
        <Text style={[ts.small, styles.itemText, { color: c.ink }]}>{t.reportTraining}</Text>
        <Switch value={training} onValueChange={setTraining} trackColor={{ true: c.fill }} />
      </Pressable>
      {phase.at === "expired" ? <Text style={[ts.small, { color: c.checker }]}>{t.reportExpired}</Text> : null}
      {phase.at === "failed" ? <Text style={[ts.small, { color: c.checker }]}>{t.reportFailed(phase.why)}</Text> : null}
      <SheetButton
        label={phase.at === "sending" ? t.sending : phase.at === "preparing" ? t.preparing : t.send}
        onPress={send}
        primary
        disabled={!clip || phase.at === "sending"}
      />
      <SheetButton label={t.cancel} onPress={onClose} />
    </>
  );
}

/** The one-time ask after the first recitation: two answers of equal weight. */
export function ShareAskSheet({ visible, onAnswer }: { visible: boolean; onAnswer: (yes: boolean) => void }) {
  const { c } = useColors();
  const { t, rtl } = useI18n();
  const ts = typeScale(rtl);
  return (
    <Sheet visible={visible} onClose={() => onAnswer(false)} title={t.askTitle}>
      <Text style={[ts.body, { color: c.ink }]}>{t.askBody}</Text>
      <View style={styles.pair}>
        {[
          { label: t.askNo, yes: false },
          { label: t.askYes, yes: true },
        ].map((b) => (
          <Pressable
            key={b.label}
            onPress={() => onAnswer(b.yes)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.half, { borderColor: c.rule, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[ts.button, { color: c.ink }]}>{b.label}</Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  item: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 8 },
  itemText: { flex: 1 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  pair: { flexDirection: "row", gap: 12 },
  half: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth * 2, alignItems: "center", justifyContent: "center" },
});
