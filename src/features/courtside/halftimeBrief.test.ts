import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");

// Made-up players and plays only.
const P = [
  { id: "a", name: "Ava Fixture", num: "4" },
  { id: "b", name: "Bea Fixture", num: "9" },
];
const ev = (k: string, q: number, extra: object = {}) => ({ id: k + q + Math.random(), k, p: "a", q, ...extra });
const shot = (q: number, m: boolean, x = 250, y = 60) => ev("shot", q, { x, y, m, v: Math.hypot(x - 250, y - 52.5) > 197.5 ? 3 : 2 });
const three = (q: number, m: boolean) => shot(q, m, 250, 300);
const oppScore = (q: number, d: number) => ({ id: "o" + Math.random(), k: "opp", p: null, q, d });
const oppPlay = (q: number, k: string) => ({ id: "o" + Math.random(), k: "opp", p: null, q, d: 0, detail: { id: "d" + Math.random(), k, p: "v", q } });
const times = <T,>(n: number, make: () => T) => Array.from({ length: n }, make);

function open(events: object[], game: object = {}, mode = "") {
  const dom = new JSDOM('<main><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously", url: "https://example.invalid/" });
  const w = dom.window;
  const g = { id: "g", tid: "t", opp: "Rams", date: "2027-01-05", period: 3, op: 0, done: false, timeoutTracking: true, players: P, events, ...game };
  w.eval(source + `\nwindow.sent = []; pipe = { postMessage: (m) => window.sent.push(JSON.parse(JSON.stringify(m))) };
    db = { teams: [{ id: "t", name: "Lions", season: "2026–27", players: ${JSON.stringify(P)} }], games: [${JSON.stringify(g)}] }; tid = "t"; gid = "g"; tab = "Live game"; ${mode}
    render();
    window.peek = () => ({ brief: JSON.parse(JSON.stringify(briefData(game()))), events: game().events.length, period: game().period, pending, panel, open: briefOpen });
    window.setPending = () => { pending = { x: 100, y: 100 }; };
    window.run = (code) => eval(code);`);
  const peek = () => (w as unknown as { peek: () => { brief: { us: number; them: number; state: string; sparse: boolean; next: string; coverage: string; patterns: Array<{ text: string; basis: string }> }; events: number; period: number; pending: unknown; panel: string; open: boolean } }).peek();
  return {
    w,
    peek,
    saves: () => (w as unknown as { sent: Array<{ type: string }> }).sent.filter((m) => m.type === "save").length,
    button: (label: string) => [...w.document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined,
    text: () => w.document.body.textContent || "",
    close: () => w.close(),
  };
}
// A first half with clear problems: 9 turnovers to their 3, and #4 with 3 fouls.
const strong = [...times(9, () => ev("TO", 1)), ...times(3, () => oppPlay(1, "TO")), ...times(3, () => ev("PF", 2)), shot(1, true), shot(2, true), ev("AST", 1), oppScore(1, 10), oppScore(2, 8)];

describe("Halftime Brief", () => {
  it("leads with the score and the two biggest recorded gaps, with their numbers and what they rest on", () => {
    const f = open(strong);
    try {
      const { brief } = f.peek();
      expect([brief.us, brief.them, brief.state]).toEqual([4, 18, "Halftime"]);
      expect(brief.patterns.map((p) => p.text)).toEqual(["Turnovers: 9 to their 3 (6 more).", "Foul trouble: #4 (3)."]);
      expect(brief.patterns[0].basis).toBe("Both teams’ turnovers were recorded.");
      expect(brief.patterns[1].basis).toBe("3 team fouls recorded.");
      expect(brief.next).toMatch(/^If the turnovers are coming early/);
      expect(brief.coverage).toContain("3 plays with detail, plus score-only entries");
    } finally {
      f.close();
    }
  });
  it("does not compare with opponent stats that were never recorded, or treat unrecorded stats as zero", () => {
    // Score-only opponent, no fouls and no rebounds recorded for anyone.
    const f = open([...times(7, () => ev("TO", 1)), ...times(8, () => shot(1, false)), ev("AST", 2), oppScore(1, 20)]);
    try {
      const { brief } = f.peek();
      expect(brief.patterns[0]).toEqual(expect.objectContaining({ text: "Turnovers: 7, against 1 assist.", basis: "Our plays only; opponent turnovers were not recorded." }));
      const said = JSON.stringify(brief);
      expect(said).not.toMatch(/their \d|Foul|boards|press|second-chance/i);
      expect(brief.coverage).toContain("Rams: score only, no play detail recorded.");
    } finally {
      f.close();
    }
  });
  it("uses paint and three-point splits only from shots with a recorded location, and offensive boards only when rebounds were recorded", () => {
    const located = [...times(5, () => shot(1, true)), shot(1, false), ...times(6, () => three(2, false)), ...times(4, () => ev("OREB", 2)), ev("DREB", 1)];
    const f = open(located);
    try {
      const texts = f.peek().brief.patterns.map((p) => p.text + " " + p.basis);
      expect(texts).toContain("Paint 5/6 (10 pts) · threes 0/6 (0 pts). Shot location recorded on 12 of 12 shots.");
      expect(texts).toContain("Offensive boards: 4 on 7 missed shots (57%). 7 missed field goals recorded.");
    } finally {
      f.close();
    }
  });
  it("says so when too little was recorded, instead of stretching it", () => {
    const f = open([shot(1, true), ev("TO", 1), oppScore(1, 2)]);
    try {
      f.w.eval("openBrief()");
      expect(f.peek().brief).toMatchObject({ sparse: true, patterns: [] });
      expect(f.text()).toContain("Too few plays recorded this half to call a pattern.");
      expect(f.text()).toContain("Lions 2 – 2 Rams");
    } finally {
      f.close();
    }
  });
  it("counts the first half only, whenever it is opened, in quarters and in halves", () => {
    const later = [...strong, ...times(5, () => ev("TO", 3)), oppScore(4, 30)];
    const q = open(later, { period: 4 });
    const h = open([...strong.filter((e) => (e as { q: number }).q === 1), ...times(6, () => ev("TO", 2))], { format: "halves", period: 2 });
    const early = open(strong.filter((e) => (e as { q: number }).q === 1), { period: 1 });
    try {
      expect(q.peek().brief).toMatchObject({ us: 4, them: 18, state: "First half only · game is now Q4" });
      expect(q.peek().brief.patterns[0].text).toBe("Turnovers: 9 to their 3 (6 more).");
      // Halves: the first half is period 1; period 2 plays are not in it.
      expect(h.peek().brief).toMatchObject({ state: "Halftime", them: 10 });
      expect(h.peek().brief.patterns[0].text).toBe("Turnovers: 9 to their 3 (6 more).");
      expect(early.peek().brief.state).toBe("Q1–Q2 in progress · not halftime yet");
    } finally {
      q.close();
      h.close();
      early.close();
    }
  });
  it("follows a saved correction and never adds or saves an event by being read", () => {
    const f = open(strong);
    try {
      const before = f.peek();
      f.w.eval("openBrief(); closeBrief(); openBrief()");
      expect(f.peek().events).toBe(before.events);
      expect(f.saves()).toBe(0);
      // The scorer removes four turnovers that were entered by mistake.
      (f.w as unknown as { run: (c: string) => void }).run(`closeBrief(); for (let i = 0; i < 4; i++) game().events.splice(game().events.findIndex((e) => e.k === "TO"), 1); save();`);
      expect(f.peek().brief.patterns.map((p) => p.text)).toContain("Turnovers: 5 to their 3 (2 more).");
      expect(f.peek().events).toBe(before.events - 4);
    } finally {
      f.close();
    }
  });
  it("shows a ready cue at halftime without opening, and returns in one tap with the scorer untouched", () => {
    const f = open(strong, { period: 2 });
    try {
      // Looking early does not use up the halftime cue.
      f.button("Halftime Brief")!.click();
      f.button("← Back to game")!.click();
      f.w.eval("nextPeriod()");
      expect(f.peek()).toMatchObject({ period: 3, panel: "", open: false });
      expect(f.button("Halftime Brief ready")!.className).toContain("ready");
      f.w.eval("setPending()");
      f.button("Halftime Brief ready")!.click();
      expect(f.text()).toContain("HALFTIME BRIEF · Halftime");
      f.button("← Back to game")!.click();
      expect(f.peek()).toMatchObject({ open: false, pending: { x: 100, y: 100 }, period: 3 });
      // Read once: the cue is gone, the button stays one tap away.
      expect(f.button("Halftime Brief ready")).toBeUndefined();
      expect(f.button("Halftime Brief")).toBeTruthy();
    } finally {
      f.close();
    }
  });
  it("is not available to a viewer", () => {
    const f = open(strong, { done: true }, "reader = true;");
    try {
      expect(f.button("Halftime Brief")).toBeUndefined();
      f.w.eval("openBrief()");
      expect(f.peek().open).toBe(false);
      expect(f.text()).not.toContain("HALFTIME BRIEF");
    } finally {
      f.close();
    }
  });
});
