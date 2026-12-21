import { fireEvent, render, screen } from "@testing-library/react-native";
import { ReportSheet } from "../ReportSheet";

jest.mock("../../recite/engine", () => ({ MODEL_LABEL: "lite 1-int8" }));
jest.mock("../../recite/take", () => ({
  cutReport: jest.fn(async () => ({ reports: [], fromMs: 16_000, toMs: 316_000, expired: () => false })),
}));
jest.mock("..", () => ({
  reportsAvailable: true,
  consentFor: (training: boolean) => ({ policy: "p", version: "v", send: true, training, publicDataset: false }),
  submit: jest.fn(),
}));

/** The native switch: the one that holds the value (its row is a pressable with the switch role too). */
const training = () => screen.getAllByRole("switch").find((e) => "value" in e.props)!.props.value;

test("the training opt-in starts off every time the sheet opens", async () => {
  const { rerender } = await render(<ReportSheet target={{ kind: "missed" }} onClose={() => {}} />);
  await fireEvent.press(screen.getByText("Also use it to train and test future Tilawa models."));
  expect(training()).toBe(true);
  await rerender(<ReportSheet target={null} onClose={() => {}} />);
  await rerender(<ReportSheet target={{ kind: "missed" }} onClose={() => {}} />);
  expect(training()).toBe(false);
});

test("the sheet shows the stretch of the recitation it will send before Send", async () => {
  await render(<ReportSheet target={{ kind: "missed" }} onClose={() => {}} />);
  expect(await screen.findByText(/0:16.+5:16/)).toBeTruthy();
});

test("a moment whose audio has expired says so, and Send stays off", async () => {
  const { cutReport } = jest.requireMock("../../recite/take") as { cutReport: jest.Mock };
  const { AudioExpired } = jest.requireActual("../../recite/tape") as typeof import("../../recite/tape");
  cutReport.mockRejectedValueOnce(new AudioExpired());
  await render(<ReportSheet target={{ kind: "dispute", mistakeId: "s:1" }} onClose={() => {}} />);
  expect(await screen.findByText(/only the last 5 minutes/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
});

test("a clip whose moment leaves the tape while the sheet is open isn't sent: the sheet says the audio has expired", async () => {
  const { cutReport } = jest.requireMock("../../recite/take") as { cutReport: jest.Mock };
  const { submit } = jest.requireMock("..") as { submit: jest.Mock };
  let expired = false;
  cutReport.mockResolvedValueOnce({ reports: [], fromMs: 9_000, toMs: 38_000, expired: () => expired });
  await render(<ReportSheet target={{ kind: "dispute", mistakeId: "s:1" }} onClose={() => {}} />);
  await screen.findByText(/0:09.+0:38/);
  expired = true; // the reader kept reciting with the sheet open
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(/only the last 5 minutes/)).toBeTruthy();
  expect(screen.queryByText(/0:09.+0:38/)).toBeNull();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});
