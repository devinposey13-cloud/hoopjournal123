import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
const book = {
  active: "first",
  teams: [
    { id: "first", name: "Test Falcons", season: "2026–27", players: [{ id: "p1", name: "Alex Reed", num: "24" }, { id: "p2", name: "Sam Lane", num: "3" }] },
    { id: "second", name: "Test Lions", season: "2026–27", players: [] },
  ],
  games: [{ id: "g1", tid: "first", date: "2026-12-17", opp: "Tigers", op: 0, period: 1, done: true, players: [{ id: "p1", name: "Alex Reed", num: "24" }], events: [{ k: "BLK", p: "p1", q: 1 }] }],
};
function fixture(reader = false) {
  const dom = new JSDOM('<nav id="nav"></nav><div id="app"></div>', { runScripts: "dangerously" });
  const w = dom.window;
  w.confirm = () => true;
  w.eval(source + `\n db = ${JSON.stringify(book)}; tid = 'first'; tab = 'Teams'; reader = ${reader}; pipe = {postMessage: m => {if(m.type === 'save') window.saved = JSON.parse(JSON.stringify(m.book));}}; render(); window.run = code => eval(code); window.getBook = () => JSON.parse(JSON.stringify(db));`);
  const run = (code: string) => (w as unknown as { run: (code: string) => void }).run(code);
  return { w, run, get: () => (w as unknown as { getBook: () => typeof book }).getBook(), close: () => w.close() };
}
describe("Courtside team management", () => {
  it("renames only the active team and saves the unchanged history", () => {
    const f = fixture(); try {
      (f.w.document.getElementById("team-name") as HTMLInputElement).value = "  New Falcons  ";
      f.run("renameTeam()");
      expect(f.get().teams.map(t => t.name)).toEqual(["New Falcons", "Test Lions"]);
      expect(f.get().games).toEqual(book.games);
      expect((f.w as unknown as { saved: typeof book }).saved.teams[0].name).toBe("New Falcons");
    } finally { f.close(); }
  });
  it("refuses blank or oversized names", () => {
    for (const name of ["   ", "a".repeat(61)]) {
      const f = fixture(); try {
        (f.w.document.getElementById("team-name") as HTMLInputElement).value = name;
        f.run("renameTeam()");
        expect(f.get()).toEqual(book);
        expect(f.w.document.getElementById("team-name-error")?.textContent).toContain("1 and 60");
      } finally { f.close(); }
    }
  });
  it("deletes a roster player only after confirmation, preserving game rosters and events", () => {
    const f = fixture(); try {
      f.w.confirm = () => false;
      f.run("deletePlayer('p1')"); expect(f.get()).toEqual(book);
      f.w.confirm = () => true;
      f.run("deletePlayer('p1')");
      expect(f.get().teams[0].players.map(p => p.id)).toEqual(["p2"]);
      expect(f.get().teams[1]).toEqual(book.teams[1]);
      expect(f.get().games).toEqual(book.games);
    } finally { f.close(); }
  });
  it("cannot remove a player from a different team", () => {
    const f = fixture(); try { f.run("tid='second';deletePlayer('p1')"); expect(f.get()).toEqual(book); } finally { f.close(); }
  });
  it("deletes only the selected team and its games after confirmation", () => {
    const f = fixture(); try {
      f.w.confirm = () => false;
      f.run("deleteTeam()"); expect(f.get()).toEqual(book);
      f.w.confirm = () => true;
      f.run("deleteTeam()");
      expect(f.get().teams).toEqual([book.teams[1]]);
      expect(f.get().games).toEqual([]);
      expect(f.get().active).toBe("second");
      f.run("deleteTeam()");
      expect(f.get().teams).toEqual([]);
      expect(f.get().active).toBeNull();
      expect(f.w.document.body.textContent).toContain("Create your team");
    } finally { f.close(); }
  });
  it("read-only viewers have no management controls and cannot invoke them", () => {
    const f = fixture(true); try {
      expect(f.w.document.body.textContent).not.toContain("Save team name");
      expect(f.w.document.body.textContent).not.toContain("Delete player");
      expect(f.w.document.body.textContent).not.toContain("Delete team");
      f.run("renameTeam();deletePlayer('p1');deleteTeam()");
      expect(f.get()).toEqual(book);
    } finally { f.close(); }
  });
});