import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuthForm } from "@/components/AuthForm";
import { useAuth } from "@/hooks/useAuth";
import { useActiveProfile } from "@/hooks/useActiveProfile";
import { ModeSwitch } from "./Modes";
import { Frame } from "./Frame";
import {
  importTeams,
  read,
  rpc,
  scorebook,
  type Access,
  type Book,
  type Owner,
  type Feed,
} from "./cloud";

export default function Courtside({ sample = false }: { sample?: boolean }) {
  const { user, loading } = useAuth();
  useEffect(() => {
    if (user)
      try {
        sessionStorage.removeItem("hj:courtside:login");
      } catch {
        /* optional */
      }
  }, [user]);
  const [full, setFull] = useState(false);
  return (
    <div className="flex h-[100dvh] flex-col bg-black text-white pt-[env(safe-area-inset-top)]">
      {!full && <ModeSwitch court />}
      {sample ? (
        <>
          <div className="flex justify-between p-2 text-sm">
            <span>Fictional season · resets on exit</span>
            <Link to="/mode/courtside">Exit sample</Link>
          </div>
          <Frame mode="sample" immersive={setFull} />
        </>
      ) : loading ? (
        <p>Opening Hoop Journal…</p>
      ) : !user ? (
        <div
          className="overflow-auto"
          onClickCapture={(e) => {
            if ((e.target as Element).closest("button"))
              try {
                sessionStorage.setItem(
                  "hj:courtside:login",
                  String(Date.now() + 600000),
                );
              } catch {
                /* optional */
              }
          }}
        >
          <Link className="block text-center p-3" to="/mode/courtside/sample">
            Explore Courtside without signing in →
          </Link>
          <AuthForm courtside />
        </div>
      ) : (
        <Workspace key={user.id} uid={user.id} />
      )}
    </div>
  );
}
const btn =
  "border border-zinc-700 px-3 py-2 rounded-md text-sm bg-zinc-900 text-white hover:border-orange-300";
