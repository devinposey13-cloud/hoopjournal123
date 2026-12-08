import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { HoopJournalBrand } from '@/components/HoopJournalBrand';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { summarizeStats } from '@/features/game-capture/stats';
import { GameCapture } from './GameCapture';
import { RosterEditor, showSaveError, type SaveTeamWorkspace } from './RosterEditor';
import { saveTeamName, startTeamGame, type Team, type TeamGame } from './model';
import { useTeamWorkspace } from './storage';

const selectClass = 'min-h-11 w-full rounded-md border border-input bg-secondary px-2 py-1 text-sm text-foreground';

function TeamHeader() {
  return (
    <header className="courtside-nav border-b border-border">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-6">
        <HoopJournalBrand />
        <Button asChild variant="outline" className="min-h-11 px-2.5">
          <Link to="/"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Player Journal</Link>
        </Button>
      </div>
    </header>
  );
}

export default function TeamMode() {
  const { user, loading, isGuest, enterGuestMode } = useAuth();
  const scope = user ? `account:${user.id}` : isGuest ? 'guest' : null;
  return (
    <div className="min-h-screen bg-background">
      <TeamHeader />
      {loading ? (
        <p className="mx-auto max-w-6xl px-4 py-6 text-muted-foreground" role="status">Loading Team Mode…</p>
      ) : scope ? (
        <TeamWorkspace key={scope} scope={scope} />
      ) : (
        <main className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
          <section className="courtside-hero space-y-3 px-4 py-7 sm:px-7">
            <h1 className="text-3xl font-black sm:text-5xl">Team Mode</h1>
            <p className="courtside-description max-w-md text-sm">Build a roster and track your team’s games. Guest games are saved separately on this device.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={enterGuestMode} className="min-h-11">Continue as Guest</Button>
              <Button variant="outline" asChild className="min-h-11"><Link to="/">Sign in</Link></Button>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}

function TeamWorkspace({ scope }: { scope: string }) {
  const { workspace, loadError, refresh, pending, save } = useTeamWorkspace(scope);
  const [params, setParams] = useSearchParams();
  const gameId = params.get('game');
  const game = workspace?.games.find(item => item.id === gameId);
  const editingRoster = params.get('view') === 'roster';
  const [selected, setSelected] = useState<string>();
  const team = workspace?.teams.find(item => item.id === (game?.teamId ?? selected)) ?? workspace?.teams[0];
  const [teamEditor, setTeamEditor] = useState<{ id: string; name: string; creating: boolean }>();
  const [newGame, setNewGame] = useState(false);

  const games = useMemo(() => workspace?.games.filter(game => game.teamId === team?.id)
    .sort((first, second) => second.createdAt - first.createdAt) ?? [], [workspace, team?.id]);

  function nav(next: Record<string, string>) {
    setParams(next);
    window.scrollTo(0, 0);
  }

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-3 py-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {(game || gameId) ? <Button variant="ghost" className="min-h-11 px-2" onClick={() => {
          if (game) setSelected(game.teamId);
          nav({});
        }}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Teams &amp; games</Button> : <p className="text-sm font-semibold text-muted-foreground">Team workspace</p>}
        <p className="text-sm text-muted-foreground" role="status">
          {pending > 0 ? 'Saving…' : workspace ? 'Saved on this device' : ''}
        </p>
      </div>
      {loadError ? (
        <div className="rounded-lg border border-destructive/40 bg-card p-4" role="alert">
          <p className="text-destructive">{loadError}</p>
          <Button variant="outline" className="mt-3" onClick={() => void refresh()}>Try again</Button>
        </div>
      ) : !workspace ? <p role="status">Loading team data…</p> : game && !editingRoster ? (
        <GameCapture key={game.id} game={game} save={save} onRoster={() => nav({ game: game.id, view: 'roster' })} />
      ) : game && team && editingRoster ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="break-words text-2xl font-black">{team.name}</h1>
              <p className="text-sm text-muted-foreground">Roster changes apply to this game. Archived players keep their recorded stats.</p>
            </div>
            <Button variant="outline" className="min-h-11" onClick={() => nav({ game: game.id })}>Back to game</Button>
          </div>
          <RosterEditor key={team.id} team={team} save={save} />
        </section>
      ) : (
        <>
          <section className="courtside-hero flex flex-wrap items-end justify-between gap-3 px-4 py-5 sm:px-7 sm:py-7">
            <div>
              <p className="courtside-highlight text-xs font-extrabold uppercase tracking-[0.14em]">Hoop Journal</p>
              <h1 className="mt-1 text-3xl font-black sm:text-5xl">Team Mode</h1>
              <p className="courtside-description mt-2 text-sm">Build a roster, capture a full game, and review every player’s line.</p>
            </div>
            <Button className="min-h-11" onClick={() => setTeamEditor({ id: crypto.randomUUID(), name: '', creating: true })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Create team
            </Button>
          </section>
          {gameId && <p role="alert" className="rounded-lg border bg-card p-3 text-sm">This game isn’t in this device’s team workspace.</p>}
          {team ? (
            <>
              <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
                <div className="min-w-48 flex-1">
                  <Label htmlFor="team-mode-select">Team</Label>
                  <select id="team-mode-select" value={team.id} className={`${selectClass} mt-1`} onChange={event => setSelected(event.target.value)}>
                    {workspace.teams.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </div>
                <Button variant="outline" className="min-h-11" onClick={() => setTeamEditor({ id: team.id, name: team.name, creating: false })}>Rename team</Button>
                <Button className="min-h-11" disabled={!team.players.some(player => player.active)} onClick={() => setNewGame(true)}>Start game</Button>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <RosterEditor key={team.id} team={team} save={save} />
                <Card>
                  <CardHeader className="px-4 pt-4 sm:px-6"><CardTitle className="text-xl font-bold">Games</CardTitle></CardHeader>
                  <CardContent className="px-4 pb-4 sm:px-6">
                    {games.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {team.players.some(player => player.active) ? 'Start a game to begin tracking.' : 'Add an active player to start a game.'}
                      </p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {games.map(game => <GameRow game={game} key={game.id} onOpen={() => nav({ game: game.id })} />)}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          ) : (
            <Card className="p-4 text-sm text-muted-foreground">Create your first team to start building its roster.</Card>
          )}
          <p className="text-sm text-muted-foreground">Rosters and games are saved in this browser or app on this device.</p>
        </>
      )}
      {teamEditor && <TeamNameDialog key={teamEditor.id} draft={teamEditor} save={save} onClose={() => setTeamEditor(undefined)}
        onSave={() => { setSelected(teamEditor.id); setTeamEditor(undefined); }} />}
      {newGame && team && <StartGameDialog key={team.id} team={team} save={save} onClose={() => setNewGame(false)}
        onStart={id => { setNewGame(false); nav({ game: id }); }} />}
    </main>
  );
}

function GameRow({ game, onOpen }: { game: TeamGame; onOpen: () => void }) {
  const summary = summarizeStats(game.roster.map(player => player.id), game.plays);
  return (
    <li className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="break-words font-bold">vs {game.opponent}</p>
        <p className="text-sm text-muted-foreground">{game.date} · {game.final ? 'Final' : 'In progress'} · {summary.total.points}–{summary.opponent}</p>
      </div>
      <Button variant="outline" className="min-h-11" onClick={onOpen} aria-label={`${game.final ? 'Review' : 'Resume'} game against ${game.opponent}`}>
        {game.final ? 'View box score' : 'Resume game'}
      </Button>
    </li>
  );
}

function TeamNameDialog({ draft, save, onClose, onSave }: {
  draft: { id: string; name: string; creating: boolean };
  save: SaveTeamWorkspace;
  onClose: () => void;
  onSave: () => void;
}) {
  const [name, setName] = useState(draft.name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!name.trim()) { setError('Enter a team name.'); return; }
    setPending(true);
    setError(undefined);
    try {
      await save(current => saveTeamName(current, draft.id, name));
      onSave();
    } catch (error) {
      setError(showSaveError(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
        <DialogHeader>
          <DialogTitle>{draft.creating ? 'Create team' : 'Rename team'}</DialogTitle>
          <DialogDescription>This is the name you’ll see on new games and box scores.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={submit}>
          <Label htmlFor="team-mode-name">Team name</Label>
          <Input id="team-mode-name" autoComplete="off" className="min-h-11" required maxLength={60}
            value={name} onChange={event => setName(event.target.value)} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending}>{draft.creating ? 'Create team' : 'Save team name'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function localGameDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function StartGameDialog({ team, save, onClose, onStart }: {
  team: Team;
  save: SaveTeamWorkspace;
  onClose: () => void;
  onStart: (id: string) => void;
}) {
  const [opponent, setOpponent] = useState('');
  const [date, setDate] = useState(localGameDate);
  const [regulation, setRegulation] = useState<TeamGame['regulation']>(4);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!opponent.trim()) { setError('Enter an opponent name.'); return; }
    setPending(true);
    setError(undefined);
    const id = crypto.randomUUID();
    try {
      await save(current => startTeamGame(current, { id, teamId: team.id, opponent, date, regulation, createdAt: Date.now() }));
      onStart(id);
    } catch (error) {
      setError(showSaveError(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
        <DialogHeader>
          <DialogTitle>Start game</DialogTitle>
          <DialogDescription>{team.name} will start with its active roster.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm">Opponent
            <Input value={opponent} autoComplete="off" onChange={event => setOpponent(event.target.value)} required maxLength={60} className="min-h-11" />
          </label>
          <label className="grid gap-1.5 text-sm">Game date
            <Input type="date" value={date} onChange={event => setDate(event.target.value)} required className="min-h-11" />
          </label>
          <label className="grid gap-1.5 text-sm">Regulation
            <select value={regulation} onChange={event => setRegulation(event.target.value === '2' ? 2 : 4)} className={selectClass}>
              <option value={4}>4 quarters</option><option value={2}>2 halves</option>
            </select>
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending}>Start game</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
