import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");

const roster = [
  { id: "p1", name: "Ava Stone", num: "4" },
  { id: "p2", name: "Bea Moss", num: "9" },
];
const shot = (p: string, v: number) => ({ k: "shot", p, q: 1, v, m: true, x: 50, y: 20 });
const game = (id: string, date: string, players: typeof roster, events: object[]) => ({ id, tid: "t", date, opp: "Rivals " + id, op: 30, done: true, period: 4, players, events });

// Loads the scorebook the way the host does, with a fake message pipe.
function open(setup: string) {
  const dom = new JSDOM('<main><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously", url: "https://example.invalid/" });
  const w = dom.window;
  w.eval(source + `\nwindow.sent = []; pipe = { postMessage: (m) => window.sent.push(JSON.parse(JSON.stringify(m))) };\n${setup}\nrender();`);
  return {
    text: () => w.document.body.textContent || "",
    document: w.document,
    click: (label: string) => ([...w.document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement).click(),
    has: (label: string) => [...w.document.querySelectorAll("button")].some((b) => b.textContent?.trim() === label),
    sent: (w as unknown as { sent: Array<Record<string, unknown>> }).sent,
    close: () => w.close(),
  };
}
const team = (players = roster) => `db = { teams: [{ id: "t", name: "Falcons", season: "2026–27", players: ${JSON.stringify(players)} }], games: [] }; tid = "t";`;

describe("Invite parent from the roster", () => {
  it("asks the host to invite for exactly that team and player, and saves nothing", () => {
    const f = open(team() + `tab = "Teams";`);
    try {
      (f.document.querySelector('button[aria-label="Invite parent to view Bea Moss"]') as HTMLButtonElement).click();
      expect(f.sent.filter((m) => m.type !== "immersive")).toEqual([{ type: "invite-parent", team: "t", athlete: "p2" }]);
    } finally {
      f.close();
    }
  });
  it("is not offered in the sample or to a viewer", () => {
    const sample = open(team() + `preview = true; tab = "Teams";`);
    const viewer = open(team() + `reader = true; tab = "Teams";`);
    try {
      expect(sample.has("Invite parent")).toBe(false);
      expect(viewer.has("Invite parent")).toBe(false);
      viewer.document.defaultView!.eval(`inviteParent("p1")`);
      expect(viewer.sent).toEqual([]);
    } finally {
      sample.close();
      viewer.close();
    }
  });
});

describe("A parent's one-player view", () => {
  // What the server sends for a one-player grant: that player only.
  const mine = [roster[0]];
  const book = (games: object[]) =>
    `db = { teams: [{ id: "t", name: "Falcons", season: "2026–27", players: ${JSON.stringify(mine)} }], games: ${JSON.stringify(games)} }; tid = "t"; reader = true; only = "p1"; athleteId = "p1";`;
  it("shows the player's finished games with the number used, last 3 and last 5, and no way to another view", () => {
    const f = open(book([game("a", "2026-11-01", mine, [shot("p1", 2), shot("p1", 3)]), game("b", "2026-11-08", mine, [shot("p1", 2)])]));
    try {
      expect(f.text()).toContain("Ava Stone");
      expect(f.text()).toContain("2 finalized rostered games");
      expect(f.has("Last 3")).toBe(true);
      expect(f.has("Last 5")).toBe(true);
      expect(f.document.getElementById("nav")!.children).toHaveLength(0);
      expect(f.document.querySelector("#app select")).toBeNull();
      expect(f.text()).not.toMatch(/Export|Season leaders|Bea Moss/);
    } finally {
      f.close();
    }
  });
  it("puts the My Game card under the stats; its buttons only message the host", () => {
    const f = open(book([game("a", "2026-11-01", mine, [shot("p1", 2)])]));
    try {
      const app = f.document.getElementById("app")!;
      expect(app.lastElementChild!.className).toBe("beyond");
      expect(f.text()).toContain("Take this beyond the box score");
      expect(f.text()).toContain("Use My Game to see longer-term progress, get personalized practice ideas, and ask Coach AI what to work on next.");
      f.click("Explore My Game");
      f.click("Show these stats in My Game");
      expect(f.sent).toEqual([{ type: "my-game" }, { type: "link-profile" }]);
    } finally {
      f.close();
    }
  });
  it("says so when there are no finished games yet, without inventing numbers", () => {
    const f = open(book([]));
    try {
      expect(f.text()).toContain("No finalized games for this player yet.");
      expect(f.text()).not.toMatch(/Per game|PTS by game/);
      expect(f.has("Explore My Game")).toBe(true);
    } finally {
      f.close();
    }
  });
  it("shows nothing about the team when the player is no longer on it", () => {
    const f = open(`db = { teams: [{ id: "t", name: "Falcons", season: "2026–27", players: [] }], games: [] }; tid = "t"; reader = true; only = "p1";`);
    try {
      expect(f.text()).toContain("no longer on the team");
    } finally {
      f.close();
    }
  });
});
