import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useActiveProfile } from "@/hooks/useActiveProfile";
import { supabase } from "@/integrations/supabase/client";
import { ModeSwitch, TryMode } from "./Modes";
import { MODE_METADATA_KEY, readModePreference, startMode, type ModePreference } from "./modePreference";
import { SavedGamesLink } from "./SavedGames";
import { Frame } from "./Frame";
import { TeamAccess } from "./TeamAccess";
import { TeamStart } from "./TeamStart";
import { explain, forgetTeamLink, parseTeamLink, readTeamLink, rememberTeamLink, type TeamLink } from "./teamLinks";
import { linkish, muted, type, wrap } from "./ui";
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
  const [full, setFull] = useState(false);
  const location = useLocation();
  // An invitation or join link opened here is kept through sign-in.
  const [link] = useState<TeamLink | null>(() => {
    if (sample) return null;
    const opened = parseTeamLink(location.search);
    if (opened) rememberTeamLink(opened);
    return opened ?? readTeamLink();
  });
  const preference = readModePreference(user?.user_metadata);
  if (!sample && !loading && !user) return <Navigate replace to="/?signin=1" />;
  if (!sample && !loading && user && !preference && !link) return <Navigate replace to="/" />;
  return (
    <div className="flex h-[100dvh] flex-col bg-black text-white pt-[env(safe-area-inset-top)]">
      {!full && !sample && user && <ModeSwitch court />}
      {sample ? (
        <>
          <div className="flex justify-between p-2 text-sm">
            <span>Fictional season · resets on exit</span>
            <Link to={user ? "/mode/courtside" : "/"}>Exit sample</Link>
          </div>
          <Frame mode="sample" immersive={setFull} />
        </>
      ) : loading ? (
        <p>Opening Hoop Journal…</p>
      ) : user && (preference?.courtside || link) ? (
        <Workspace key={user.id} uid={user.id} email={user.email} link={link} preference={preference} />
      ) : user && preference ? (
        <TryMode mode="courtside" preference={preference} />
      ) : null}
    </div>
  );
}
const btn =
  "border border-zinc-700 px-3 py-2 rounded-md text-sm bg-zinc-900 text-white hover:border-orange-300";
const emptyOwner: Owner = { version: 0, book: { teams: [], games: [] } };
type WorkspaceProps = { uid: string; email?: string; link: TeamLink | null; preference: ModePreference | null };
type Notice = { ok: boolean; text: string };

