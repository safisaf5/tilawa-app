import { router, Stack, useLocalSearchParams } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { act } from "react";
import { Text } from "react-native";
import { openPage } from "../nav";

function Reader() {
  const { page, hide } = useLocalSearchParams<{ page?: string; hide?: string }>();
  return <Text>{`reader page=${page ?? "-"} hide=${hide ?? "-"}`}</Text>;
}

test("opening a page from another screen returns to the one reader, on that page", async () => {
  await renderRouter({ _layout: () => <Stack />, index: Reader, progress: () => <Text>progress</Text> }, { initialUrl: "/" });
  await act(async () => router.push("/progress"));
  expect(screen.getByText("progress")).toBeTruthy();
  await act(async () => openPage(12, true));
  expect(screen.getByText("reader page=12 hide=1")).toBeTruthy();
  // One reader: nothing left under it to go back to.
  expect(router.canGoBack()).toBe(false);
});

test("a later jump without hide mode doesn't inherit it", async () => {
  await renderRouter({ _layout: () => <Stack />, index: Reader, progress: () => <Text>progress</Text> }, { initialUrl: "/" });
  await act(async () => router.push("/progress"));
  await act(async () => openPage(12, true));
  await act(async () => router.push("/progress"));
  await act(async () => openPage(20));
  expect(screen.getByText("reader page=20 hide=-")).toBeTruthy();
});
