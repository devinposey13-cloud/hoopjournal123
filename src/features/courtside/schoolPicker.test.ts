import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { buildDirectory, DIRECTORY_URL, searchSchools } from "./schoolDirectory";

const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
const directory = buildDirectory(JSON.parse(readFileSync("public" + DIRECTORY_URL, "utf8")));
const existing = { id: "existing", name: "Falcons", season: "2026–27", players: [{ id: "p1", name: "Ava Stone", num: "4" }], logo: "data:image/png;base64,AAAA", theme: "blue" };
type Org = { type: string; key?: string; name?: string; city?: string; state?: string };
type Saved = { teams: Array<{ id: string; name: string; season: string; org?: Org }> };

// The scorebook with a stand-in host: searches are answered from the real school
// list, like the host does, unless the test says the search is down or silent.
function fixture({ hasTeam = false, host = "up" as "up" | "down" | "silent" } = {}) {
  const dom = new JSDOM('<main><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously", url: "https://example.invalid/" });
  const w = dom.window as unknown as Window & { timers: Array<{ fn: () => void; ms: number } | null>; sent: Array<{ type: string; id?: number; q?: string; book?: Saved }>; orgResults: (r: object) => void };
  dom.window.eval(`window.timers = []; window.sent = [];
    window.setTimeout = (fn, ms) => timers.push({ fn, ms });
    window.clearTimeout = (id) => { if (id) timers[id - 1] = null; };` + source + `
    pipe = { postMessage: (value) => window.sent.push(JSON.parse(JSON.stringify(value))) };
    if (${hasTeam}) { db.teams.push(${JSON.stringify(existing)}); tid = "existing"; tab = "Teams"; }
    render();`);
  const doc = w.document;
  const run = (ms: number) => {
    for (let i = 0; i < w.timers.length; i++) {
      const t = w.timers[i];
      if (t?.ms === ms) (w.timers[i] = null), t.fn();
    }
  };
  const field = hasTeam ? "tn" : "setup-name";
  const input = () => doc.getElementById(field) as HTMLInputElement;
  const f = {
    doc,
    input,
    sent: w.sent,
    searches: () => w.sent.filter((m) => m.type === "school-search" && m.q),
    saves: () => w.sent.filter((m) => m.type === "save").map((m) => m.book!),
    type(text: string) {
      input().value = text;
      input().dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      run(150);
      const ask = f.searches().at(-1);
      if (!ask || ask.q !== text.trim() || host === "silent") return;
      w.orgResults({ id: ask.id, ...(host === "up" ? { items: searchSchools(directory, ask.q!) } : { error: true }) });
    },
    wait: () => run(8000),
    key: (key: string) => input().dispatchEvent(new dom.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
    options: () => [...doc.querySelectorAll(`#${field}-list [role=option]`)].map((o) => o.textContent!.replace(/\s+/g, " ").trim()),
    option: (text: string) => [...doc.querySelectorAll<HTMLElement>(`#${field}-list [role=option]`)].find((o) => o.textContent!.includes(text))!,
    status: () => doc.getElementById(field + "-status")!.textContent!,
    open: () => !(doc.getElementById(field + "-list") as HTMLElement).hidden,
    pick: () => doc.getElementById(field + "-pick")!,
    click: (label: string) => ([...doc.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement).click(),
    finish() {
      f.click("Continue to roster");
      f.click("Add roster later");
      return f.saves().at(-1)!.teams.at(-1)!;
    },
    close: () => dom.window.close(),
  };
  return f;
}
const using = <T>(f: ReturnType<typeof fixture>, body: () => T) => {
  try {
    return body();
  } finally {
    f.close();
  }
};
const pgca = { type: "school", key: "mpsc:pgca", name: "Prince George's Christian Academy", city: "Landover", state: "MD" };

describe("Courtside School / AAU or Club team field", () => {
  it("suggests schools with city and state, and always offers the typed name", () => {
    const f = fixture();
    using(f, () => {
      expect(f.input().getAttribute("role")).toBe("combobox");
      f.type("PGCA");
      expect(f.searches().at(-1)).toMatchObject({ type: "school-search", q: "PGCA" });
      expect(f.options()[0]).toBe("Prince George's Christian AcademyLandover, MD");
      expect(f.options().at(-1)).toBe("Use “PGCA”");
      expect(f.input().getAttribute("aria-expanded")).toBe("true");
      expect(f.status()).toContain("found");
      f.type("Lincoln High School");
      expect(f.options()).toHaveLength(9);
      expect(new Set(f.options()).size).toBe(9);
      expect(f.status()).toContain("first 8 shown");
    });
  });
  it("starts loading the list when the empty field is focused, without searching", () => {
    const f = fixture();
    using(f, () => {
      const asked = () => f.sent.filter((m) => m.type === "school-search");
      expect(asked()).toHaveLength(0);
      f.input().dispatchEvent(new (f.doc.defaultView!.Event)("focus"));
      f.input().dispatchEvent(new (f.doc.defaultView!.Event)("focus"));
      expect(asked()).toEqual([{ type: "school-search", id: 0, q: "" }]);
      expect(f.open()).toBe(false);
    });
  });
  it("picks with the keyboard, shows an initials badge and saves the school's key", () => {
    const f = fixture();
    using(f, () => {
      f.type("shabach");
      f.key("ArrowDown");
      expect(f.input().getAttribute("aria-activedescendant")).toBe("setup-name-opt-0");
      expect(f.option("Prince George").getAttribute("aria-selected")).toBe("true");
      f.key("Enter");
      expect(f.doc.body.textContent).toContain("STEP 1 OF 2");
      expect(f.input().value).toBe("Prince George's Christian Academy");
      expect(f.open()).toBe(false);
      expect(f.pick().querySelector("div.badge")!.textContent).toBe("PG");
      expect(f.pick().querySelector("img")).toBeNull();
      expect(f.pick().textContent).toContain("Landover, MD");
      f.key("Enter");
      expect(f.doc.body.textContent).toContain("Add your roster");
      f.click("Add roster later");
      expect(f.saves()).toHaveLength(1);
      expect(f.saves()[0].teams[0]).toMatchObject({ name: "Prince George's Christian Academy", org: pgca });
    });
  });
  it("picks by tap, keeps the link while the name still starts with the school, and drops it otherwise", () => {
    const kept = fixture();
    using(kept, () => {
      kept.type("Prince Georges");
      kept.option("Prince George's Christian Academy").click();
      kept.type("Prince George's Christian Academy JV");
      expect(kept.open()).toBe(false);
      expect(kept.finish()).toMatchObject({ name: "Prince George's Christian Academy JV", org: pgca });
    });
    const reset = fixture();
    using(reset, () => {
      reset.type("PGCA");
      reset.option("Prince George's Christian Academy").click();
      reset.type("Landover Eagles");
      expect(reset.pick().textContent).toBe("");
      const team = reset.finish();
      expect(team.name).toBe("Landover Eagles");
      expect(team.org).toEqual({ type: "school" });
    });
    const removed = fixture();
    using(removed, () => {
      removed.type("PGCA");
      removed.option("Prince George's Christian Academy").click();
      removed.click("Remove");
      expect(removed.finish().org).toEqual({ type: "school" });
    });
  });
  it("lets a typed name through with the keyboard when nothing matches", () => {
    const f = fixture();
    using(f, () => {
      f.type("Zzqxj Hoops");
      expect(f.options()).toEqual(["Use “Zzqxj Hoops”"]);
      expect(f.status()).toContain("No school found");
      f.key("ArrowUp");
      f.key("Enter");
      expect(f.status()).toContain("as typed");
      expect(f.finish()).toMatchObject({ name: "Zzqxj Hoops", org: { type: "school" } });
    });
  });
  it("still creates the team when the search fails, never answers, or is ignored", () => {
    const down = fixture({ host: "down" });
    using(down, () => {
      down.type("Takoma Academy");
      expect(down.status()).toContain("unavailable");
      down.option("Use “Takoma Academy”").click();
      expect(down.finish()).toMatchObject({ name: "Takoma Academy", org: { type: "school" } });
    });
    const silent = fixture({ host: "silent" });
    using(silent, () => {
      silent.type("Takoma Academy");
      expect(silent.status()).toBe("Searching schools…");
      expect(silent.options()).toEqual(["Use “Takoma Academy”"]);
      silent.wait();
      expect(silent.status()).toContain("unavailable");
      expect(silent.finish().name).toBe("Takoma Academy");
    });
    const ignored = fixture({ host: "silent" });
    using(ignored, () => {
      ignored.type("Takoma Academy");
      expect(ignored.finish().name).toBe("Takoma Academy");
    });
  });
  it("requires the same fields as before", () => {
    const f = fixture();
    using(f, () => {
      f.click("Continue to roster");
      expect(f.doc.body.textContent).toContain("Enter your team name and season.");
      f.type("PGCA");
      (f.doc.getElementById("setup-season") as HTMLInputElement).value = "";
      f.click("Continue to roster");
      expect(f.doc.body.textContent).toContain("STEP 1 OF 2");
      expect(f.saves()).toHaveLength(0);
    });
  });
  it("offers AAU / Club without a search and says so", () => {
    const f = fixture();
    using(f, () => {
      f.click("AAU / Club");
      expect(f.doc.getElementById("setup-name-type-club")!.getAttribute("aria-pressed")).toBe("true");
      f.type("Takoma Academy");
      expect(f.searches()).toHaveLength(0);
      expect(f.status()).toContain("Club search isn’t available yet");
      expect(f.options()).toEqual(["Use “Takoma Academy”"]);
      expect(f.finish()).toMatchObject({ name: "Takoma Academy", org: { type: "club" } });
    });
  });
  it("ignores late or malformed answers", () => {
    const f = fixture({ host: "silent" });
    using(f, () => {
      f.type("Takoma");
      const old = f.searches().at(-1)!.id!;
      f.type("Takoma Academy");
      (f.doc.defaultView as unknown as { orgResults: (r: object) => void }).orgResults({ id: old, items: [{ key: "x", name: "<img src=x>", city: "A", state: "B" }] });
      expect(f.options()).toEqual(["Use “Takoma Academy”"]);
      (f.doc.defaultView as unknown as { orgResults: (r: object) => void }).orgResults({ id: f.searches().at(-1)!.id, items: [{ key: 5 }, null, { key: "k", name: "<b>Odd</b>", city: "A", state: "B" }] });
      expect(f.options()).toEqual(["<b>Odd</b>A, B", "Use “Takoma Academy”"]);
      expect(f.doc.querySelector("#setup-name-list b b")).toBeNull();
    });
  });
  it("adds another team from Teams without touching saved teams, and renaming drops a stale link", () => {
    const f = fixture({ hasTeam: true });
    using(f, () => {
      f.type("PGCA");
      f.option("Prince George's Christian Academy").click();
      f.click("Create");
      expect(f.doc.getElementById("create-team-error")!.textContent).toContain("Enter a team name");
      (f.doc.getElementById("season") as HTMLInputElement).value = "2026–27";
      f.click("Create");
      const book = f.saves().at(-1)!;
      expect(book.teams).toHaveLength(2);
      expect(book.teams[0]).toEqual(existing);
      expect(book.teams[1]).toMatchObject({ name: "Prince George's Christian Academy", season: "2026–27", org: pgca });
      expect(f.doc.querySelector(".org-linked")!.textContent).toBe("Prince George's Christian Academy — Landover, MD");
      (f.doc.getElementById("team-name") as HTMLInputElement).value = "Prince George's Christian Academy Varsity";
      f.click("Save team details");
      expect(f.saves().at(-1)!.teams[1].org).toEqual(pgca);
      (f.doc.getElementById("team-name") as HTMLInputElement).value = "Eagles";
      f.click("Save team details");
      expect(f.saves().at(-1)!.teams[1]).toMatchObject({ name: "Eagles", org: { type: "school" } });
      expect(f.saves().at(-1)!.teams[0]).toEqual(existing);
    });
  });
});
