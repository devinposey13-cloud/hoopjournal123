import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useActiveProfile } from "@/hooks/useActiveProfile";
import { useAuth } from "@/hooks/useAuth";
import { rpc, type Feed } from "./cloud";

// Keep verified games separate from editable personal games and their XP.
export function VerifiedStats() {
  const { activeProfileId } = useActiveProfile();
  const { user } = useAuth();
  const [rows, setRows] = useState<Feed[]>([]);
  useEffect(() => {
    setRows([]);
    if (!activeProfileId || !user) return;
    let alive = true,
      busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      try {
        const result = await rpc<Feed[]>("linked", {
          profile: activeProfileId,
        });
        if (alive) setRows(result.filter((f) => f.book));
      } catch {
        if (alive) setRows([]);
      } finally {
        busy = false;
      }
    }
    void load();
    const interval = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [user, activeProfileId]);
  return (
    <>
      {rows
        .filter((f) => f.profile === activeProfileId)
        .map((f) => {
          const games = f.book.games.filter((g) =>
            g.players.some((p) => p.id === f.athlete),
          );
          const points = games
            .flatMap((g) => g.events)
            .reduce(
              (sum, e) =>
                sum + (e.k === "shot" && e.m ? e.v : e.k === "FT+" ? 1 : 0),
              0,
            );
          return (
            <Link
              className="block border-b border-border py-3 mb-4"
              key={f.id}
              to={"/mode/courtside?feed=" + f.id}
            >
              <strong>Coach verified · {f.book.teams[0].name}</strong> ·{" "}
              {games.length} games ·{" "}
              {games.length ? (points / games.length).toFixed(1) : "—"} PPG ·
              View trends →
            </Link>
          );
        })}
    </>
  );
}
