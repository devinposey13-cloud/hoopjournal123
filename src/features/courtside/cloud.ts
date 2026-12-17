import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

const id = z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/);
const player = z.object({
  id,
  name: z.string(),
  num: z.union([z.string(), z.number()]),
});
const roster = z.array(player);
const team = z
  .object({
    id,
    name: z.string(),
    season: z.string(),
    players: roster,
    sample: z.boolean().optional(),
  })
  .passthrough();
const event = z
  .object({
    k: z.enum([
      "shot",
      "FT+",
      "FT-",
      "OREB",
      "DREB",
      "AST",
      "STL",
      "BLK",
      "TO",
      "PF",
      "opp",
      "TIMEOUT",
    ]),
    p: id.nullish(),
    q: z.number(),
    v: z.number().nullish(),
    m: z.boolean().nullish(),
    x: z.number().nullish(),
    y: z.number().nullish(),
    d: z.number().optional(),
    side: z.enum(["home","away"]).optional(),
  })
  .passthrough();
const game = z
  .object({
    id,
    tid: id,
    date: z.string(),
    opp: z.string(),
    op: z.number(),
    done: z.boolean(),
    players: roster,
    events: z.array(event),
    visitors: roster.optional(),
    period: z.number().optional(),
    timeoutTracking: z.boolean().optional(),
  })
  .passthrough();
export const scorebook = z.object({
  teams: z.array(team),
  games: z.array(game),
  active: id.nullish(),
});
export type Book = z.infer<typeof scorebook>;
export type Owner = { book: Book; version: number };
export type Feed = {
  id: string;
  athlete: string | null;
  profile: string | null;
  book: Book;
};
export type Grant = {
  id: string;
  team: string;
  email: string;
  athlete: string | null;
};
// A person's own request to join a team: the team's name and season only.
export type JoinRequest = { id: string; status: "pending" | "declined"; name: string; season: string };
// What a team's owner sees for their own teams.
export type PendingRequest = { id: string; team: string; email: string };
export type Invite = { id: string; team: string; email: string; athlete: string | null; expires: string };
export type Access = {
  owner: Owner | null;
  feeds: Feed[];
  grants: Grant[];
  codes: Record<string, string>;
  pending: PendingRequest[];
  invites: Invite[];
  requests: JoinRequest[];
};

// Narrow local RPC signature until the generated Supabase types are refreshed.
export async function rpc<T>(action: string, arg: object = {}): Promise<T> {
  const client = supabase as unknown as {
    rpc(
      name: string,
      params: object,
    ): Promise<{ data: T; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc("hj_courtside", { action, arg });
  if (error) throw new Error(error.message);
  return data;
}
export async function read() {
  const state = await rpc<Access>("read");
  if (state.owner) state.owner.book = scorebook.parse(state.owner.book);
  state.codes ??= {};
  state.pending ??= [];
  state.invites ??= [];
  state.requests ??= [];
  state.feeds = state.feeds.filter(
    (f) => f.book && scorebook.safeParse(f.book).success,
  );
  return state;
}
export function importTeams(current: Book, input: unknown): Book {
  const incoming = scorebook.parse(input);
  const ids = new Set(current.teams.map((t) => t.id));
  const teams = incoming.teams.filter((t) => !t.sample && !ids.has(t.id));
  if (!teams.length)
    throw Error("No new teams. Samples and existing teams are skipped.");
  const games = incoming.games.filter((g) => teams.some((t) => t.id === g.tid));
  if (games.some((g) => !g.period || !g.players.length))
    throw Error("A game is missing its roster or period.");
  const result = {
    active: teams[0].id,
    teams: [...current.teams, ...teams],
    games: [...current.games, ...games],
  };
  for (const rows of [result.teams, result.games]) {
    if (new Set(rows.map((x) => x.id)).size !== rows.length)
      throw Error("Duplicate IDs in backup.");
  }
  return result;
}