function Workspace({ uid }: { uid: string }) {
  const { signOut } = useAuth();
  const [params] = useSearchParams();
  const [feed, setFeed] = useState(params.get("feed") || "");
  const [state, setState] = useState<Access>();
  const [error, setError] = useState("");
  const [tick, refresh] = useState(0);
  const [full, setFull] = useState(false);
  const [view, setView] = useState<"coach" | "family" | undefined>(
    feed ? "family" : undefined,
  );
  useEffect(() => {
    let alive = true,
      busy = false;
    async function reload() {
      if (busy) return;
      busy = true;
      try {
        const x = await read();
        if (alive) {
          setState(x);
          setError("");
        }
      } catch (e) {
        if (alive) {
          setError(
            e instanceof Error && e.message.includes("Verified")
              ? "Verify your sign-in email to open Courtside."
              : "Cloud unavailable. Reconnect or check that Courtside is enabled.",
          );
          const denied =
            e instanceof Error &&
            /Account unavailable|Verified account/.test(e.message);
          setState((old) =>
            !denied && old?.owner ? { ...old, feeds: [] } : undefined,
          );
        }
      } finally {
        busy = false;
      }
    }
    void reload();
    const interval = setInterval(reload, 15000);
    window.addEventListener("focus", reload);
    return () => {
      alive = false;
      clearInterval(interval);
      window.removeEventListener("focus", reload);
    };
  }, [tick]);
  const coach = state?.owner && view !== "family";
  const selected =
    state?.feeds.find((f) => f.id === feed) ||
    (!feed ? state?.feeds[0] : undefined);
  const update = () => refresh((x) => x + 1);
  return (
    <>
      {!full && (
        <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap px-3 py-2 text-sm">
          {state?.owner && (
            <>
              <button className={btn} onClick={() => setView("coach")}>
                Coach
              </button>
              <button className={btn} onClick={() => setView("family")}>
                Family
              </button>
            </>
          )}
          <Link to="/mode/courtside/sample">Sample</Link>
          <Link to="/team-mode">Legacy scores</Link>
          <button className="ml-auto" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-orange-200 p-2">
          {error} <button onClick={update}>Retry</button>
        </p>
      )}
      {!state && !error && <p role="status">Loading teams…</p>}
      {coach ? (
        <Coach
          uid={uid}
          initial={state.owner}
          grants={state.grants}
          changed={update}
          full={full}
          immersive={setFull}
        />
      ) : (
        state && (
          <>
            <div className="flex gap-2 items-center flex-wrap px-3 text-sm">
              <span>Read only</span>
              {state.feeds.length > 0 && (
                <select
                  className={btn + " max-w-full"}
                  aria-label="Approved team"
                  value={selected?.id || ""}
                  onChange={(e) => setFeed(e.target.value)}
                >
                  <option disabled value="">
                    Choose a team
                  </option>
                  {state.feeds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.book.teams[0].name} · {f.book.teams[0].season} ·{" "}
                      {f.athlete ? f.book.teams[0].players[0]?.name : "Team"}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {selected ? (
              <Family key={selected.id} feed={selected} changed={update} />
            ) : (
              <div className="m-auto max-w-md px-6">
                <h1 className="text-3xl font-bold">Your teams</h1>
                <p className="py-4">
                  Ask your coach to approve your verified Hoop Journal email.
                  Coaches need an administrator to enable scoring.
                </p>
                <Link className={btn} to="/mode/courtside/sample">
                  Explore sample dashboard
                </Link>
              </div>
            )}
          </>
        )
      )}
    </>
  );
}
function Family({ feed, changed }: { feed: Feed; changed: () => void }) {
  const { profiles } = useActiveProfile();
  return (
    <>
      {feed.athlete && profiles.length > 0 && (
        <label className="p-2 text-sm">
          Show verified stats in Player
          <select
            value={feed.profile || ""}
            className={btn}
            onChange={async (e) => {
              try {
                await rpc("link", {
                  id: feed.id,
                  profile: e.target.value || null,
                });
                changed();
              } catch {
                alert("Could not link profile. Check access and retry.");
              }
            }}
          >
            <option value="">Unlinked</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Frame mode="viewer" book={feed.book} athlete={feed.athlete} />
    </>
  );
}

type CoachProps = {
  uid: string;
  initial: Owner;
  grants: Access["grants"];
  changed: () => void;
  full: boolean;
  immersive: (v: boolean) => void;
};
function Coach({ uid, initial, grants, changed, full, immersive }: CoachProps) {
  const cache = "hj:courtside:pending:" + uid;
  const [draft] = useState<Owner | undefined>(() => {
    try {
      const data = JSON.parse(localStorage.getItem(cache) || "null");
      if (data)
        return { version: data.version, book: scorebook.parse(data.book) };
    } catch {
      /* storage may be unavailable */
    }
  });
  const [book, setBook] = useState(draft?.book || initial.book);
  const [status, setStatus] = useState(draft ? "Pending sync" : "Synced");
  const [access, setAccess] = useState(false);
  const [reset, setReset] = useState(0);
  const [teamId, setTeamId] = useState("");
  const [working, setWorking] = useState(false);
  const team =
    book.teams.find((t) => t.id === teamId) ||
    book.teams.find((t) => t.id === book.active) ||
    book.teams[0];
  const pending = useRef<Book | undefined>(draft?.book);
  const revision = useRef(draft?.version ?? initial.version);
  const busy = useRef(false),
    conflict = useRef(false);
  const timer = useRef<number>();
  function cacheDraft(b: Book) {
    try {
      localStorage.setItem(
        cache,
        JSON.stringify({ version: revision.current, book: b }),
      );
      return true;
    } catch {
      return false;
    }
  }
  async function flush() {
    if (!pending.current || busy.current || conflict.current) return;
    busy.current = true;
    const copy = pending.current;
    try {
      const version = await rpc<number>("save", {
        version: revision.current,
        book: copy,
      });
      revision.current = version;
      if (pending.current === copy) {
        pending.current = undefined;
        setStatus("Synced");
        try {
          localStorage.removeItem(cache);
        } catch {
          /* no cached copy */
        }
      } else {
        cacheDraft(pending.current);
        timer.current = window.setTimeout(flush, 100);
      }
    } catch (e) {
      conflict.current =
        e instanceof Error && e.message.includes("Revision conflict");
      setStatus(
        conflict.current
          ? "Conflict · back up before reload"
          : cacheDraft(copy === pending.current ? copy : pending.current!)
            ? "Pending sync"
            : "Unsaved · keep open",
      );
    } finally {
      busy.current = false;
    }
  }
  function save(next: Book) {
    const parsed = scorebook.safeParse(next);
    if (!parsed.success) {
      setStatus("Invalid stats · back up now");
      return;
    }
    setBook(next);
    pending.current = next;
    const cached = cacheDraft(next);
    if (!conflict.current) setStatus(cached ? "Saving…" : "Saving · keep open");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 450);
  }
  const latestFlush = useRef(flush);
  latestFlush.current = flush;
  useEffect(() => {
    const retryNow = () => void latestFlush.current();
    const onExit = (e: BeforeUnloadEvent) => {
      if (pending.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const retry = window.setInterval(retryNow, 8000);
    window.addEventListener("online", retryNow);
    window.addEventListener("beforeunload", onExit);
    retryNow();
    return () => {
      window.clearTimeout(timer.current);
      clearInterval(retry);
      window.removeEventListener("online", retryNow);
      window.removeEventListener("beforeunload", onExit);
    };
  }, []);
  async function change(action: string, payload: object) {
    setWorking(true);
    try {
      await rpc(action, payload);
      changed();
    } catch {
      alert("Change failed. Verify the team, email and cloud connection.");
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <div
        className={
          "text-xs flex items-center justify-between px-3 gap-2 " +
          (full ? "" : "py-1")
        }
      >
        <span role="status">{status}</span>
        {conflict.current && (
          <button
            onClick={() => {
              if (
                confirm(
                  "Discard this device’s pending edits and load cloud data?",
                )
              ) {
                localStorage.removeItem(cache);
                window.location.reload();
              }
            }}
          >
            Discard local edits
          </button>
        )}
        {!full && (
          <button className={btn} onClick={() => setAccess(!access)}>
            {access ? "Close" : "Access & import"}
          </button>
        )}
      </div>
      {access && !full && (
        <div className="overflow-auto p-4 space-y-3 max-h-[50dvh] border-y border-white/20">
          {team && (
            <>
              <h2 className="font-bold">Manage read-only access</h2>
              <select
                aria-label="Team season"
                className={btn}
                value={team.id}
                onChange={(e) => setTeamId(e.target.value)}
              >
                {book.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.season}
                  </option>
                ))}
              </select>
              <form
                className="flex flex-wrap gap-2"
                key={team.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = new FormData(e.currentTarget);
                  void change("grant", {
                    team: team.id,
                    email: input.get("email"),
                    athlete:
                      input.get("player") === "team"
                        ? null
                        : input.get("player"),
                  });
                }}
              >
                <input
                  className={btn}
                  type="email"
                  name="email"
                  placeholder="Verified account email"
                  required
                  aria-label="Verified account email"
                />
                <select
                  className={btn}
                  required
                  defaultValue=""
                  name="player"
                  aria-label="Shared stats"
                >
                  <option disabled value="">
                    Choose access
                  </option>
                  {team.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      Only #{p.num} {p.name}
                    </option>
                  ))}
                  <option value="team">Whole team</option>
                </select>
                <button
                  className={btn}
                  disabled={working || status !== "Synced"}
                >
                  Grant or replace
                </button>
              </form>
              <p className="text-sm text-zinc-400">
                Only finalized games. One selection per email and team. No
                invitation email is sent.
              </p>
              {grants
                .filter((g) => g.team === team.id)
                .map((g) => (
                  <div key={g.id}>
                    {g.email} ·{" "}
                    {g.athlete
                      ? team.players.find((p) => p.id === g.athlete)?.name
                      : "Whole team"}{" "}
                    <button
                      className={btn}
                      disabled={working}
                      onClick={() => void change("revoke", { id: g.id })}
                    >
                      Revoke
                    </button>
                  </div>
                ))}
            </>
          )}
          <label className="block">
            Import original Courtside JSON backup · new teams only
            <input
              type="file"
              className="block max-w-full"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const next = importTeams(book, JSON.parse(await file.text()));
                  save(next);
                  setReset((n) => n + 1);
                  setAccess(false);
                } catch {
                  alert("No new teams found or invalid Courtside backup.");
                }
              }}
            />
          </label>
        </div>
      )}
      <Frame
        key={reset}
        mode="coach"
        book={book}
        save={save}
        immersive={immersive}
      />
    </>
  );
}