function Workspace({ uid, email, link, preference }: WorkspaceProps) {
  const { signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  // "coach", "home" or the id of a team shared with this account.
  const [view, setView] = useState<string | undefined>(params.get("feed") || undefined);
  const [state, setState] = useState<Access>();
  const [error, setError] = useState("");
  const [tick, refresh] = useState(0);
  const [full, setFull] = useState(false);
  const [access, setAccess] = useState(false);
  const [start, setStart] = useState<"Teams">();
  const [notice, setNotice] = useState<Notice>();
  const [wanted, setWanted] = useState<{ name: string; season: string }>();
  const [hasDraft] = useState(() => {
    try {
      return !!localStorage.getItem("hj:courtside:pending:" + uid);
    } catch {
      return false;
    }
  });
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
  const update = () => refresh((x) => x + 1);

  // Use the invitation or join link once, then drop it from the address and this device.
  const handled = useRef(false);
  useEffect(() => {
    if (!link || handled.current) return;
    handled.current = true;
    forgetTeamLink();
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        next.delete("invite");
        next.delete("join");
        return next;
      },
      { replace: true },
    );
    void (async () => {
      try {
        if (link.kind === "invite") {
          const team = await rpc<{ name: string; season: string }>("accept", { token: link.value });
          setWanted(team);
          setNotice({ ok: true, text: `You can now view ${team.name} · ${team.season}. Your access is view only.` });
        } else {
          const team = await rpc<{ name: string; season: string; status: string }>("join", { code: link.value });
          setView("home");
          setNotice(
            team.status === "pending"
              ? { ok: true, text: `Request sent to ${team.name} · ${team.season}. The team will show here once they approve it.` }
              : { ok: false, text: `${team.name} declined your earlier request. Ask the team for an invitation link instead.` },
          );
        }
        if (!preference?.courtside) {
          try {
            await supabase.auth.updateUser({ data: { [MODE_METADATA_KEY]: startMode(preference, "courtside") } });
          } catch {
            /* Courtside stays reachable from the link; the mode can be chosen later */
          }
        }
        update();
      } catch (e) {
        setNotice({ ok: false, text: explain(e) });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!wanted || !state) return;
    const match = state.feeds.find(
      (f) => f.book.teams[0]?.name === wanted.name && f.book.teams[0]?.season === wanted.season,
    );
    if (match) {
      setView(match.id);
      setWanted(undefined);
    }
  }, [wanted, state]);

  const hasTeams = !!state?.owner?.book.teams.length;
  const fallback = hasTeams || hasDraft ? "coach" : state?.feeds[0]?.id ?? "home";
  const choice =
    view === "coach" || view === "home" || state?.feeds.some((f) => f.id === view) ? view! : fallback;
  const selected = state?.feeds.find((f) => f.id === choice);
  const feedLabel = (f: Feed) =>
    [f.book.teams[0].name, f.book.teams[0].season, f.athlete ? f.book.teams[0].players[0]?.name : null, "View only"]
      .filter(Boolean)
      .join(" · ");
  const options = state
    ? [
        ...(hasTeams || choice === "coach" ? [{ value: "coach", label: hasTeams ? "My teams · Scorekeeper" : "New team" }] : []),
        ...state.feeds.map((f) => ({ value: f.id, label: feedLabel(f) })),
      ]
    : [];
  const show = (next: string) => {
    setAccess(false);
    setStart(undefined);
    setView(next);
  };
  return (
    <div className={type + " flex min-h-0 flex-1 flex-col"}>
      {!full && (
        <div className={wrap + " flex flex-wrap items-center gap-x-4 text-sm text-[#aaa]"}>
          {options.length > 1 || (options.length === 1 && choice === "home") ? (
            <select
              aria-label="Team view"
              className="min-h-11 max-w-full bg-transparent py-2 font-medium text-[#ddd]"
              value={choice}
              onChange={(e) => show(e.target.value)}
            >
              {choice === "home" && <option value="home">Add or join a team</option>}
              {options.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#151515] text-white">
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            options[0] && <span className="py-2">{options[0].label}</span>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-x-4">
            {choice === "coach" && hasTeams && (
              <button type="button" className={linkish} aria-expanded={access} onClick={() => setAccess(!access)}>
                {access ? "Close team access" : "Team access" + (state?.pending.length ? ` · ${state.pending.length} waiting` : "")}
              </button>
            )}
            {state && choice !== "home" && (
              <button type="button" className={linkish} onClick={() => show("home")}>
                Add or join a team
              </button>
            )}
            <SavedGamesLink scope={`account:${uid}`} />
            <button type="button" className={linkish} onClick={() => void signOut()}>
              Sign out
            </button>
          </span>
        </div>
      )}
      {notice && !full && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={wrap + " flex items-start gap-3 py-2 text-sm " + (notice.ok ? "text-[#60dfa7]" : "text-[#ff9393]")}
        >
          <span className="mr-auto">{notice.text}</span>
          <button type="button" className="underline underline-offset-4" onClick={() => setNotice(undefined)}>
            Dismiss
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className={wrap + " py-2 text-orange-200"}>
          {error}{" "}
          <button type="button" className="underline underline-offset-4" onClick={update}>
            Retry
          </button>
        </p>
      )}
      {!state && !error && (
        <p role="status" className={wrap + " py-4 " + muted}>
          Loading teams…
        </p>
      )}
      {state &&
        (choice === "coach" ? (
          <Coach
            uid={uid}
            initial={state.owner || emptyOwner}
            fresh={!state.owner}
            data={state}
            changed={update}
            full={full}
            immersive={setFull}
            access={access}
            closeAccess={() => setAccess(false)}
            start={start}
          />
        ) : selected ? (
          <Family key={selected.id} feed={selected} changed={update} />
        ) : (
          <TeamStart
            email={email}
            requests={state.requests}
            hasTeams={hasTeams || state.feeds.length > 0}
            changed={update}
            onCreate={() => {
              setStart(hasTeams ? "Teams" : undefined);
              setAccess(false);
              setView("coach");
            }}
          />
        ))}
    </div>
  );
}
function Family({ feed, changed }: { feed: Feed; changed: () => void }) {
  const { profiles } = useActiveProfile();
  return (
    <>
      {feed.athlete && profiles.length > 0 && (
        <label className={wrap + " py-1 text-sm text-[#aaa]"}>
          Show verified stats in My Game{" "}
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
  fresh: boolean;
  data: Pick<Access, "grants" | "codes" | "pending" | "invites">;
  changed: () => void;
  full: boolean;
  immersive: (v: boolean) => void;
  access: boolean;
  closeAccess: () => void;
  start?: "Teams";
};
function Coach({ uid, initial, fresh, data, changed, full, immersive, access, closeAccess, start }: CoachProps) {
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
  const [reset, setReset] = useState(0);
  const [working, setWorking] = useState(false);
  const pending = useRef<Book | undefined>(draft?.book);
  const revision = useRef(draft?.version ?? initial.version);
  const busy = useRef(false),
    conflict = useRef(false);
  const timer = useRef<number>();
  const unowned = useRef(fresh);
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
      // The first save makes this account the owner of its new team.
      if (unowned.current) {
        unowned.current = false;
        changed();
      }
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
  async function run<T>(action: string, payload: object) {
    setWorking(true);
    try {
      const result = await rpc<T>(action, payload);
      changed();
      return result;
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <div className={wrap + " flex items-center justify-between gap-2 text-xs text-[#aaa] " + (full ? "" : "pb-1")}>
        <span role="status">{status}</span>
        {conflict.current && (
          <button
            type="button"
            className="underline underline-offset-4"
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
      </div>
      {access && !full && (
        <div className="max-h-[62dvh] overflow-auto border-y border-[#303030]">
          <TeamAccess teams={book.teams} data={data} synced={status === "Synced" && !working} run={run}>
            <label className="mt-2 block border-t border-[#303030] py-5 text-sm text-[#aaa]">
              Import original Courtside JSON backup · new teams only
              <input
                type="file"
                className="mt-2 block max-w-full"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const next = importTeams(book, JSON.parse(await file.text()));
                    save(next);
                    setReset((n) => n + 1);
                    closeAccess();
                  } catch {
                    alert("No new teams found or invalid Courtside backup.");
                  }
                }}
              />
            </label>
          </TeamAccess>
        </div>
      )}
      <Frame
        key={reset}
        mode="coach"
        book={book}
        save={save}
        immersive={immersive}
        start={start}
      />
    </>
  );
}
