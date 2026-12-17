// Server rules for Courtside team access, exercised as real signed-in accounts.
// Run only inside a draft, whose data is separate from the app:
//   bun tests/courtside/team-access.ts            (all rules except expiry)
//   bun tests/courtside/team-access.ts expired    (after ageing the invitation the first run printed)
// Fixture accounts use example.test addresses and never receive email.
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";

const url = process.env.SUPABASE_URL!;
const anon = process.env.SUPABASE_PUBLISHABLE_KEY!;
const admin = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("Refusing to run outside a draft backend.");
const stash = "/tmp/courtside-team-access.json";
const run = Date.now().toString(36);
const password = "Fixture-" + crypto.randomUUID();
let checks = 0;
function ok(condition: unknown, label: string) {
  if (!condition) throw new Error("FAILED: " + label);
  checks++;
  console.log("ok · " + label);
}
async function account(name: string, known?: { email: string; password: string }) {
  const email = known?.email ?? `${name}-${run}@example.test`;
  if (!known) {
    const made = await fetch(url + "/auth/v1/admin/users", {
      method: "POST",
      headers: { apikey: admin, Authorization: "Bearer " + admin, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    if (!made.ok) throw new Error("Could not create fixture account " + name);
  }
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: known?.password ?? password });
  if (error) throw new Error("Could not sign in fixture account " + name);
  const call = async (action: string, arg: object = {}) => {
    const { data, error } = await client.rpc("hj_courtside" as never, { action, arg } as never);
    if (error) throw new Error(error.message);
    return data as any;
  };
  const fails = async (action: string, arg: object, message: string, label: string) => {
    let seen = "accepted";
    try { await call(action, arg); } catch (e) { seen = (e as Error).message; }
    ok(seen === message, `${label} → "${message}"` + (seen === message ? "" : ` (got "${seen}")`));
  };
  return { email, call, fails };
}
const roster = [{ id: "p1", name: "Player One", num: "4" }, { id: "p2", name: "Player Two", num: "9" }];
const team = (id: string, name: string) => ({ id, name, season: "2026–27", players: roster });
const book = (teams: object[]) => ({
  teams,
  games: [
    { id: "final", tid: "a1", date: "2026-11-01", opp: "Bears", op: 10, done: true, period: 4, notes: "private coach note", players: roster,
      events: [{ k: "FT+", p: "p1", q: 1 }, { k: "AST", p: "p2", q: 1 }] },
    { id: "live", tid: "a1", date: "2026-11-08", opp: "Unfinished", op: 3, done: false, period: 1, players: roster, events: [{ k: "FT+", p: "p1", q: 1 }] },
  ],
});

if (process.argv[2] === "expired") {
  const saved = JSON.parse(readFileSync(stash, "utf8"));
  const late = await account("late", saved);
  await late.fails("accept", { token: saved.token }, "Invitation unavailable", "expired invitation is refused");
  ok((await late.call("read")).feeds.length === 0, "expired invitation gave no access");
  console.log(`${checks} checks passed`);
  process.exit(0);
}

const signedOut = createClient(url, anon, { auth: { persistSession: false } });
ok((await signedOut.rpc("hj_courtside" as never, { action: "read", arg: {} } as never)).error, "signed-out callers are refused");

const a = await account("coach-a"), b = await account("coach-b");
const v = await account("viewer"), w = await account("declined"), x = await account("invited");
const y = await account("wrong"), z = await account("reinvited"), late = await account("late");

// Creating a team
ok((await a.call("read")).owner === null, "a new account owns no scorebook");
await a.fails("code", { team: "a1" }, "Coach access required", "no team management before creating a team");
await a.fails("save", { version: 0, book: { teams: Array.from({ length: 51 }, (_, i) => team("t" + i, "T")), games: [] } }, "Invalid or oversized scorebook", "51 teams are refused");
await a.fails("save", { version: 0, book: { teams: [team("a1", "One"), team("a1", "Two")], games: [] } }, "Invalid or oversized scorebook", "duplicate team ids are refused");
await a.fails("save", { version: 0, book: { teams: [{ ...team("a1", "Big"), players: Array.from({ length: 101 }, (_, i) => ({ id: "p" + i, name: "P", num: "1" })) }], games: [] } }, "Invalid or oversized scorebook", "101 players are refused");
ok((await a.call("read")).owner === null, "a refused save creates nothing");
ok((await a.call("save", { version: 0, book: book([team("a1", "Falcons")]) })) === 1, "any verified account can create its first team");
ok((await a.call("read")).owner.book.teams.length === 1, "the creator owns the new team");
ok((await b.call("save", { version: 0, book: { teams: [team("b1", "Rivals")], games: [] } })) === 1, "a second account creates its own team");
ok((await b.call("read")).owner.book.teams[0].name === "Rivals" && !JSON.stringify(await b.call("read")).includes("Falcons"), "owners see only their own teams");

// Join codes and requests
await b.fails("code", { team: "a1" }, "Team unavailable", "an owner cannot make a code for another owner's team");
await v.fails("code", { team: "a1" }, "Coach access required", "a non-owner cannot make a code");
const code: string = await a.call("code", { team: "a1" });
ok(/^[0-9A-F]{16}$/.test(code), "join code is 16 random characters");
await v.fails("join", { code: "0000000000000000" }, "Join code not recognised", "a wrong code is refused");
await v.fails("join", { code: code.slice(0, 15) }, "Join code not recognised", "a partial code is refused");
await a.fails("join", { code }, "You already manage this team", "an owner cannot request their own team");
const typed = code.toLowerCase().replace(/(.{4})(?=.)/g, "$1-");
const asked = await v.call("join", { code: typed });
ok(asked.status === "pending" && asked.name === "Falcons" && Object.keys(asked).sort().join() === "name,season,status", "a valid code opens a pending request and reveals only the team name and season");
await v.call("join", { code });
let seen = await v.call("read");
ok(seen.feeds.length === 0 && seen.owner === null, "a pending request gives no access");
ok(seen.requests.length === 1 && Object.keys(seen.requests[0]).sort().join() === "id,name,season,status", "requests are deduplicated and show no roster or stats");
ok(!JSON.stringify(seen).match(/Player One|Bears|private coach note/), "pending requester sees no roster, games or notes");
let owner = await a.call("read");
ok(owner.pending.length === 1 && owner.pending[0].email === v.email, "the team owner sees the pending request");
ok((await b.call("read")).pending.length === 0, "another owner does not see it");
await b.fails("decide", { id: owner.pending[0].id, approve: true }, "Request unavailable", "another owner cannot approve it");
await v.fails("decide", { id: owner.pending[0].id, approve: true }, "Coach access required", "the requester cannot approve it");
await a.call("decide", { id: owner.pending[0].id, approve: true });
seen = await v.call("read");
ok(seen.feeds.length === 1 && seen.requests.length === 0, "approval gives access to that team");
const shared = JSON.stringify(seen.feeds[0].book);
ok(seen.feeds[0].book.games.length === 1 && !shared.match(/Unfinished|private coach note/), "approved viewers see only finalized games and no private notes");
await v.fails("grant", { team: "a1", email: y.email }, "Coach access required", "approved viewers cannot share the team");
ok((await v.call("save", { version: 0, book: { teams: [], games: [] } })) === 1 && (await a.call("read")).owner.book.teams[0].name === "Falcons", "a viewer's save only touches their own scorebook");
await v.fails("join", { code }, "You already have access to this team", "an approved viewer cannot request again");

await w.call("join", { code });
owner = await a.call("read");
await a.call("decide", { id: owner.pending.find((r: any) => r.email === w.email).id, approve: false });
seen = await w.call("read");
ok(seen.feeds.length === 0 && seen.requests[0].status === "declined", "a declined request gives no access");
ok((await w.call("join", { code })).status === "declined" && (await a.call("read")).pending.length === 0, "a declined requester cannot reopen the request");

const next: string = await a.call("code", { team: "a1" });
ok(next !== code, "replacing the code makes a new one");
await y.fails("join", { code }, "Join code not recognised", "the replaced code stops working");
await a.call("code", { team: "a1", mode: "off" });
await y.fails("join", { code: next }, "Join code not recognised", "a turned-off code stops working");

// Invitations
await v.fails("invite", { team: "a1", email: y.email }, "Check team, athlete and email", "a viewer with their own empty scorebook cannot invite to another team");
await b.fails("invite", { team: "a1", email: y.email }, "Check team, athlete and email", "another owner cannot invite to this team");
await a.fails("invite", { team: "a1", email: a.email }, "Check team, athlete and email", "owners cannot invite themselves");
const invite = await a.call("invite", { team: "a1", email: x.email.toUpperCase() });
ok(/^[0-9a-f]{64}$/.test(invite.token), "invitation link carries 64 random characters");
ok((await a.call("read")).invites.length === 1 && !JSON.stringify(await a.call("read")).includes(invite.token), "the link itself is never stored or shown again");
await y.fails("accept", { token: invite.token }, "Invitation unavailable", "the wrong account cannot use an invitation");
await y.fails("accept", { token: "f".repeat(64) }, "Invitation unavailable", "a made-up link is refused");
ok((await x.call("accept", { token: invite.token })).name === "Falcons", "the invited account accepts");
seen = await x.call("read");
ok(seen.feeds.length === 1 && seen.feeds[0].athlete === null && seen.owner === null, "an accepted invitation is read-only team access");
await x.fails("accept", { token: invite.token }, "Invitation unavailable", "an invitation cannot be reused");
ok((await a.call("read")).invites.length === 0, "a used invitation is closed");

const first = await a.call("invite", { team: "a1", email: z.email });
const second = await a.call("invite", { team: "a1", email: z.email });
ok((await a.call("read")).invites.length === 1, "one open invitation per email and team");
await z.fails("accept", { token: first.token }, "Invitation unavailable", "a replaced invitation stops working");
const open = (await a.call("read")).invites[0];
await b.call("uninvite", { id: open.id });
ok((await a.call("read")).invites.length === 1, "another owner cannot turn off this invitation");
await a.call("uninvite", { id: open.id });
await z.fails("accept", { token: second.token }, "Invitation unavailable", "a turned-off invitation is refused");
ok((await z.call("read")).feeds.length === 0, "refused invitations give no access");

// Multi-team and viewer isolation
const current = await a.call("read");
await a.call("save", { version: current.owner.version, book: { ...current.owner.book, teams: [...current.owner.book.teams, team("a2", "Second Squad")] } });
seen = await v.call("read");
ok(seen.feeds.length === 1 && seen.feeds[0].book.teams.length === 1 && !JSON.stringify(seen).includes("Second Squad"), "a viewer of one team sees nothing of the owner's other team");
ok(!JSON.stringify(await x.call("read")).includes("Rivals"), "viewers see nothing of other owners' teams");
const grant = (await a.call("read")).grants.find((g: any) => g.email === v.email);
await a.call("revoke", { id: grant.id });
ok((await v.call("read")).feeds.length === 0, "removing a viewer ends their access");
const reopened: string = await a.call("code", { team: "a1" });
ok((await v.call("join", { code: reopened })).status === "pending" && (await v.call("read")).feeds.length === 0, "a removed viewer can ask again but stays pending");

const ageing = await a.call("invite", { team: "a1", email: late.email });
writeFileSync(stash, JSON.stringify({ email: late.email, password, token: ageing.token }), { mode: 0o600 });
console.log(`${checks} checks passed. To check expiry, age the invitation for ${late.email} and run again with "expired".`);
