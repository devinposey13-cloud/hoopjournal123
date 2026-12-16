import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { importTeams, scorebook } from "./cloud";

describe("Courtside scorebooks", () => {
  const empty = { teams: [], games: [] };
  const team = {
    name: "Falcons",
    id: "a",
    season: "2026",
    players: [{ id: "p", name: "Taylor", num: "4" }],
  };
  const game = {
    id: "g",
    tid: "a",
    period: 2,
    op: 0,
    date: "2026-11-01",
    opp: "Bears",
    players: team.players,
    done: false,
    events: [{ k: "FT+", p: "p", q: 2 }],
  };
  it("keeps samples and unrelated games out of cloud imports", () => {
    const data = importTeams(empty, {
      teams: [team, { ...team, id: "b", sample: true }],
      games: [game, { ...game, id: "g2", tid: "b" }],
    });
    expect(data.teams).toEqual([team]);
    expect(data.games).toEqual([game]);
    expect(() => importTeams(data, data)).toThrow("No new teams");
  });
  it("rejects unsafe identifiers and malformed shot data", () => {
    expect(
      scorebook.safeParse({ teams: [{ ...team, id: "'" }], games: [] }).success,
    ).toBe(false);
    expect(
      scorebook.safeParse({
        teams: [team],
        games: [{ ...game, events: [{ k: "shot", q: 1, x: "invalid" }] }],
      }).success,
    ).toBe(false);
  });
});
