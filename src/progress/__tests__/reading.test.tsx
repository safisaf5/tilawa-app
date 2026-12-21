import { router, Stack, useLocalSearchParams } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { act } from "react";
import { Text } from "react-native";
import { days } from "..";
import { useReadingTime } from "../reading";

function Reader() {
  const page = Number(useLocalSearchParams<{ page?: string }>().page ?? 5);
  useReadingTime(page, false);
  return <Text>reader</Text>;
}

const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

test("time on another screen over the reader isn't reading time", async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 30, 10, 0) });
  // As in the app: other screens are pushed over the reader, which stays mounted.
  await renderRouter({ _layout: () => <Stack />, index: Reader, progress: () => <Text>progress</Text> }, { initialUrl: "/" });
  await wait(10_000); // reading page 5
  await act(async () => router.push("/progress"));
  await wait(60_000); // on Progress
  await act(async () => router.back());
  await wait(5_000); // reading page 5 again
  await act(async () => router.setParams({ page: "6" }));
  expect(days("2026-11-30").get("2026-11-30")?.readMs).toBe(15_000);
  jest.useRealTimers();
});
