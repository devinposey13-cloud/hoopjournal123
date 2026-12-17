"""Server-side checks for one-player parent invitations in Courtside.

Runs only against a draft's own local backend, with made-up example.com accounts
it creates itself. It never contacts a hosted project or any outside service.
Usage (inside a draft sandbox):  python3 supabase/tests/courtside_parent_invite_check.py
"""
import json, os, secrets, sys, urllib.request, urllib.error, urllib.parse

URL = os.environ["SUPABASE_URL"].rstrip("/")
host = urllib.parse.urlparse(URL).hostname
if host not in ("127.0.0.1", "localhost"):
    sys.exit("Refusing to run: this check only runs against a draft's local backend.")
ANON = os.environ["SUPABASE_PUBLISHABLE_KEY"]
SERVICE = os.environ["SUPABASE_SERVICE_ROLE_KEY"]


def http(method, path, body=None, token=None, key=ANON, prefer=None):
    headers = {"apikey": key, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if prefer:
        headers["Prefer"] = prefer
    req = urllib.request.Request(URL + path, method=method, headers=headers,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req) as r:
            text = r.read().decode()
            return r.status, json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        text = e.read().decode()
        try:
            return e.code, json.loads(text)
        except ValueError:
            return e.code, text


def account(name):
    """A confirmed made-up account with a fresh throwaway password; returns (id, email, jwt)."""
    email = f"hj-check-{name}@example.com"
    password = secrets.token_urlsafe(24)
    admin = dict(token=SERVICE, key=SERVICE)
    status, made = http("POST", "/auth/v1/admin/users", {"email": email, "password": password, "email_confirm": True}, **admin)
    if status >= 300:
        _, page = http("GET", "/auth/v1/admin/users?per_page=1000", **admin)
        uid = next(u["id"] for u in page["users"] if u["email"] == email)
        http("PUT", "/auth/v1/admin/users/" + uid, {"password": password}, **admin)
    else:
        uid = made["id"]
    status, session = http("POST", "/auth/v1/token?grant_type=password", {"email": email, "password": password})
    assert status == 200, session
    return uid, email, session["access_token"]


def rpc(token, action, arg=None):
    return http("POST", "/rest/v1/rpc/hj_courtside", {"action": action, "arg": arg or {}}, token=token)


results = []
def check(label, ok, detail=""):
    results.append(ok)
    print(("PASS  " if ok else "FAIL  ") + label + (("  -> " + str(detail)[:300]) if not ok else ""))

def refused(reply, message):
    return reply[0] >= 400 and message in json.dumps(reply[1])


coach_id, coach_email, coach = account("coach")
parent_id, parent_email, parent = account("parent")
other_id, other_email, other = account("other-parent")
fam_id, fam_email, fam = account("mygame-parent")

P = lambda i, n, num: {"id": i, "name": n, "num": num}
ava, bea, cy, dee = P("p-ava", "Ava Synthetic", "4"), P("p-bea", "Bea Synthetic", "9"), P("p-cy", "Cy Synthetic", "12"), P("q-dee", "Dee Synthetic", "7")
shot = lambda p, v, m=True: {"k": "shot", "p": p, "q": 1, "v": v, "m": m, "x": 50, "y": 20}
T1, T2 = "team-lions", "team-owls"
book = {
    "teams": [
        {"id": T1, "name": "Synthetic Lions", "season": "2026–27", "players": [ava, bea, cy], "photos": {"p-ava": "data:image/png;base64,AAAA"}, "notes": "PRIVATE-TEAM-NOTE"},
        {"id": T2, "name": "Synthetic Owls", "season": "2026–27", "players": [dee]},
    ],
    "games": [
        {"id": "g-final-1", "tid": T1, "date": "2026-11-01", "opp": "Rams", "op": 40, "done": True, "period": 4, "players": [ava, bea, cy], "note": "PRIVATE-GAME-NOTE",
         "visitors": [{"id": "v1", "name": "Opponent Synthetic", "num": "1"}],
         "events": [shot("p-ava", 2), shot("p-ava", 3), {"k": "AST", "p": "p-ava", "q": 2}, shot("p-bea", 3), shot("p-cy", 2), {"k": "opp", "p": None, "q": 1, "v": 2}]},
        {"id": "g-final-2", "tid": T1, "date": "2026-11-08", "opp": "Eagles", "op": 51, "done": True, "period": 4, "players": [bea, cy], "events": [shot("p-bea", 2), shot("p-cy", 3)]},
        {"id": "g-live", "tid": T1, "date": "2026-11-15", "opp": "Titans", "op": 12, "done": False, "period": 2, "players": [ava, bea, cy], "events": [shot("p-ava", 3), shot("p-bea", 2)]},
        {"id": "g-owls", "tid": T2, "date": "2026-11-02", "opp": "Hawks", "op": 30, "done": True, "period": 4, "players": [dee], "events": [shot("q-dee", 2)]},
    ],
}
_, state = rpc(coach, "read")
version = state["owner"]["version"] if state.get("owner") else 0
check("coach saves a made-up scorebook", rpc(coach, "save", {"version": version, "book": book})[0] == 200)
# Start clean: remove grants and open invitations left by an earlier run.
_, state = rpc(coach, "read")
for g in state["grants"]:
    rpc(coach, "revoke", {"id": g["id"]})
for i in state["invites"]:
    rpc(coach, "uninvite", {"id": i["id"]})

print("\n-- who may invite")
check("signed-out caller is refused", http("POST", "/rest/v1/rpc/hj_courtside", {"action": "read", "arg": {}})[0] in (401, 403, 404))
check("a parent (no team) cannot invite to the coach's team", refused(rpc(parent, "invite", {"team": T1, "email": other_email, "athlete": "p-ava"}), "Coach access required"))
rpc(other, "save", {"version": (rpc(other, "read")[1].get("owner") or {"version": 0})["version"], "book": {"teams": [{"id": "team-else", "name": "Elsewhere", "season": "2026–27", "players": []}], "games": []}})
check("another team's owner cannot invite to this team", refused(rpc(other, "invite", {"team": T1, "email": parent_email, "athlete": "p-ava"}), "Check team, athlete and email"))
check("coach cannot invite for a player who is not on that team", refused(rpc(coach, "invite", {"team": T1, "email": parent_email, "athlete": "q-dee"}), "Check team, athlete and email"))
check("coach cannot invite themselves", refused(rpc(coach, "invite", {"team": T1, "email": coach_email, "athlete": "p-ava"}), "Check team, athlete and email"))

print("\n-- invitation link")
status, made = rpc(coach, "invite", {"team": T1, "email": parent_email, "athlete": "p-ava"})
check("coach creates a one-player invitation", status == 200 and len(made["token"]) == 64, made)
token = made["token"]
check("signed-out caller cannot use the link", http("POST", "/rest/v1/rpc/hj_courtside", {"action": "accept", "arg": {"token": token}})[0] in (401, 403, 404))
check("a different parent cannot use the link", refused(rpc(other, "accept", {"token": token}), "Invitation unavailable"))
check("...and gained nothing by trying", rpc(other, "read")[1]["feeds"] == [])
status, opened = rpc(parent, "accept", {"token": token})
check("the invited parent accepts and is told which view opened", status == 200 and opened.get("feed") and opened.get("player") == "Ava Synthetic", opened)
check("the link cannot be used twice (same parent)", refused(rpc(parent, "accept", {"token": token}), "Invitation unavailable"))
check("the link cannot be used twice (someone else)", refused(rpc(other, "accept", {"token": token}), "Invitation unavailable"))
_, off = rpc(coach, "invite", {"team": T1, "email": other_email, "athlete": "p-bea"})
_, state = rpc(coach, "read")
rpc(coach, "uninvite", {"id": next(i["id"] for i in state["invites"] if i["email"] == other_email)})
check("a link the coach turned off cannot be used", refused(rpc(other, "accept", {"token": off["token"]}), "Invitation unavailable"))

print("\n-- what the parent receives")
_, mine = rpc(parent, "read")
raw = json.dumps(mine, ensure_ascii=False)
feeds = mine["feeds"]
check("exactly one view: this player", len(feeds) == 1 and feeds[0]["athlete"] == "p-ava" and feeds[0]["id"] == opened["feed"], feeds)
b = feeds[0]["book"]
check("roster holds only this player", [p["id"] for p in b["teams"][0]["players"]] == ["p-ava"])
check("only finished games this player was rostered in", [g["id"] for g in b["games"]] == ["g-final-1"], [g["id"] for g in b["games"]])
check("only this player's plays", all(e["p"] == "p-ava" for g in b["games"] for e in g["events"]) and len(b["games"][0]["events"]) == 3)
for word in ["Bea Synthetic", "Cy Synthetic", "p-bea", "p-cy", "Dee Synthetic", "Synthetic Owls", "g-live", "Titans", "g-final-2", "PRIVATE", "Opponent Synthetic", "data:image", coach_email, other_email]:
    check(f"response never contains {word!r}", word not in raw)
check("no owner tools in the parent's response", mine["owner"] is None and mine["grants"] == [] and mine["invites"] == [] and mine["codes"] == {} and mine["pending"] == [])
_, swapped = rpc(parent, "read", {"athlete": "p-bea", "team": T2, "id": "g-final-2"})
check("asking for another player or team changes nothing", swapped == mine)

print("\n-- whole-team access stays as it was")
_, t = rpc(coach, "invite", {"team": T1, "email": fam_email})
rpc(fam, "accept", {"token": t["token"]})
_, a = rpc(coach, "invite", {"team": T1, "email": fam_email, "athlete": "p-bea"})
_, got = rpc(fam, "accept", {"token": a["token"]})
_, theirs = rpc(fam, "read")
scopes = sorted(f["athlete"] or "team" for f in theirs["feeds"])
check("a one-player invitation does not replace whole-team access", scopes == ["p-bea", "team"], scopes)
whole = next(f for f in theirs["feeds"] if f["athlete"] is None)
check("the whole-team view is unchanged (all players, finished games only)", len(whole["book"]["teams"][0]["players"]) == 3 and [g["id"] for g in whole["book"]["games"]] == ["g-final-1", "g-final-2"])
check("the parent with one-player access still has only that", len(rpc(parent, "read")[1]["feeds"]) == 1)

print("\n-- showing the stats in My Game (opt-in link)")
def profile_of(uid, token, name):
    status, rows = http("GET", f"/rest/v1/player_settings?select=id&user_id=eq.{uid}", token=token)
    if rows:
        return rows[0]["id"]
    status, rows = http("POST", "/rest/v1/player_settings", {"user_id": uid, "name": name, "display_name": name, "username": "hjcheck" + secrets.token_hex(4)}, token=SERVICE, key=SERVICE, prefer="return=representation")
    assert status < 300, rows
    return rows[0]["id"]
fam_profile = profile_of(fam_id, fam, "Private Kid")
other_profile = profile_of(other_id, other, "Someone Else")
check("nothing is linked until the parent chooses", rpc(fam, "linked", {"profile": fam_profile})[1] == [])
check("cannot link to a profile on another account", rpc(fam, "link", {"id": got["feed"], "profile": other_profile})[0] >= 400)
check("cannot link someone else's access", rpc(parent, "link", {"id": got["feed"], "profile": fam_profile})[0] >= 400)
check("whole-team access cannot be linked to a profile", rpc(fam, "link", {"id": whole["id"], "profile": fam_profile})[0] >= 400)
check("the parent links their own profile", rpc(fam, "link", {"id": got["feed"], "profile": fam_profile})[0] == 200)
_, linked = rpc(fam, "linked", {"profile": fam_profile})
lraw = json.dumps(linked)
check("My Game then reads only that player's finished games", len(linked) == 1 and linked[0]["athlete"] == "p-bea" and "p-ava" not in lraw and "p-cy" not in lraw and "g-live" not in lraw)
check("another account cannot read it by naming the profile", rpc(other, "linked", {"profile": fam_profile})[1] == [])

print("\n-- plan does not change Courtside access")
before = rpc(parent, "read")[1]
status, _ = http("POST", "/rest/v1/plan_overrides", {"user_id": parent_id, "subscription_plan": "elite"}, token=SERVICE, key=SERVICE)
after = rpc(parent, "read")[1]
http("DELETE", f"/rest/v1/plan_overrides?user_id=eq.{parent_id}", token=SERVICE, key=SERVICE)
check("same one-player view on a free and on an upgraded account", status < 300 and before == after and len(after["feeds"]) == 1, status)

print("\n-- removing access")
_, state = rpc(coach, "read")
check("another team's owner cannot remove this team's viewers", rpc(other, "revoke", {"id": opened["feed"]})[0] == 200 and len(rpc(parent, "read")[1]["feeds"]) == 1)
rpc(coach, "revoke", {"id": opened["feed"]})
rpc(coach, "revoke", {"id": got["feed"]})
check("the parent's view is gone at once", rpc(parent, "read")[1]["feeds"] == [])
check("the used link does not bring it back", refused(rpc(parent, "accept", {"token": token}), "Invitation unavailable"))
check("My Game stops showing the linked stats", rpc(fam, "linked", {"profile": fam_profile})[1] == [])
check("the parent's own My Game profile is untouched", http("GET", f"/rest/v1/player_settings?select=id&id=eq.{fam_profile}", token=fam)[1] == [{"id": fam_profile}])
check("their separate whole-team access is untouched", [f["athlete"] for f in rpc(fam, "read")[1]["feeds"]] == [None])

print(f"\n{sum(results)} of {len(results)} checks passed")
sys.exit(0 if all(results) else 1)
