import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buildDirectory, DIRECTORY_URL, normalize, searchSchools, SUGGESTION_LIMIT } from "./schoolDirectory";

const file = JSON.parse(readFileSync("public" + DIRECTORY_URL, "utf8"));
const directory = buildDirectory(file);
const names = (q: string) => searchSchools(directory, q).map((s) => `${s.name} — ${s.city}, ${s.state}`);
const mpsc = directory.schools.filter((s) => s.conference === "MPSC");

describe("Courtside school list", () => {
  it("holds the full list: 37,622 unique schools in 50 states and DC", () => {
    expect(file.count).toBe(37622);
    expect(directory.schools).toHaveLength(37622);
    expect(new Set(directory.schools.map((s) => s.key)).size).toBe(37622);
    const states = new Set(directory.schools.map((s) => s.state));
    expect(states.size).toBe(51);
    expect(states.has("DC")).toBe(true);
    for (const s of directory.schools) expect(s.name && s.city && /^[A-Z]{2}$/.test(s.state)).toBe(true);
  });
  it("keeps ids as text with their zeroes, and grade and source details", () => {
    const by = (key: string) => directory.schools.find((s) => s.key === key)!;
    expect(by("public:020070000486")).toMatchObject({ ncesId: "020070000486", sector: "public", city: "Thorne Bay", state: "AK", grades: ["9", "10", "11", "12"], sourceYear: "2025-26" });
    expect(by("private:00579528")).toMatchObject({ ncesId: "00579528", name: "Clinton Grace Christian School", sourceYear: "2023-24" });
    expect(by("private:A2190448").alternateIds).toEqual(["A2190447"]);
  });
  it("has the 10 MPSC 2026-27 schools, each found by its name and every alias", () => {
    expect(mpsc.map((s) => `${s.name} — ${s.city}, ${s.state}`).sort()).toEqual([
      "Bethe1 Academy — Manassas, VA",
      "Clinton Grace Christian School — Clinton, MD",
      "Fairfax Christian School — Dulles, VA",
      "Gillion Academy — Springfield, VA",
      "New Hope Academy — Landover Hills, MD",
      "Prince George's Christian Academy — Landover, MD",
      "Riverdale Baptist School — Upper Marlboro, MD",
      "Springdale Preparatory School — New Windsor, MD",
      "Takoma Academy — Takoma Park, MD",
      "The St. James Performance Academy — Springfield, VA",
    ]);
    for (const s of mpsc) {
      expect(s.conferenceSeason).toBe("2026-27");
      expect(s.conferenceSource).toBe("https://www.mpscathletics.com/26-27-members");
      // Short aliases such as RBS or FCS are shared with other schools, so the school
      // must be among the suggestions rather than the only one.
      for (const q of [s.name, ...s.aliases]) expect(searchSchools(directory, q, 50).map((x) => x.key), q).toContain(s.key);
    }
  });
  it("suggests Prince George's Christian Academy — Landover, MD for PGCA, Prince Georges and SHABACH", () => {
    const pgca = "Prince George's Christian Academy — Landover, MD";
    expect(names("PGCA")[0]).toBe(pgca);
    expect(names("SHABACH")[0]).toBe(pgca);
    expect(names("Prince Georges")).toContain(pgca);
    expect(names("  prince GEORGE’S christian. ")[0]).toBe(pgca);
  });
  it("ignores case, accents and punctuation", () => {
    expect(normalize("Peña’s  St.-James")).toBe("penas st james");
    expect(names("st james performance")).toContain("The St. James Performance Academy — Springfield, VA");
    expect(names("TAKOMA ACADEMY")[0]).toBe("Takoma Academy — Takoma Park, MD");
  });
  it("ranks exact and alias matches, then starts-with and word matches, then partial ones", () => {
    const exact = searchSchools(directory, "Takoma Academy", 50);
    expect(exact[0].key).toBe("private:00581209");
    const word = searchSchools(directory, "baptist riverdale", 50).map((s) => s.key);
    expect(word).toContain("mpsc:riverdale-baptist");
    const partial = searchSchools(directory, "akoma acad", 50).map((s) => s.key);
    expect(partial).toContain("private:00581209");
    const mixed = searchSchools(directory, "takoma", 50).map((s) => normalize(s.name));
    const starts = mixed.map((n) => n.startsWith("takoma"));
    expect(starts.lastIndexOf(true)).toBeLessThan(starts.includes(false) ? starts.indexOf(false) : Infinity);
  });
  it("tells same-name schools apart by their own city and state", () => {
    const same = searchSchools(directory, "Lincoln High School", 50).filter((s) => s.name === "Lincoln High School");
    expect(same.length).toBeGreaterThan(3);
    expect(new Set(same.map((s) => `${s.city}, ${s.state}`)).size).toBe(same.length);
    for (const s of same) expect(directory.schools.find((x) => x.key === s.key)).toMatchObject({ city: s.city, state: s.state });
  });
  it("caps the suggestions and waits for two characters", () => {
    expect(searchSchools(directory, "high")).toHaveLength(SUGGESTION_LIMIT);
    expect(searchSchools(directory, "a")).toEqual([]);
    expect(searchSchools(directory, " ' ")).toEqual([]);
    expect(searchSchools(directory, "zzqxj not a school")).toEqual([]);
  });
  it("answers quickly enough to type against", () => {
    const start = performance.now();
    for (const q of ["pr", "prince", "prince georges", "lincoln high", "st james"]) searchSchools(directory, q);
    expect((performance.now() - start) / 5).toBeLessThan(150);
  });
  it("reports an outage and tries again on the next search", async () => {
    vi.resetModules();
    const fresh = await import("./schoolDirectory");
    const down = vi.fn().mockRejectedValue(new TypeError("offline"));
    await expect(fresh.suggestSchools("PGCA", down)).rejects.toThrow();
    const missing = vi.fn().mockResolvedValue({ ok: false });
    await expect(fresh.suggestSchools("PGCA", missing)).rejects.toThrow();
    const up = vi.fn().mockResolvedValue({ ok: true, json: async () => file });
    expect((await fresh.suggestSchools("PGCA", up))[0]).toEqual({ key: "mpsc:pgca", name: "Prince George's Christian Academy", city: "Landover", state: "MD" });
    await fresh.suggestSchools("SHABACH", up);
    expect(up).toHaveBeenCalledTimes(1);
    expect(up).toHaveBeenCalledWith(DIRECTORY_URL);
  });
});
