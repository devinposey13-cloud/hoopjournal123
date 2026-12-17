import { useState } from "react";
import { rpc, type JoinRequest } from "./cloud";
import { explain, formatCode, normalizeCode } from "./teamLinks";
import { bad, button, field, good, heading, linkish, muted, primary, section, wrap } from "./ui";

type Props = {
  email?: string;
  requests: JoinRequest[];
  hasTeams: boolean;
  onCreate: () => void;
  changed: () => void;
};

// Courtside Home when there is no team to show, and the place to add another:
// create a team, ask to join one with its code, or use an invitation link.
export function TeamStart({ email, requests, hasTeams, onCreate, changed }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(undefined);
    try {
      const team = await rpc<{ name: string; season: string; status: string }>("join", { code: normalizeCode(code) });
      setResult(
        team.status === "pending"
          ? { ok: true, text: `Request sent to ${team.name} · ${team.season}. The team will show here once they approve it.` }
          : { ok: false, text: `${team.name} declined your earlier request. Ask the team for an invitation link instead.` },
      );
      if (team.status === "pending") setCode("");
      changed();
    } catch (error) {
      setResult({ ok: false, text: explain(error) });
    } finally {
      setBusy(false);
    }
  }
  async function withdraw(id: string) {
    setBusy(true);
    try {
      await rpc("withdraw", { id });
      changed();
    } catch (error) {
      setResult({ ok: false, text: explain(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className={wrap + " pb-10"}>
        <header className="pb-6 pt-8 sm:pt-14">
          <p className={muted}>Courtside</p>
          <h1 className="mt-1 text-[clamp(34px,6vw,60px)] font-extrabold leading-[1.1] tracking-[-0.055em]">
            {hasTeams ? "Add a team." : "Your team scorebook."}
          </h1>
          <p className="mt-4 max-w-xl text-muted-foreground">
            {hasTeams
              ? "Start another team, or join one you follow."
              : "You’re not on a team yet. Start your own, or join one you’ve been given a code or link for."}
          </p>
        </header>
        <div className="grid gap-x-[7%] md:grid-cols-2">
          <section className={section} aria-labelledby="start-create">
            <h2 id="start-create" className={heading}>Create a team</h2>
            <p className={muted + " mt-2"}>Name your team, add a roster now or later, and keep score. You’ll be its scorekeeper.</p>
            <button type="button" className={primary + " mt-4"} onClick={onCreate}>
              Create a team →
            </button>
          </section>
          <section className={section} aria-labelledby="start-join">
            <h2 id="start-join" className={heading}>Request to join a team</h2>
            <p className={muted + " mt-2"}>Enter the code the team gave you. You’ll see its finished games once the team approves you.</p>
            <form className="mt-4 flex flex-wrap gap-2" onSubmit={join}>
              <input
                className={field + " w-64 uppercase tracking-wider"}
                aria-label="Team code"
                placeholder="XXXX-XXXX-XXXX-XXXX"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                value={code}
                onChange={(e) => setCode(formatCode(normalizeCode(e.target.value).slice(0, 16)))}
              />
              <button className={button} disabled={busy || normalizeCode(code).length !== 16}>
                Request to join
              </button>
            </form>
            {result && (
              <p role={result.ok ? "status" : "alert"} className={"mt-3 text-sm " + (result.ok ? good : bad)}>
                {result.text}
              </p>
            )}
          </section>
          <section className={section} aria-labelledby="start-invite">
            <h2 id="start-invite" className={heading}>Have an invitation link?</h2>
            <p className={muted + " mt-2"}>
              Open the link the team sent you while signed in{email ? <> as <b className="text-foreground">{email}</b></> : null}. Each
              link works once, for the email it was made for.
            </p>
          </section>
          <section className={section} aria-labelledby="start-requests">
            <h2 id="start-requests" className={heading}>Your requests</h2>
            {requests.length === 0 && <p className={muted + " mt-2"}>No requests waiting.</p>}
            <ul className="mt-2">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 border-t border-border py-2 first:border-t-0">
                  <span className="mr-auto min-w-0 break-words">
                    <b>{r.name}</b> <span className="text-muted-foreground">· {r.season}</span>
                  </span>
                  {r.status === "pending" ? (
                    <>
                      <span className={muted}>Waiting for approval</span>
                      <button type="button" className={linkish} disabled={busy} onClick={() => void withdraw(r.id)}>
                        Cancel request
                      </button>
                    </>
                  ) : (
                    <span className={muted}>Declined · ask the team for an invitation link</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
