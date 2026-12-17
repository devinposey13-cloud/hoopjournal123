import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { summarizeStats } from "@/features/game-capture/stats";
import { useTeamWorkspace } from "@/features/team-mode/storage";
import { playerLabel } from "@/features/team-mode/model";

export function SavedGamesLink({ scope }: { scope: string }) {
  const { workspace } = useTeamWorkspace(scope);
  if (!workspace || (!workspace.games.length && !workspace.teams.length)) return null;
  return <Link to="/mode/courtside/saved-games">Saved games on this device</Link>;
}

export default function SavedGames() {
  const { user, loading, isGuest } = useAuth();
  if (loading) return <p role="status">Opening saved games…</p>;
  const scope = user ? `account:${user.id}` : isGuest ? "guest" : null;
  if (!scope) return <Navigate replace to="/?signin=1" />;
  return <Archive key={scope} scope={scope} guest={!user} />;
}

function Archive({ scope, guest }: { scope: string; guest: boolean }) {
  const { workspace, loadError, refresh } = useTeamWorkspace(scope);
  const [params, setParams] = useSearchParams();
  const gameId = params.get("game");
  const selected = workspace?.games.find(item => item.id === gameId);
  const stats = selected ? summarizeStats(selected.roster.map(player => player.id), selected.plays) : null;
  return (
    <main className="mx-auto min-h-[100dvh] max-w-4xl space-y-5 px-4 py-7">
      <Link className="underline" to={guest ? "/mode/courtside/sample" : "/mode/courtside"}>Back to Courtside</Link>
      <div>
        <h1 className="text-3xl font-bold">Saved games on this device</h1>
        <p className="mt-2 text-sm text-muted-foreground">These older team scorebooks are read-only. Use Courtside to start a new game.</p>
      </div>
      {loadError && <div role="alert">{loadError} <button onClick={() => void refresh()} className="underline">Retry</button></div>}
      {!workspace && !loadError && <p role="status">Loading saved games…</p>}
      {workspace && !workspace.games.length && <p>No saved games found on this device.</p>}
      {workspace && workspace.games.length > 0 && (
        <div>
          <label className="mr-2" htmlFor="saved-courtside-game">Saved game</label>
          <select id="saved-courtside-game" className="max-w-full rounded-lg border bg-background p-2" value={selected?.id ?? ""} onChange={e => setParams(e.target.value ? { game: e.target.value } : {})}>
            <option value="">Choose a game</option>
            {[...workspace.games].sort((a,b) => b.createdAt-a.createdAt).map(game =>
              <option key={game.id} value={game.id}>{game.date} · {game.teamName} vs. {game.opponent}</option>)}
          </select>
        </div>
      )}
      {gameId && workspace && !selected && <p>This game isn’t saved under this account on this device.</p>}
      {selected && stats && (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold">{selected.teamName} {stats.total.points}–{stats.opponent} {selected.opponent}</h2>
          <p className="text-sm text-muted-foreground">{selected.final ? "Final" : "Score as last saved"}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead><tr>{["Player", "PTS", "REB", "AST", "STL", "BLK", "TO", "PF"].map(k => <th key={k} scope="col" className="p-2">{k}</th>)}</tr></thead>
              <tbody>{selected.roster.map(player => {
                const row = stats.rows[player.id];
                return <tr key={player.id} className="border-t"><th scope="row" className="p-2 font-medium">{playerLabel(player)}</th>{[row.points,row.oreb+row.dreb,row.assists,row.steals,row.blocks,row.turnovers,row.fouls].map((v,i) => <td className="p-2" key={i}>{v}</td>)}</tr>;
              })}</tbody>
            </table>
          </div>
        </section>
      )}
      {workspace && workspace.teams.length > 0 && <details>
        <summary className="cursor-pointer font-semibold">Saved rosters</summary>
        {workspace.teams.map(team => <section key={team.id} className="py-2"><h2 className="font-semibold">{team.name}</h2><ul className="list-disc pl-5">{team.players.map(player => <li key={player.id}>{playerLabel(player)}{player.position ? ` · ${player.position}` : ""}</li>)}</ul></section>)}
      </details>}
    </main>
  );
}
