// Courtside team schedule import. Feeds and calendars go through the same readers
// My Game uses (parseICalSchedule, parseRSSSchedule); this module only adds what a
// coach needs to review: which details the source really stated and which it did
// not. Nothing missing is filled in: an unknown time, time zone, side or place
// stays empty and is shown as "TBD" or "not stated".
import { detectScheduleFormat, parseICalSchedule } from "@/utils/icalParser";
import { parseRSSSchedule } from "@/utils/rssParser";

export type Side = "" | "home" | "away";
export type Game = { opp: string; date: string; time: string; tz: string; side: Side; location: string };
export type Known = { opp: string; date: string };
// doubt: reasons the coach must look before the row is ticked. notes: plain facts about the source.
export type Row = Game & { key: number; include: boolean; doubt: string[]; notes: string[] };
export type Checked = Row & { errors: string[]; warnings: string[]; missing: string[] };
type Draft = Game & { doubt?: string[]; notes?: string[] };

export const deviceZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
};
const pad = (n: number) => String(n).padStart(2, "0");
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));
const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sameGame = (a: Known, b: Known) => a.date === b.date && norm(a.opp) === norm(b.opp);

/** "6:00 PM", "6pm" or "18:00" as HH:MM; anything else (including "TBD") is unknown. */
export function to24(text: string): string {
  const m = text.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m?\.?$/i);
  if (m) {
    const h = (Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
    const out = `${pad(h)}:${m[2] ?? "00"}`;
    return Number(m[1]) >= 1 && Number(m[1]) <= 12 && isTime(out) ? out : "";
  }
  const plain = text.trim().match(/^(\d{1,2}):(\d{2})$/);
  return plain && isTime(`${pad(Number(plain[1]))}:${plain[2]}`) ? `${pad(Number(plain[1]))}:${plain[2]}` : "";
}

/** Calendar (.ics) text. Each event is read by the existing calendar reader; start time and zone come straight from the event. */
export function fromICal(content: string, zone = deviceZone()): { games: Draft[]; skipped: number } {
  const blocks = content.replace(/\r?\n[ \t]/g, "").match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) || [];
  const games: Draft[] = [];
  let skipped = 0;
  for (const block of blocks) {
    let found: ReturnType<typeof parseICalSchedule> = [];
    try {
      found = parseICalSchedule(block);
    } catch {
      /* not a readable event */
    }
    const start = block.match(/DTSTART((?:;[^:\r\n]*)?):([^\r\n]+)/i);
    const value = start?.[2].trim() ?? "";
    const stamp = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
    if (!found.length || !stamp) {
      skipped++;
      continue;
    }
    const summary = block.match(/SUMMARY(?:;[^:\r\n]*)?:([^\r\n]+)/i)?.[1] ?? "";
    const description = block.match(/DESCRIPTION(?:;[^:\r\n]*)?:([^\r\n]+)/i)?.[1] ?? "";
    const stated =
      /\((home|away)\)\s*$/i.test(summary.trim()) || /(^|\s)(vs\.?|@|at)\s/i.test(summary) || /home game|away game|road game|\((home|away)\)/i.test(description);
    const notes: string[] = [];
    let date = `${stamp[1]}-${stamp[2]}-${stamp[3]}`;
    let time = stamp[4] ? `${stamp[4]}:${stamp[5]}` : "";
    let tz = start![1].match(/TZID=([^;:]+)/i)?.[1] ?? "";
    if (stamp[7]) {
      // A UTC time is shown in this device's time zone, and says so.
      const at = new Date(Date.UTC(+stamp[1], +stamp[2] - 1, +stamp[3], +stamp[4], +stamp[5]));
      date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
      time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
      tz = zone;
      notes.push(`Time converted from UTC to ${zone || "this device’s time zone"}.`);
    }
    games.push({
      opp: found[0].opponent.slice(0, 80),
      date,
      time,
      tz,
      side: stated ? (found[0].isHome ? "home" : "away") : "",
      location: /(^|\n)LOCATION(?:;[^:\r\n]*)?:/i.test(block) ? found[0].location.slice(0, 120) : "",
      notes,
    });
  }
  return { games, skipped };
}

