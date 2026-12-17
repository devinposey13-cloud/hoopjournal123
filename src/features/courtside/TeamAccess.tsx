import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Access, Book } from "./cloud";
import { explain, formatCode, inviteUrl, joinUrl } from "./teamLinks";
import { button, field, heading, linkish, muted, section, wrap } from "./ui";

type Props = {
  teams: Book["teams"];
  data: Pick<Access, "grants" | "codes" | "pending" | "invites">;
  synced: boolean;
  run: <T>(action: string, payload: object) => Promise<T>;
  // Set by the roster's "Invite parent" button: opens the invitation for one player.
  preset?: { team: string; athlete: string; n: number };
  children?: ReactNode;
};
type Link = { url: string; email: string; expires: string };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

// Team owners manage who can follow one of their own teams. Everything here is
// checked again on the server; hiding a control is never the only protection.
export function TeamAccess({ teams, data, synced, run, preset, children }: Props) {
  const [teamId, setTeamId] = useState(preset?.team || teams[0]?.id || "");
  const inviteSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!preset) return;
    setTeamId(preset.team);
    setLink(undefined);
    setError("");
    inviteSection.current?.scrollIntoView?.({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [link, setLink] = useState<Link>();
  const team = teams.find((t) => t.id === teamId) || teams[0];
  if (!team) return <div className={wrap + " py-4"}>{children}</div>;
  const off = busy || !synced;
  const code = data.codes[team.id];
  const who = (athlete: string | null) =>
    athlete ? "Only " + (team.players.find((p) => p.id === athlete)?.name || "one player") : "Whole team";
  async function act<T>(action: string, payload: object) {
    setBusy(true);
    setError("");
    try {
      return await run<T>(action, payload);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      setCopied("");
      setError("Copying isn’t available here. Select the text and copy it yourself.");
    }
  }
  const focus = preset && preset.team === team.id ? team.players.find((p) => p.id === preset.athlete) : undefined;
  const access = (start = "team") => (
    <select className={field} required defaultValue={start} name="player" aria-label="What they can see">
      <option value="team">Whole team</option>
      {team.players.map((p) => (
        <option key={p.id} value={p.id}>
          Only #{p.num} {p.name}
        </option>
      ))}
    </select>
  );
  const picked = (form: HTMLFormElement) => {
    const input = new FormData(form);
    return { team: team.id, email: input.get("email"), athlete: input.get("player") === "team" ? null : input.get("player") };
  };
  const pending = data.pending.filter((r) => r.team === team.id);
  const invites = data.invites.filter((i) => i.team === team.id);
  const grants = data.grants.filter((g) => g.team === team.id);
  return (
    <div className={wrap + " py-4"}>
      <div className="flex flex-wrap items-center gap-3 pb-4">
        <h2 className="mr-auto text-2xl font-extrabold tracking-[-0.045em]">Team access</h2>
        {teams.length > 1 && (
          <select aria-label="Team season" className={field} value={team.id} onChange={(e) => { setTeamId(e.target.value); setLink(undefined); setError(""); }}>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.season}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className={muted}>
        People you approve or invite can view this team’s finished games. They can’t score, edit or see private notes.
        {!synced && " Wait for “Synced” before changing access."}
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-4 grid gap-x-[7%] md:grid-cols-2">
        <section className={section} aria-labelledby="access-requests">
          <h3 id="access-requests" className={heading}>Requests to join{pending.length ? ` · ${pending.length}` : ""}</h3>
          {pending.length === 0 && <p className={muted + " mt-2"}>No requests waiting.</p>}
          <ul className="mt-2">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 border-t border-border py-2 first:border-t-0">
                <span className="mr-auto min-w-0 break-all">{r.email}</span>
                <button type="button" className={button} disabled={off} aria-label={`Approve ${r.email}`} onClick={() => void act("decide", { id: r.id, approve: true })}>
                  Approve
                </button>
                <button type="button" className={button} disabled={off} aria-label={`Decline ${r.email}`} onClick={() => void act("decide", { id: r.id, approve: false })}>
                  Decline
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={section} aria-labelledby="access-code">
          <h3 id="access-code" className={heading}>Team code</h3>
          {code ? (
            <>
              <p className="mt-2 break-all font-mono text-2xl tracking-wider" data-testid="team-code">{formatCode(code)}</p>
              <p className={muted + " mt-1"}>Anyone with this code can ask to join. Nobody gets in until you approve them.</p>
              <div className="mt-2 flex flex-wrap gap-x-4">
                <button type="button" className={linkish} onClick={() => void copy(formatCode(code), "code")}>
                  {copied === "code" ? "Code copied" : "Copy code"}
                </button>
                <button type="button" className={linkish} onClick={() => void copy(joinUrl(window.location.origin, code), "join")}>
                  {copied === "join" ? "Link copied" : "Copy join link"}
                </button>
                <button type="button" className={linkish} disabled={off} onClick={() => void act("code", { team: team.id })}>
                  Replace code
                </button>
                <button type="button" className={linkish} disabled={off} onClick={() => void act("code", { team: team.id, mode: "off" })}>
                  Turn off
                </button>
              </div>
            </>
          ) : (
            <>
              <p className={muted + " mt-2"}>Off. Turn it on to let people ask to join this team. You approve each request.</p>
              <button type="button" className={button + " mt-3"} disabled={off} onClick={() => void act("code", { team: team.id })}>
                Turn on team code
              </button>
            </>
          )}
        </section>
        <section ref={inviteSection} className={section} aria-labelledby="access-invite">
          <h3 id="access-invite" className={heading}>Invite by email</h3>
          <p className={muted + " mt-2"}>
            Makes a private link for one person. It works once, only for the account with that email, for 7 days. No email is sent: share the link yourself.
          </p>
          {focus && (
            <p className="mt-2 text-sm" data-testid="invite-focus">
              Inviting a parent to view only <b>#{focus.num} {focus.name}</b>. They’ll see this player’s finished games and averages, and no teammates, team totals or live games.
            </p>
          )}
          <form
            key={team.id + ":" + (focus ? preset!.n : "")}
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const input = picked(form);
              setLink(undefined);
              setCopied("");
              const made = await act<{ token: string; expires: string }>("invite", input);
              if (!made) return;
              setLink({ url: inviteUrl(window.location.origin, made.token), email: String(input.email).trim().toLowerCase(), expires: made.expires });
              form.reset();
            }}
          >
            <input className={field + " w-full"} type="email" name="email" required maxLength={254} placeholder="Their sign-in email" aria-label="Email to invite" autoFocus={!!focus} />
            {access(focus?.id)}
            <button className={button} disabled={off}>Create invitation link</button>
          </form>
          {link && (
            <div className="mt-3 border-l-4 border-primary bg-card p-3" role="status">
              <p className="text-sm">
                Invitation for <b>{link.email}</b>, valid until {day(link.expires)}. Copy it now: it won’t be shown again.
              </p>
              <input className={field + " mt-2 w-full font-mono text-sm"} readOnly aria-label="Invitation link" value={link.url} onFocus={(e) => e.currentTarget.select()} />
              <div className="flex flex-wrap gap-x-4">
                <button type="button" className={linkish} onClick={() => void copy(link.url, "invite")}>
                  {copied === "invite" ? "Link copied" : "Copy link"}
                </button>
                {typeof navigator.share === "function" && (
                  <button type="button" className={linkish} onClick={() => void navigator.share({ title: `Follow ${team.name} on Hoop Journal`, url: link.url }).catch(() => undefined)}>
                    Share…
                  </button>
                )}
              </div>
            </div>
          )}
          <ul className="mt-3" aria-label="Open invitations">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 border-t border-border py-2">
                <span className="mr-auto min-w-0 break-all">{i.email}</span>
                <span className={muted}>{who(i.athlete)} · until {day(i.expires)}</span>
                <button type="button" className={linkish} disabled={off} aria-label={`Turn off invitation for ${i.email}`} onClick={() => { if (link?.email === i.email) setLink(undefined); void act("uninvite", { id: i.id }); }}>
                  Turn off
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={section} aria-labelledby="access-people">
          <h3 id="access-people" className={heading}>People with access{grants.length ? ` · ${grants.length}` : ""}</h3>
          {grants.length === 0 && <p className={muted + " mt-2"}>Nobody yet.</p>}
          <ul className="mt-2">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-x-3 border-t border-border py-2 first:border-t-0">
                <span className="mr-auto min-w-0 break-all">{g.email}</span>
                <span className={muted}>{who(g.athlete)} · View only</span>
                <button type="button" className={linkish} disabled={off} aria-label={`Remove ${g.email}`} onClick={() => void act("revoke", { id: g.id })}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <details className="mt-3">
            <summary className={muted + " cursor-pointer py-2"}>Add access without a link</summary>
            <form
              key={team.id}
              className="mt-2 flex flex-wrap gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                if ((await act("grant", picked(form))) !== undefined) form.reset();
              }}
            >
              <input className={field + " w-full"} type="email" name="email" required placeholder="Verified account email" aria-label="Verified account email" />
              {access()}
              <button className={button} disabled={off}>Grant or replace</button>
            </form>
            <p className={muted + " mt-2"}>Gives access straight away to the account with that email. One choice per email and team.</p>
          </details>
        </section>
      </div>
      {children}
    </div>
  );
}
