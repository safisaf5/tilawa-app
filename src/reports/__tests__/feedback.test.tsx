import { fireEvent, render, screen } from "@testing-library/react-native";
import Feedback from "../../../app/feedback";

jest.mock("expo-network", () => ({ addNetworkStateListener: () => ({ remove() {} }) }));
jest.mock("expo-router", () => ({ router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() } }));

const fetchMock = jest.fn();
beforeAll(() => Object.defineProperty(globalThis, "fetch", { value: fetchMock, writable: true, configurable: true }));

test("a note that fails to send stays, survives leaving the screen, and the retry reuses its id", async () => {
  fetchMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true, status: 201 });
  const first = await render(<Feedback />);
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Send feedback"), "Larger text please ");
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(/Couldn't send/)).toBeTruthy();
  await first.unmount();

  await render(<Feedback />);
  expect(screen.getByDisplayValue("Larger text please ")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(/Thank you/)).toBeTruthy();

  const [failed, sent] = fetchMock.mock.calls.map(([url, init]) => ({ url, ...JSON.parse(init.body) }));
  expect(sent).toEqual(failed);
  expect(sent).toMatchObject({ url: "https://tilawa.dev/api/v1/feedback", message: "Larger text please", lang: "en" });
});

test("a sent note is gone when the screen opens again", async () => {
  await render(<Feedback />);
  expect(screen.getByLabelText("Send feedback").props.value).toBe("");
});
