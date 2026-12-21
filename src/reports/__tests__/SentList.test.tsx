/* eslint-disable @typescript-eslint/no-require-imports -- the reports module reads its key when it loads */
import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

jest.mock("expo-network", () => ({ addNetworkStateListener: () => ({ remove() {} }) }));

process.env.EXPO_PUBLIC_TILAWA_INGEST_KEY = "test-key";
const reports = require("../index") as typeof import("../index");
const { fixtureReport } = require("../../__fixtures__/report") as typeof import("../../__fixtures__/report");

function List() {
  return <Text>{`sent ${reports.useSentReports().length}`}</Text>;
}

test("the sent list on screen drops a report once it is deleted", async () => {
  const reply = (status: number, body: object) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
  const r = await fixtureReport();
  Object.defineProperty(globalThis, "fetch", {
    value: jest.fn(async (_url: string, init: RequestInit) =>
      init.method === "DELETE" ? reply(200, {}) : reply(201, { reportId: r.reportId, deleteToken: "tok" }),
    ),
    writable: true,
    configurable: true,
  });
  await reports.submit(r);
  await render(<List />);
  expect(screen.getByText("sent 1")).toBeTruthy();
  await act(async () => reports.deleteSent(r.reportId));
  expect(screen.getByText("sent 0")).toBeTruthy();
});
