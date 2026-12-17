import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { check, confirmed, toRows } from "./rosterImport";

const existing = [{ name: "Ava Stone", num: "4" }];

describe("Reviewing a roster read from a photo", () => {
  it("ticks only lines with nothing in doubt, and flags unreadable ones instead of guessing", () => {
    const rows = toRows(
      [
        { name: "Bea Moss", number: "9" },
        { name: "C?? Lane", number: "12", unclear: true },
        { name: "", number: "15" },
        { name: "Dee Park", number: "" },
      ],
      existing,
    );
    expect(rows.map((r) => r.include)).toEqual([true, false, false, false]);
    const checked = check(rows, existing);
    expect(checked[1].warnings.join()).toContain("Couldn’t read this line");
    expect(checked[2].errors).toContain("Enter the player’s name.");
    expect(checked[3].errors).toContain("Enter a jersey number (up to 3 digits).");
    expect(confirmed(rows, existing)).toEqual([{ name: "Bea Moss", num: "9" }]);
  });
  it("never adds a number that is already on the roster or repeated in the photo, even if ticked", () => {
    const rows = toRows(
      [
        { name: "New Kid", number: "4" },
        { name: "Bea Moss", number: "9" },
        { name: "Cy Lane", number: "9" },
      ],
      existing,
    ).map((r) => ({ ...r, include: true }));
    const checked = check(rows, existing);
    expect(checked[0].errors).toContain("#4 is already on this roster.");
    expect(checked[1].errors).toContain("#9 appears on more than one line.");
    expect(confirmed(rows, existing)).toEqual([]);
  });
  it("flags a repeated name for the coach to decide, unticked until they do", () => {
    const rows = toRows([{ name: "ava stone", number: "7" }, { name: "Bea Moss", number: "9" }, { name: "Bea Moss", number: "10" }], existing);
    expect(rows.map((r) => r.include)).toEqual([false, false, false]);
    expect(check(rows, existing)[0].warnings).toContain("ava stone is already on this roster.");
    rows[0].include = true;
    expect(confirmed(rows, existing)).toEqual([{ name: "ava stone", num: "7" }]);
  });
  it("rejects jersey numbers that are not 1–3 digits", () => {
    const rows = toRows([{ name: "Bea Moss", number: "1O" }, { name: "Cy Lane", number: "1234" }], []).map((r) => ({ ...r, include: true }));
    expect(confirmed(rows, [])).toEqual([]);
  });
});

describe("The scorebook's side of a roster import", () => {
  const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
  function open(setup: string) {
    const dom = new JSDOM('<main><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously", url: "https://example.invalid/" });
    const w = dom.window;
    w.eval(source + `\nwindow.sent = []; pipe = { postMessage: (m) => window.sent.push(JSON.parse(JSON.stringify(m))) };\n${setup}\nrender();\nwindow.book = () => JSON.parse(JSON.stringify({ db, draft: setupDraft }));`);
    const sent = () => (w as unknown as { sent: Array<Record<string, unknown>> }).sent.filter((m) => m.type !== "immersive");
    return { w, sent, book: () => (w as unknown as { book: () => { db: { teams: Array<{ players: Array<{ id: string; name: string; num: string }> }> }; draft: { players: Array<{ name: string; num: string }> } | null } }).book(), has: (label: string) => [...w.document.querySelectorAll("button")].some((b) => b.textContent?.trim() === label), close: () => w.close() };
  }
  const team = `db = { teams: [{ id: "t", name: "Falcons", season: "2026–27", players: [{ id: "p1", name: "Ava Stone", num: "4" }] }], games: [] }; tid = "t"; tab = "Teams";`;
  it("offers the import in the roster editor and adds only valid new rows, saving once and leaving existing players alone", () => {
    const f = open(team);
    try {
      expect(f.has("Import roster from photo")).toBe(true);
      f.w.eval("importRoster()");
      expect(f.sent()).toEqual([{ type: "roster-import", team: "t", limit: 100, existing: [{ name: "Ava Stone", num: "4" }] }]);
      f.w.eval(`addImportedPlayers([{name:"Bea Moss",num:"9"},{name:"Imposter",num:"4"},{name:"",num:"8"},{name:"Cy Lane",num:"x"}])`);
      expect(f.book().db.teams[0].players).toMatchObject([{ id: "p1", name: "Ava Stone", num: "4" }, { name: "Bea Moss", num: "9" }]);
      expect(f.sent().filter((m) => m.type === "save")).toHaveLength(1);
      expect(f.sent().at(-1)).toEqual({ type: "roster-added", added: 1, skipped: 3 });
    } finally {
      f.close();
    }
  });
  it("offers the import in team setup and keeps rows in the unsaved draft until setup finishes", () => {
    const f = open(`setupDraft = { name: "Falcons", season: "2026–27", players: [], step: 2 };`);
    try {
      expect(f.has("Import roster from photo")).toBe(true);
      f.w.eval("importRoster()");
      expect(f.sent()[0]).toMatchObject({ type: "roster-import", team: null, limit: 80, existing: [] });
      f.w.eval(`addImportedPlayers([{name:"Bea Moss",num:"9"}])`);
      expect(f.book().draft!.players).toMatchObject([{ name: "Bea Moss", num: "9" }]);
      expect(f.sent().some((m) => m.type === "save")).toBe(false);
    } finally {
      f.close();
    }
  });
  it("is closed to viewers and the sample", () => {
    const viewer = open(team + "reader = true;");
    const sample = open(team + "preview = true;");
    try {
      expect(sample.has("Import roster from photo")).toBe(false);
      for (const f of [viewer, sample]) {
        f.w.eval(`importRoster(); addImportedPlayers([{name:"Bea Moss",num:"9"}])`);
        expect(f.sent()).toEqual([]);
        expect(f.book().db.teams[0].players).toHaveLength(1);
      }
    } finally {
      viewer.close();
      sample.close();
    }
  });
});
