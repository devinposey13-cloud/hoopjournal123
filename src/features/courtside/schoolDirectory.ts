// US high school directory for the Courtside team form. The full list is one static
// file, fetched the first time a coach types in the field and searched on the device,
// so nothing a coach types is sent anywhere and nothing a coach saves changes the list.
export const DIRECTORY_URL = "/courtside/us-high-schools-v1.json";
export const SUGGESTION_LIMIT = 8;

export type School = {
  key: string;
  sector: string;
  ncesId: string;
  name: string;
  city: string;
  state: string;
  grades: string[];
  sourceYear: string;
  aliases: string[];
  conference: string;
  conferenceSeason: string;
  conferenceSource: string;
  alternateIds: string[];
};
export type Suggestion = Pick<School, "key" | "name" | "city" | "state">;
type Entry = { school: School; name: string; aliases: string[]; hay: string };
export type Directory = { schools: School[]; entries: Entry[] };

// Case, accent and punctuation insensitive: "Prince George's" = "prince georges".
export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const list = (value: string) => (value ? value.split("|") : []);

export function buildDirectory(file: { columns: string[]; rows: string[][] }): Directory {
  const at = (name: string) => {
    const i = file.columns.indexOf(name);
    if (i < 0) throw new Error("School list is missing " + name);
    return i;
  };
  const c = {
    key: at("school_key"), sector: at("sector"), ncesId: at("nces_id"), name: at("school_name"), city: at("city"),
    state: at("state"), grades: at("high_school_grades_offered"), sourceYear: at("source_school_year"),
    aliases: at("search_aliases"), conference: at("athletic_conference"), conferenceSeason: at("conference_season"),
    conferenceSource: at("conference_source_url"), alternateIds: at("alternate_nces_ids"),
  };
  const schools = file.rows.map((r): School => ({
    key: r[c.key], sector: r[c.sector], ncesId: r[c.ncesId], name: r[c.name], city: r[c.city], state: r[c.state],
    grades: list(r[c.grades]), sourceYear: r[c.sourceYear], aliases: list(r[c.aliases]), conference: r[c.conference],
    conferenceSeason: r[c.conferenceSeason], conferenceSource: r[c.conferenceSource], alternateIds: list(r[c.alternateIds]),
  }));
  const entries = schools.map((school) => {
    const name = normalize(school.name);
    const aliases = school.aliases.map(normalize).filter(Boolean);
    return { school, name, aliases, hay: " " + [name, ...aliases].join(" | ") + " " };
  });
  return { schools, entries };
}

// 0 exact name or alias, 1 name or alias starts with the text, 2 every word typed
// starts a word, 3 the text appears somewhere inside. Location is never guessed from
// a name: city and state come only from the school's own row.
function rank(e: Entry, query: string, words: string[]) {
  for (const w of words) if (!e.hay.includes(w)) return -1;
  if (e.name === query || e.aliases.includes(query)) return 0;
  if (e.name.startsWith(query) || e.aliases.some((a) => a.startsWith(query))) return 1;
  if (words.every((w) => e.hay.includes(" " + w))) return 2;
  return 3;
}

export function searchSchools(directory: Directory, text: string, limit = SUGGESTION_LIMIT): Suggestion[] {
  const query = normalize(text);
  if (query.length < 2) return [];
  const words = query.split(" ");
  const found: Array<{ e: Entry; r: number }> = [];
  for (const e of directory.entries) {
    const r = rank(e, query, words);
    if (r >= 0) found.push({ e, r });
  }
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  found.sort(
    (a, b) =>
      a.r - b.r ||
      order(a.e.name, b.e.name) ||
      order(a.e.school.state, b.e.school.state) ||
      order(a.e.school.city, b.e.school.city) ||
      order(a.e.school.key, b.e.school.key),
  );
  return found.slice(0, limit).map(({ e: { school } }) => ({ key: school.key, name: school.name, city: school.city, state: school.state }));
}

let loading: Promise<Directory> | undefined;
// One download per visit; a failed one is forgotten so the next keystroke retries.
export function loadDirectory(get: typeof fetch = fetch): Promise<Directory> {
  loading ??= get(DIRECTORY_URL)
    .then((r) => {
      if (!r.ok) throw new Error("School list unavailable");
      return r.json();
    })
    .then(buildDirectory)
    .catch((e) => {
      loading = undefined;
      throw e;
    });
  return loading;
}
export const suggestSchools = (text: string, get?: typeof fetch) => loadDirectory(get).then((d) => searchSchools(d, text));
