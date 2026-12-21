/**
 * The welcome's demonstration: Al-Fātiḥah as page mode sets it, with a recitation walking through it. In follow mode
 * the said words dim behind the lit one; in hide mode each word appears as it is reached, as in the reader. It is a picture of the
 * reader, not the reader: it has its own position and touches no recitation state.
 */
import { memo, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { quran } from "../quran/data";
import { SurahHeader } from "../reader/lines";
import { Underline } from "../reader/Word";
import { useI18n } from "../ui/i18n";
import { Icon } from "../ui/icons";
import { motion } from "../ui/motion";
import { SUN } from "../ui/Sky";
import { CLEAR, fonts, palettes, type as typeScale } from "../ui/theme";

const LINES = quran.layout.pages[0].lines;
const WORDS = LINES.reduce((n, line) => n + (line.kind === "text" ? line.tokens.filter((tok) => tok >= 0).length : 0), 0);
/** The page is always the lit paper, whatever the theme: it is the one bright thing in the night. */
const c = palettes.light;
const STEP_MS = 520;
const REST = 4;
/** Where a still demo stands (Reduce Motion, or a page that isn't in view). */
const STILL = 9;
/** The pill's few seconds of audio, as bar heights. */
const CLIP = [5, 9, 13, 8, 11, 6];

/**
 * `flagged` marks that word as a confirmed mistake, the way the reader does, and the pill shows a clip of audio: the
 * picture of a flagged moment.
 */
export const MushafDemo = memo(function MushafDemo({ hide, playing, width, maxHeight, label, flagged }: { hide: boolean; playing: boolean; width: number; maxHeight: number; label: string; flagged?: number }) {
  const { rtl } = useI18n();
  const [at, setAt] = useState(STILL);
  useEffect(() => {
    if (!playing || motion.reduced) return;
    // A few beats of rest on the finished page, then from the top again.
    const timer = setInterval(() => setAt((n) => (n >= WORDS + REST ? 0 : n + 1)), STEP_MS);
    return () => clearInterval(timer);
  }, [playing]);

  const padX = 16;
  const padY = 12;
  const rows = LINES.length;
  const size = Math.min((width - 2 * padX) * 0.06, (maxHeight - 2 * padY) / rows / 1.9);
  const rowH = size * 1.9;
  return (
    <View style={styles.wrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.card, { width, paddingHorizontal: padX, paddingVertical: padY, backgroundColor: c.paper }]}>
        {LINES.map((line, i) =>
          line.kind === "surah" ? (
            <SurahHeader key={i} surah={line.surah} size={size} height={rowH} c={c} />
          ) : line.kind === "text" ? (
            <View key={i} style={[styles.line, { height: rowH }]}>
              {line.tokens.map((tok) => {
                const g = tok < 0 ? ~tok : tok;
                const marker = tok < 0;
                const said = g < at;
                const current = !marker && g === at;
                const hidden = hide && !marker && !said && !current;
                const android = Platform.OS === "android";
                const guardWidth = android ? size * 0.312 : 0;
                const guardStyle = android ? { fontFamily: fonts.display, fontSize: size * 0.75 } : undefined;
                const duration = motion.reduced ? 0 : 160;
                const labelText = marker ? quran.markerText(g) : quran.wordText(g);
                return (
                  <View key={tok} style={{ paddingHorizontal: size * 0.06 }}>
                    {current ? (
                      <Animated.View
                        pointerEvents="none"
                        entering={motion.reduced ? undefined : FadeIn.duration(120)}
                        exiting={motion.reduced ? undefined : FadeOut.duration(150)}
                        style={[StyleSheet.absoluteFill, styles.wordBox, { backgroundColor: c.lit }]}
                      />
                    ) : null}
                    <Animated.Text
                      style={[
                        styles.word,
                        {
                          fontSize: size,
                          lineHeight: rowH,
                          marginHorizontal: android ? -guardWidth : 0,
                          color: hidden ? CLEAR : current ? c.current : said && !marker ? c.said : c.ink,
                          transitionProperty: "color",
                          transitionDuration: duration,
                        },
                      ]}
                    >
                      {android ? (
                        <>
                          <Text style={guardStyle}>{"\u00A0\u00A0"}</Text>
                          {labelText}
                          <Text style={guardStyle}>{"\u00A0\u00A0"}</Text>
                        </>
                      ) : (
                        labelText
                      )}
                    </Animated.Text>
                    {g === flagged && !marker ? <Underline kind="wave" color={c.checker} size={size} /> : null}
                  </View>
                );
              })}
            </View>
          ) : null,
        )}
      </View>
      <View style={styles.pill}>
        {hide ? (
          <Icon name="eyeOff" color={SUN} size={15} />
        ) : flagged !== undefined ? (
          <View style={styles.clip}>
            {CLIP.map((h, i) => (
              <View key={i} style={[styles.bar, { height: h }]} />
            ))}
          </View>
        ) : (
          <View style={styles.live} />
        )}
        <Text style={[typeScale(rtl).label, styles.pillText]}>{label}</Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  card: { borderRadius: 22, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 26, shadowOffset: { width: 0, height: 14 }, elevation: 14 },
  line: { flexDirection: "row", direction: "rtl", alignItems: "center", justifyContent: "center" },
  wordBox: { borderRadius: 6 },
  word: { fontFamily: fonts.quran, textAlign: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: -14,
    paddingHorizontal: 14,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#0B0F1C",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(246,199,119,0.55)",
  },
  live: { width: 7, height: 7, borderRadius: 4, backgroundColor: SUN },
  clip: { flexDirection: "row", alignItems: "center", gap: 2, height: 14 },
  bar: { width: 2, borderRadius: 1, backgroundColor: SUN },
  pillText: { color: "#F3ECDD" },
});
