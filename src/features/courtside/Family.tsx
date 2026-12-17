import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useActiveProfile } from "@/hooks/useActiveProfile";
import { Frame } from "./Frame";
import { rpc, type Feed } from "./cloud";
import { button, field, heading, linkish, muted, wrap } from "./ui";

import { MY_GAME } from "./modePreference";

// "Explore My Game" goes to the same address as the My Game tab. An account
// that has not used My Game is asked there before anything is saved.
export { MY_GAME };

// A team or one player shared with this account, view only. What arrives here was
// already cut down on the server; this screen never widens it.
export function Family({ feed, changed }: { feed: Feed; changed: () => void }) {
  const { profiles } = useActiveProfile();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const player = feed.book.teams[0]?.players[0]?.name || "this player";
  const linked = profiles.find((p) => p.id === feed.profile);
  // Linking is opt-in and only ever sets which of the parent's own profiles shows
  // the verified summary. The server checks the profile belongs to this account.
  async function link(profile: string | null) {
    setBusy(true);
    setError("");
    try {
      await rpc("link", { id: feed.id, profile });
      setPick("");
      changed();
    } catch {
      setError("That didn’t save. Your access may have changed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {feed.athlete && open && (
        <section aria-labelledby="link-title" className={wrap + " max-h-[60dvh] overflow-auto border-y border-border py-4"}>
          <div className="flex items-start gap-3">
            <h2 id="link-title" className={heading + " mr-auto"}>
              Show {player}’s coach-verified stats in My Game
            </h2>
            <button type="button" className={linkish} onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <ul className={muted + " mt-2 list-disc space-y-1 pl-5"}>
            <li>Adds a “Coach verified” summary of this player’s finished games to the My Game dashboard of the profile you choose. It is read from Courtside each time, so it stays current.</li>
            <li>Nothing is copied into your own game log, nothing is made public, and nothing is sent to Coach AI. Coach AI doesn’t read coach-verified stats yet.</li>
            <li>It stops showing if the team removes your access. Games you logged yourself are never changed.</li>
          </ul>
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
          {linked && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 text-sm" role="status">
              <span>Showing on <b>{linked.name}</b>.</span>
              <button type="button" className={linkish} disabled={busy} onClick={() => void link(null)}>
                Stop showing
              </button>
            </p>
          )}
          {profiles.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select className={field} aria-label="My Game player profile" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose a profile</option>
                {profiles
                  .filter((p) => p.id !== feed.profile)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
              <button type="button" className={button} disabled={busy || !pick} onClick={() => void link(pick)}>
                Show on this profile
              </button>
            </div>
          ) : (
            <p className="mt-3 text-sm">
              You don’t have a My Game player profile yet, so there is nothing to link. Nothing is created for you:{" "}
              <Link className="underline underline-offset-4" to={MY_GAME}>
                explore My Game
              </Link>{" "}
              and add a player there first, then come back.
            </p>
          )}
        </section>
      )}
      <Frame
        mode="viewer"
        book={feed.book}
        athlete={feed.athlete}
        exploreMyGame={() => navigate(MY_GAME)}
        linkProfile={() => setOpen(true)}
      />
    </>
  );
}
