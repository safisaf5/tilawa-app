import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, TextInput } from "react-native";
import { MAX_FEEDBACK, sendFeedback } from "../src/reports/feedback";
import { useI18n } from "../src/ui/i18n";
import { Card, Screen } from "../src/ui/Screen";
import { SheetButton } from "../src/ui/Sheet";
import { type as typeScale, useColors } from "../src/ui/theme";

/** The note being written: kept while the app is open, so going back to check something in the reader doesn't lose it. */
let draft: { id: string; text: string } | null = null;

export default function Feedback() {
  const { c } = useColors();
  const { t, rtl, lang } = useI18n();
  const ts = typeScale(rtl);
  const [note, setNote] = useState(() => draft ?? { id: randomUUID(), text: "" });
  const [phase, setPhase] = useState<"writing" | "sending" | "failed" | "sent">("writing");
  const text = note.text.trim();

  const send = async () => {
    setPhase("sending");
    try {
      await sendFeedback(note.id, text, lang);
      draft = null;
      setPhase("sent");
    } catch (e) {
      if (__DEV__) console.warn("[tilawa] feedback not sent:", e instanceof Error ? e.message : e);
      setPhase("failed");
    }
  };

  if (phase === "sent")
    return (
      <Screen title={t.feedback}>
        <Text style={[ts.body, { color: c.ink }]} accessibilityLiveRegion="polite">
          {t.feedbackSent}
        </Text>
        <SheetButton label={t.done} onPress={() => router.back()} primary />
      </Screen>
    );
  return (
    <Screen title={t.feedback}>
      <Card>
        <TextInput
          value={note.text}
          onChangeText={(value) => {
            draft = { id: note.id, text: value };
            setNote(draft);
          }}
          editable={phase !== "sending"}
          multiline
          maxLength={MAX_FEEDBACK}
          placeholder={t.feedbackPlaceholder}
          placeholderTextColor={c.muted}
          accessibilityLabel={t.feedback}
          style={[ts.body, styles.input, { color: c.ink, textAlign: rtl ? "right" : "left" }]}
        />
      </Card>
      {phase === "failed" ? (
        <Text style={[ts.small, { color: c.checker }]} accessibilityLiveRegion="polite">
          {t.feedbackFailed}
        </Text>
      ) : null}
      <SheetButton label={phase === "sending" ? t.sending : t.send} onPress={send} primary disabled={!text || phase === "sending"} />
      <Text style={[ts.small, { color: c.muted }]}>{t.feedbackPrivacy}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 150, maxHeight: 260, padding: 16, textAlignVertical: "top" },
});
