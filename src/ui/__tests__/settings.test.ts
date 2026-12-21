/* eslint-disable @typescript-eslint/no-require-imports -- each test loads a fresh database and settings module */
type Db = typeof import("../../progress/db")["db"];
type SettingsModule = typeof import("../settings");

/** A fresh in-memory database holding `rows`, and the settings module as it loads over it. */
function launch(rows: Record<string, unknown> = {}, db?: Db): { db: Db; settings: SettingsModule } {
  let out!: { db: Db; settings: SettingsModule };
  jest.isolateModules(() => {
    const fresh = db ?? (require("../../progress/db") as typeof import("../../progress/db")).db;
    if (db) jest.doMock("../../progress/db", () => ({ db }));
    for (const [k, v] of Object.entries(rows)) fresh.runSync("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", k, JSON.stringify(v));
    out = { db: fresh, settings: require("../settings") as SettingsModule };
  });
  return out;
}

afterEach(() => jest.dontMock("../../progress/db"));

test("Normal is the default and keeps existing unrelated settings", () => {
  const { settings } = launch({ theme: "dark", share: "yes", onboarded: true });
  expect(settings.getSettings()).toMatchObject({
    theme: "dark", share: "yes", onboarded: true, checkingLevel: "normal", pronunciation: true,
    pronunciationGroups: ["letters", "vowels", "madd"], alerts: true, prompt: true, background: false,
  });
});

test("switching levels persists the matching rules and leaves other preferences alone", () => {
  const { settings, db } = launch({ teacher: true });
  for (const [checkingLevel, pronunciationGroups] of [
    ["easy", []],
    ["strict", ["letters", "vowels", "madd", "tafkheem", "ghunna", "qalqalah"]],
    ["normal", ["letters", "vowels", "madd"]],
  ] as const) {
    settings.setSettings({ checkingLevel });
    const expected = { checkingLevel, pronunciation: checkingLevel !== "easy", pronunciationGroups, teacher: true };
    expect(settings.getSettings()).toMatchObject(expected);
    expect(launch({}, db).settings.getSettings()).toMatchObject(expected);
  }
});

test("existing custom choices survive upgrades and later edits survive a restart", () => {
  const { settings, db } = launch({ pronunciation: false, pronunciationGroups: ["madd"] });
  expect(settings.getSettings()).toMatchObject({ checkingLevel: "normal", pronunciation: false, pronunciationGroups: ["madd"] });
  settings.setSettings({ checkingLevel: "strict" });
  settings.setSettings({ pronunciationGroups: ["ghunna"] });
  expect(launch({}, db).settings.getSettings()).toMatchObject({ checkingLevel: "strict", pronunciation: true, pronunciationGroups: ["ghunna"] });
});

test("pronunciation choices persist across launches", () => {
  const first = launch();
  first.settings.setSettings({ pronunciation: true, pronunciationGroups: ["madd", "ghunna"] });
  const again = launch({}, first.db);
  expect(again.settings.getSettings()).toMatchObject({ pronunciation: true, pronunciationGroups: ["madd", "ghunna"] });
});
