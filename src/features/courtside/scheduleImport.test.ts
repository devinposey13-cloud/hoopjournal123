import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { addressProblem, check, confirmed, fromICal, fromPhoto, fromRSS, fromText, to24, toRows } from "./scheduleImport";

// Made-up feeds in the shapes the existing importer supports.
const ICS = `BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Varsity Basketball vs. Rams (Home)
DTSTART;TZID=America/New_York:20270105T190000
LOCATION:Main Gym
END:VEVENT
BEGIN:VEVENT
SUMMARY:Varsity Basketball @ Eagles
DTSTART;VALUE=DATE:20270112
END:VEVENT
BEGIN:VEVENT
SUMMARY:Titans
DTSTART:20270120T180000Z
END:VEVENT
BEGIN:VEVENT
DTSTART:20270121T180000
END:VEVENT
END:VCALENDAR`;
// The test environment can't match prefixed feed tags (ps:opponent, dc:date) the way
// browsers do, so this fixture uses the reader's plain title and pubDate path; the
// prefixed shape is covered by the browser walkthrough.
const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Rams vs. Lions</title><pubDate>Tue, 05 Jan 2027 12:00:00 GMT</pubDate><description>Jan 5 at 7:00 PM</description></item>
<item><title>Eagles vs Lions</title><pubDate>Tue, 12 Jan 2027 12:00:00 GMT</pubDate></item>
</channel></rss>`;

describe("Reading a schedule without inventing details", () => {
  it("keeps what a calendar states and leaves the rest empty", () => {
    const { games, skipped } = fromICal(ICS, "America/Chicago");
    expect(skipped).toBe(1);
    expect(games[0]).toMatchObject({ opp: "Rams", date: "2027-01-05", time: "19:00", tz: "America/New_York", side: "home", location: "Main Gym" });
    // All-day event: no time, no zone, no location made up.
    expect(games[1]).toMatchObject({ opp: "Eagles", date: "2027-01-12", time: "", tz: "", side: "away", location: "" });
    // No vs/@ marker: home or away is not stated. A UTC time is converted and says so.
    expect(games[2]).toMatchObject({ opp: "Titans", side: "", location: "", tz: "America/Chicago" });
    expect(games[2].notes!.join()).toContain("converted from UTC");
  });
  it("reads an RSS feed the same way", () => {
    const { games } = fromRSS(RSS, "America/Chicago");
    // A publication date is not a tip-off time, and "vs" in a title is not proof of a home game.
    expect(games[0]).toMatchObject({ opp: "Rams", date: "2027-01-05", time: "19:00", tz: "", side: "", location: "" });
    expect(games[1]).toMatchObject({ opp: "Eagles", date: "2027-01-12", time: "", side: "", location: "" });
    expect(fromText(RSS).games).toHaveLength(2);
    expect(fromText(ICS).games).toHaveLength(3);
  });
  it("says plainly what it cannot read", () => {
    expect(() => fromText("just some words")).toThrow(/doesn’t look like a calendar/);
    expect(() => fromText('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>x</title></entry></feed>')).toThrow(/Atom feed/);
  });
  it("turns a photo's TBD time and unknown side into empty fields, and holds unsure lines for review", () => {
    const rows = toRows(
      fromPhoto([
        { opponent: "Rams", date: "2027-01-05", time: "6:00 PM", location: "", home_or_away: "home", confidence: "high" },
        { opponent: "Eagles", date: "2027-01-12", time: "TBD", home_or_away: "unknown", confidence: "low" },
        { opponent: "Titans", date: "soon", time: "7pm", home_or_away: "away", confidence: "high" },
      ]),
      [],
    );
    expect(rows[0]).toMatchObject({ time: "18:00", side: "home", include: true });
    expect(rows[1]).toMatchObject({ time: "", side: "", include: false });
    const checked = check(rows, []);
    expect(checked[1].missing).toEqual(["Time TBD", "Home/away not stated", "Location not given"]);
    expect(checked[0].missing).toEqual(["Time zone not stated", "Location not given"]);
    expect(checked[2].errors).toContain("Enter the date.");
    expect(confirmed(rows, [])).toEqual([{ opp: "Rams", date: "2027-01-05", time: "18:00", tz: "", side: "home", location: "" }]);
  });
  it("understands common time spellings and nothing else", () => {
    expect([to24("6:00 PM"), to24("12:15 am"), to24("7pm"), to24("18:30"), to24("TBD"), to24("25:00"), to24("")]).toEqual(["18:00", "00:15", "19:00", "18:30", "", "", ""]);
  });
});

describe("Duplicates and existing games", () => {
  const existing = [{ opp: "Rams", date: "2027-01-05" }];
  const games = fromPhoto([
    { opponent: "RAMS!", date: "2027-01-05", time: "6:00 PM", confidence: "high" },
    { opponent: "Eagles", date: "2027-01-12", time: "6:00 PM", confidence: "high" },
    { opponent: "eagles", date: "2027-01-12", time: "7:00 PM", confidence: "high" },
  ]);
  it("never re-adds a game already on the team's schedule, even if ticked", () => {
    const rows = toRows(games, existing).map((r) => ({ ...r, include: true }));
    expect(check(rows, existing)[0].errors.join()).toContain("Already on this team’s schedule");
    expect(confirmed(rows, existing).map((g) => g.opp)).toEqual(["Eagles"]);
  });
  it("keeps the first of two identical lines and flags the second", () => {
    const rows = toRows(games, existing);
    expect(rows.map((r) => r.include)).toEqual([false, true, false]);
    expect(check(rows, existing)[2].warnings).toContain("Same opponent and date as another line.");
  });
});

describe("Addresses", () => {
  it("refuses MaxPreps pages with a useful explanation, and never fetches unknown hosts", () => {
    expect(addressProblem("https://www.maxpreps.com/va/some-school/basketball/schedule/")).toMatch(/MaxPreps pages can’t be imported.*screenshot/);
    expect(addressProblem("https://example.com/feed.rss")).toMatch(/paste the feed text/);
    expect(addressProblem("http://calendar.google.com/x.ics")).toMatch(/secure/);
    expect(addressProblem("https://169.254.169.254/latest")).not.toBe("");
    expect(addressProblem("https://calendar.google.com/calendar/ical/x/basic.ics")).toBe("");
  });
});

describe("The scorebook's side of a schedule import", () => {
  const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
  function open(setup: string) {
    const dom = new JSDOM('<main><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously", url: "https://example.invalid/" });
    const w = dom.window;
    w.eval(source + `\nwindow.sent = []; pipe = { postMessage: (m) => window.sent.push(JSON.parse(JSON.stringify(m))) };\n${setup}\nrender();\nwindow.book = () => JSON.parse(JSON.stringify(db));`);
    type Book = { teams: Array<{ schedule?: Array<Record<string, string>> }>; games: Array<{ id: string; done: boolean }> };
    return { w, sent: () => (w as unknown as { sent: Array<Record<string, unknown>> }).sent.filter((m) => m.type !== "immersive"), book: () => (w as unknown as { book: () => Book }).book(), text: () => w.document.body.textContent || "", close: () => w.close() };
  }
  const base = `db = { teams: [{ id: "t", name: "Falcons", season: "2026–27", players: [{ id: "p1", name: "Ava Stone", num: "4" }] }, { id: "u", name: "Owls", season: "2026–27", players: [] }],
    games: [{ id: "g1", tid: "t", date: "2027-01-05", opp: "Rams", op: 40, done: true, period: 4, players: [], events: [] }] }; tid = "t"; tab = "Schedule";`;
  it("adds scheduled games to this team only, never a scored game, and skips ones already there", () => {
    const f = open(base);
    try {
      expect(f.text()).toContain("No upcoming games yet.");
      f.w.eval("importSchedule()");
      expect(f.sent()[0]).toMatchObject({ type: "schedule-import", team: "t", existing: [{ opp: "Rams", date: "2027-01-05" }] });
      f.w.eval(`addScheduledGames([{opp:"rams",date:"2027-01-05",time:"18:00"},{opp:"Eagles",date:"2027-01-12",time:"",tz:"America/Chicago",side:"away",location:"Away Gym"},{opp:"Eagles",date:"2027-01-12"},{opp:"",date:"2027-02-01"},{opp:"Titans",date:"soon"}])`);
      const book = f.book();
      expect(book.teams[0].schedule).toMatchObject([{ opp: "Eagles", date: "2027-01-12", time: "", tz: "", side: "away", location: "Away Gym" }]);
      expect(book.teams[1].schedule).toBeUndefined();
      expect(book.games).toEqual([expect.objectContaining({ id: "g1", done: true })]);
      expect(f.sent().at(-1)).toEqual({ type: "schedule-added", added: 1, skipped: 4 });
      expect(f.text()).toContain("Time TBD");
    } finally {
      f.close();
    }
  });
  it("is closed to viewers and the sample", () => {
    for (const mode of ["reader = true;", "preview = true;"]) {
      const f = open(base + mode);
      try {
        f.w.eval(`importSchedule(); addScheduledGames([{opp:"Eagles",date:"2027-01-12"}])`);
        expect(f.sent()).toEqual([]);
        expect(f.book().teams[0].schedule).toBeUndefined();
      } finally {
        f.close();
      }
    }
  });
});