/** RSS feed text, item by item through the existing feed reader. Atom feeds are not something that reader supports. */
export function fromRSS(content: string, zone = deviceZone()): { games: Draft[]; skipped: number } {
  const doc = new DOMParser().parseFromString(content, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("That isn’t a readable feed. Paste the whole feed text, starting with <?xml or <rss.");
  const items = [...doc.querySelectorAll("item")];
  if (!items.length && doc.querySelector("entry")) throw new Error("This is an Atom feed, which the importer can’t read yet. Use an RSS or calendar (.ics) feed, or upload a screenshot.");
  const games: Draft[] = [];
  let skipped = 0;
  for (const item of items) {
    let found: ReturnType<typeof parseRSSSchedule> = [];
    try {
      found = parseRSSSchedule(`<rss><channel>${new XMLSerializer().serializeToString(item)}</channel></rss>`);
    } catch {
      /* not a readable item */
    }
    if (!found.length || !isDate(found[0].date)) {
      skipped++;
      continue;
    }
    const description = item.querySelector("description")?.textContent ?? "";
    const written = description.match(/at (\d{1,2}:\d{2}\s*(?:AM|PM))/i)?.[1];
    const stamped = /T\d{2}:\d{2}/.test(item.querySelector("date")?.textContent ?? "");
    const notes: string[] = [];
    if (!written && stamped) notes.push(`Time shown in ${zone || "this device’s time zone"}.`);
    games.push({
      opp: found[0].opponent.slice(0, 80),
      date: found[0].date,
      time: written ? to24(written) : stamped ? to24(found[0].time) : "",
      tz: !written && stamped ? zone : "",
      // The feed reader only recognises "at Opponent" as away; anything else is not stated.
      side: found[0].isHome ? "" : "away",
      location: /Tournament|Classic|Showcase/i.test(description) && found[0].location !== "Home" ? found[0].location.slice(0, 120) : "",
      notes,
    });
  }
  return { games, skipped };
}

/** Feed or calendar text, whichever it is. */
export function fromText(content: string, zone = deviceZone()) {
  const text = content.trim();
  if (text.length > 1024 * 1024) throw new Error("That text is over 1 MB. Paste a smaller feed.");
  const format = detectScheduleFormat(text);
  if (format === "ical") return fromICal(text, zone);
  if (format === "rss" || /^</.test(text)) return fromRSS(text, zone);
  throw new Error("That doesn’t look like a calendar (.ics) or RSS feed. Paste the feed text itself, or upload a screenshot of the schedule.");
}

/** Lines read from a photo by the existing schedule photo reader. */
export function fromPhoto(found: Array<{ opponent?: string; date?: string; time?: string; location?: string; home_or_away?: string; confidence?: string }>): Draft[] {
  return found.slice(0, 200).map((g) => ({
    opp: (g.opponent ?? "").trim().slice(0, 80),
    date: isDate(g.date ?? "") ? g.date! : "",
    time: to24(g.time ?? ""),
    tz: "",
    side: g.home_or_away === "home" || g.home_or_away === "away" ? g.home_or_away : "",
    location: (g.location ?? "").trim().slice(0, 120),
    doubt: g.confidence === "high" ? [] : ["The reader wasn’t sure about this line. Check it against the picture."],
    notes: ["If the picture didn’t show a year, check the date."],
  }));
}

export function check(rows: Row[], existing: Known[]): Checked[] {
  return rows.map((row) => {
    const errors: string[] = [];
    const warnings = [...row.doubt];
    if (!row.opp.trim()) errors.push("Enter the opponent.");
    if (!isDate(row.date)) errors.push("Enter the date.");
    if (row.time && !isTime(row.time)) errors.push("Enter the time, or leave it empty for TBD.");
    if (row.opp.trim() && isDate(row.date)) {
      if (existing.some((g) => sameGame(g, row))) errors.push("Already on this team’s schedule for that date. It won’t be added again.");
      else if (rows.some((r) => r.key !== row.key && sameGame(r, row))) warnings.push("Same opponent and date as another line.");
    }
    const missing = [!row.time && "Time TBD", row.time && !row.tz && "Time zone not stated", !row.side && "Home/away not stated", !row.location.trim() && "Location not given"].filter(
      Boolean,
    ) as string[];
    return { ...row, errors, warnings, missing };
  });
}

/** Rows to review. A row starts ticked only when it has no error and nothing in doubt; the first of two identical lines stays ticked. */
export function toRows(games: Draft[], existing: Known[]): Row[] {
  const rows: Row[] = games.map((g, key) => ({ ...g, key, include: false, doubt: g.doubt ?? [], notes: g.notes ?? [] }));
  return check(rows, existing).map(({ errors, warnings, missing, ...row }, i) => ({
    ...row,
    include: !errors.length && !row.doubt.length && !rows.slice(0, i).some((r) => r.opp.trim() && sameGame(r, row)),
  }));
}

/** What will be added: ticked rows without errors, and never two of the same game. */
export function confirmed(rows: Row[], existing: Known[]): Game[] {
  const out: Game[] = [];
  for (const r of check(rows, existing)) {
    if (!r.include || r.errors.length || out.some((g) => sameGame(g, r))) continue;
    out.push({ opp: r.opp.trim(), date: r.date, time: r.time, tz: r.time ? r.tz : "", side: r.side, location: r.location.trim() });
  }
  return out;
}

// Addresses the existing server fetcher accepts. Anything else is not fetched.
const FETCHABLE = ["calendar.google.com", "drive.google.com", "outlook.live.com", "outlook.office365.com", "calendar.yahoo.com", "ical.mac.com"];
/** Why an address will not be fetched, or "" when the existing fetcher may try it. */
export function addressProblem(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return "Enter the full address, starting with https://.";
  }
  const host = url.hostname.toLowerCase();
  if (host === "maxpreps.com" || host.endsWith(".maxpreps.com"))
    return "MaxPreps pages can’t be imported: MaxPreps offers no schedule feed this app is allowed to read, and its terms don’t permit collecting pages automatically. Upload a screenshot of the schedule instead, or use an official calendar feed if your school provides one.";
  if (url.protocol !== "https:") return "Only secure (https://) addresses can be fetched.";
  if (!FETCHABLE.some((d) => host === d || host.endsWith("." + d)))
    return "For safety, addresses are only fetched from Google Calendar, Google Drive, Outlook, Yahoo Calendar and iCloud. For any other feed, open the address yourself and paste the feed text below, or upload a screenshot.";
  return "";
}
