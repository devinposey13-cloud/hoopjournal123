import { lazy, Suspense, useMemo, useState } from 'react';
import { FileImage, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  actionInfo, otherStats, playerGameStats, shotGroups, summarizeStats, validActionsFor, type ActionId, type CaptureStats,
} from '@/features/game-capture/stats';
import {
  correctTeamPlay, formatPeriod, playerLabel, recordTeamPlay, setGameFinal, setGamePeriod, undoTeamPlay, updateGame,
  type TeamGame, type TeamPlay,
} from './model';
import { showSaveError, type SaveTeamWorkspace } from './RosterEditor';

const GameReportCard = lazy(() => import('@/components/GameReportCard').then(module => ({ default: module.GameReportCard })));
const selectClass = 'min-h-11 min-w-0 rounded-md border border-input bg-secondary px-2 py-1 text-sm text-foreground';
const columns = ['PTS', 'REB', 'OREB', 'DREB', 'AST', 'STL', 'BLK', 'TO', 'PF', 'FG', '3PT', 'FT'];

function statCells(stats: CaptureStats) {
  return [
    stats.points, stats.oreb + stats.dreb, stats.oreb, stats.dreb, stats.assists, stats.steals,
    stats.blocks, stats.turnovers, stats.fouls, `${stats.two.made + stats.three.made}/${stats.two.attempts + stats.three.attempts}`,
    `${stats.three.made}/${stats.three.attempts}`, `${stats.free.made}/${stats.free.attempts}`,
  ];
}

interface GameCaptureProps {
  game: TeamGame;
  save: SaveTeamWorkspace;
  onRoster: () => void;
}

export function GameCapture({ game, save, onRoster }: GameCaptureProps) {
  const [selected, setSelected] = useState<string>();
  const [expandedLog, setExpandedLog] = useState(false);
  const [editor, setEditor] = useState<{ original: TeamPlay; draft: TeamPlay }>();
  const [finishing, setFinishing] = useState(false);
  const [confirmPending, setConfirmPending] = useState(false);
  const [reportPlayer, setReportPlayer] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string>();

  const summary = useMemo(() => summarizeStats(game.roster.map(player => player.id), game.plays), [game.plays, game.roster]);
  const activeRoster = game.roster.filter(player => player.active);
  const player = activeRoster.find(player => player.id === selected) ?? activeRoster[0];
  const report = game.final ? game.roster.find(player => player.id === reportPlayer) : undefined;
  const periods = Array.from({ length: Math.max(game.regulation, game.periodsPlayed) }, (_, index) => index + 1);
  const recentPlays = game.plays.slice(expandedLog ? 0 : -8).reverse();
  const label = (scorer: string) => {
    if (scorer === 'opponent') return game.opponent;
    const player = game.roster.find(player => player.id === scorer);
    return player ? playerLabel(player) : 'Roster player';
  };

  async function apply(change: (current: TeamGame) => TeamGame, message: string) {
    setError(undefined);
    try {
      await save(current => updateGame(current, game.id, change));
      setFeedback(message);
      return true;
    } catch (error) {
      setError(showSaveError(error));
      return false;
    }
  }

  function record(playerId: string, action: ActionId) {
    const id = crypto.randomUUID();
    void apply(current => recordTeamPlay(current, { id, player: playerId, action }), `${label(playerId)}: ${actionInfo(action).label}.`);
  }

  async function correct(replacement: TeamPlay | null) {
    if (!editor || confirmPending) return;
    setConfirmPending(true);
    try {
      if (await apply(current => correctTeamPlay(current, editor.original, replacement), replacement ? 'Play corrected.' : 'Play removed.')) {
        setEditor(undefined);
      }
    } finally {
      setConfirmPending(false);
    }
  }

  async function markFinal() {
    if (confirmPending) return;
    setConfirmPending(true);
    try {
      if (await apply(current => setGameFinal(current, true), 'Final game saved.')) setFinishing(false);
    } finally {
      setConfirmPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="courtside-hero space-y-2 px-4 py-5 sm:px-7" aria-labelledby="team-game-title">
        <p className="courtside-highlight text-xs font-extrabold uppercase tracking-[0.14em]">Team Mode · {game.final ? 'Final' : 'Live game'}</p>
        <h1 id="team-game-title" className="break-words text-2xl font-black sm:text-4xl">{game.teamName} <span className="courtside-description">vs</span> {game.opponent}</h1>
        <p className="courtside-description text-sm">
          {new Date(`${game.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
        </p>
      </section>
      <Card className="gradient-card grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-4 text-center sm:px-6">
        <span className="min-w-0 break-words text-sm font-bold sm:text-lg">{game.teamName}</span>
        <div>
          <p className="whitespace-nowrap text-3xl font-black leading-none tabular-nums sm:text-5xl"
            aria-label={`${game.teamName} ${summary.total.points}, ${game.opponent} ${summary.opponent}`}>
            <span className="text-primary" data-testid="team-home-score">{summary.total.points}</span>
            <span className="mx-1.5 text-muted-foreground" aria-hidden="true">:</span>
            <span data-testid="team-away-score">{summary.opponent}</span>
          </p>
          <p className="mt-2 text-xs font-semibold text-muted-foreground">{game.final ? 'Final score' : formatPeriod(game.period, game.regulation)}</p>
        </div>
        <span className="min-w-0 break-words text-sm font-bold sm:text-lg">{game.opponent}</span>
      </Card>
      {error && !editor && !finishing && <p role="alert" className="rounded-lg border border-destructive/40 bg-card p-3 text-sm text-destructive">{error}</p>}
      <p role="status" className="sr-only">{feedback}</p>

      <div className={game.final ? 'grid gap-4 lg:grid-cols-[1.35fr_1fr]' : 'grid gap-4 lg:grid-cols-[1.15fr_1fr]'}>
        {game.final ? (
          <section className="space-y-3 rounded-lg border bg-card p-4 sm:p-5">
            <h2 className="text-xl font-extrabold">Game saved</h2>
            <p className="text-sm text-muted-foreground">Open a player’s report card from the box score.</p>
            <Button variant="outline" className="min-h-11" onClick={() => void apply(current => setGameFinal(current, false), 'Game reopened.')}>
              Reopen game
            </Button>
          </section>
        ) : (
          <section className="min-w-0 space-y-3 rounded-lg border bg-card p-3 sm:p-5" aria-labelledby="record-team-play">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="record-team-play" className="text-xl font-extrabold">Record a play</h2>
                <p className="text-sm text-muted-foreground">Select a player, then tap a stat.</p>
              </div>
              <Button variant="outline" className="min-h-11" disabled={!game.undo.length}
                onClick={() => void apply(undoTeamPlay, 'Last change undone.')}>
                <Undo2 className="h-4 w-4" aria-hidden="true" /> Undo
              </Button>
            </header>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Current period" className={selectClass} value={game.period}
                onChange={event => {
                  const period = Number(event.target.value);
                  void apply(current => setGamePeriod(current, period), `Recording ${formatPeriod(period, game.regulation)}.`);
                }}>
                {periods.map(period => <option key={period} value={period}>{formatPeriod(period, game.regulation)}</option>)}
              </select>
              <Button variant="outline" className="min-h-11" onClick={() => {
                void apply(current => setGamePeriod(current, current.period + 1), 'Recording the next period.');
              }}>
                {game.period === game.periodsPlayed && game.period >= game.regulation ? 'Add overtime' : 'Next period'}
              </Button>
              <Button variant="ghost" className="min-h-11 px-2" onClick={onRoster}>Edit roster</Button>
            </div>
            <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto rounded-md p-0.5 sm:grid-cols-3" role="group" aria-label="Select a roster player">
              {activeRoster.map(item => (
                <Button key={item.id} variant="outline" aria-label={`Select ${playerLabel(item)}`} aria-pressed={player?.id === item.id}
                  className="min-h-11 min-w-0 justify-start px-2 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10"
                  onClick={() => setSelected(item.id)}>
                  <span className="truncate">{playerLabel(item)}</span>
                </Button>
              ))}
            </div>
            {player ? (
              <p className="break-words text-sm">
                <strong>{playerLabel(player)}</strong>
                <span className="ml-2 text-muted-foreground">{summary.rows[player.id].points} PTS · {summary.rows[player.id].oreb + summary.rows[player.id].dreb} REB · {summary.rows[player.id].assists} AST</span>
              </p>
            ) : <p className="text-sm text-muted-foreground">Add an active roster player to record team stats.</p>}
            <fieldset disabled={!player} className="space-y-2 disabled:opacity-60">
              <legend className="sr-only">Player stats</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {shotGroups.map(group => (
                  <div key={group.label} className="min-w-0">
                    <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{group.label}</p>
                    <div className="grid grid-cols-2 gap-0.5">
                      <Button variant="outline" className="min-h-11 min-w-0 border-primary/40 bg-primary/10 px-0 text-xs text-primary"
                        aria-label={actionInfo(group.make).label} onClick={() => player && record(player.id, group.make)}>Make</Button>
                      <Button variant="outline" className="min-h-11 min-w-0 px-0 text-xs"
                        aria-label={actionInfo(group.miss).label} onClick={() => player && record(player.id, group.miss)}>Miss</Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {otherStats.map(([action, title]) => (
                  <Button key={action} variant="outline" className="min-h-11 min-w-0 px-0 text-xs sm:text-sm"
                    aria-label={actionInfo(action).label} onClick={() => player && record(player.id, action)}>{title}</Button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-1.5 border-t pt-3" role="group" aria-label="Opponent points">
              <span className="mr-auto text-sm text-muted-foreground">Opponent points</span>
              {(['opp1', 'opp2', 'opp3'] as const).map(action => (
                <Button key={action} variant="outline" className="min-h-11 px-3"
                  aria-label={`Add ${actionInfo(action).label} for ${game.opponent}`} onClick={() => record('opponent', action)}>
                  +{actionInfo(action).points}
                </Button>
              ))}
            </div>
          </section>
        )}

        <section className="min-w-0 space-y-3 rounded-lg border bg-card p-3 sm:p-5" aria-labelledby="team-play-log">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="team-play-log" className="text-xl font-extrabold">Play log</h2>
            <span className="text-sm text-muted-foreground">{game.plays.length} {game.plays.length === 1 ? 'play' : 'plays'}</span>
          </header>
          {recentPlays.length === 0 ? <p className="text-sm text-muted-foreground">Plays appear here as you record them.</p> : (
            <ol className="max-h-96 divide-y overflow-y-auto border-y">
              {recentPlays.map(play => (
                <li key={play.id} className="flex items-center gap-2 py-1.5">
                  <span className="shrink-0 rounded bg-secondary px-1.5 py-1 text-xs font-semibold">{formatPeriod(play.period, game.regulation)}</span>
                  <div className="mr-auto min-w-0">
                    <p className="break-words text-sm font-bold">{label(play.player)}</p>
                    <p className="text-xs text-muted-foreground">{actionInfo(play.action).label}</p>
                  </div>
                  {!game.final && <Button variant="outline" className="min-h-11 px-2.5" onClick={() => {
                    setError(undefined);
                    setEditor({ original: play, draft: play });
                  }} aria-label={`Edit ${label(play.player)}, ${actionInfo(play.action).label}`}>Edit</Button>}
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            {game.plays.length > 8 && <Button variant="ghost" className="min-h-11 px-2" aria-expanded={expandedLog}
              onClick={() => setExpandedLog(current => !current)}>{expandedLog ? 'Show recent plays' : 'View full play log'}</Button>}
            {!game.final && <Button className="ml-auto min-h-11" onClick={() => {
              setError(undefined);
              setFinishing(true);
            }}>Finish game</Button>}
          </div>
        </section>
      </div>

      <Card>
        <CardHeader className="px-3 pb-2 sm:px-5">
          <CardTitle className="text-xl font-extrabold">Team box score</CardTitle>
        </CardHeader>
        <CardContent className="px-3 sm:px-5">
          <div className="overflow-x-auto rounded-lg border" role="region" aria-label="Team box score" tabIndex={0}>
            <table className="w-full min-w-[46rem] text-right text-sm tabular-nums">
              <thead className="bg-secondary text-muted-foreground">
                <tr><th scope="col" className="px-3 py-2 text-left">Player</th>
                  {columns.map(column => <th key={column} scope="col" className="px-2 py-2">{column}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                {game.roster.map(item => (
                  <tr key={item.id}>
                    <th scope="row" className="min-w-36 px-3 py-1 text-left">
                      {game.final ? (
                        <Button variant="ghost" className="min-h-11 w-full justify-start px-0 text-sm text-primary hover:bg-transparent hover:underline"
                          onClick={() => setReportPlayer(item.id)} aria-label={`Report card for ${playerLabel(item)}`}>
                          <FileImage className="h-4 w-4" aria-hidden="true" /> <span className="whitespace-normal text-left">{playerLabel(item)}</span>
                        </Button>
                      ) : playerLabel(item)}
                    </th>
                    {statCells(summary.rows[item.id]).map((value, index) => <td key={columns[index]} className="px-2 py-2">{value}</td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-secondary font-bold">
                <tr><th scope="row" className="px-3 py-2 text-left">Team totals</th>
                  {statCells(summary.total).map((value, index) => <td key={columns[index]} className="px-2 py-2">{value}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(editor)} onOpenChange={open => { if (!open && !confirmPending) { setEditor(undefined); setError(undefined); } }}>
        <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
          <DialogHeader>
            <DialogTitle>Correct play</DialogTitle>
            <DialogDescription>Change the player, stat, or period in the play log.</DialogDescription>
          </DialogHeader>
          {editor && <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void correct(editor.draft); }}>
            <label className="grid gap-1.5 text-sm">Player or team
              <select className={selectClass} value={editor.draft.player} onChange={event => {
                const player = event.target.value;
                const allowed = validActionsFor(player);
                setEditor({ ...editor, draft: { ...editor.draft, player, action: allowed.includes(editor.draft.action) ? editor.draft.action : allowed[0] } });
              }}>
                {game.roster.map(player => <option key={player.id} value={player.id}>{playerLabel(player)}</option>)}
                <option value="opponent">{game.opponent}</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">Stat
              <select className={selectClass} value={editor.draft.action} onChange={event =>
                setEditor({ ...editor, draft: { ...editor.draft, action: event.target.value as ActionId } })}>
                {validActionsFor(editor.draft.player).map(action => <option key={action} value={action}>{actionInfo(action).label}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">Period
              <select className={selectClass} value={editor.draft.period} onChange={event =>
                setEditor({ ...editor, draft: { ...editor.draft, period: Number(event.target.value) } })}>
                {periods.filter(period => period <= game.periodsPlayed).map(period => <option key={period} value={period}>{formatPeriod(period, game.regulation)}</option>)}
              </select>
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="destructive" disabled={confirmPending} onClick={() => void correct(null)}>Remove play</Button>
              <Button type="submit" disabled={confirmPending}>Save correction</Button>
            </div>
          </form>}
        </DialogContent>
      </Dialog>

      <Dialog open={finishing} onOpenChange={open => { if (!confirmPending) { setFinishing(open); setError(undefined); } }}>
        <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
          <DialogHeader>
            <DialogTitle>Finish game?</DialogTitle>
            <DialogDescription>Save the final score, box score, and player report cards to Team Mode.</DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="min-h-11" onClick={() => void markFinal()} disabled={confirmPending}>Save final game</Button>
        </DialogContent>
      </Dialog>
      {report && (
        <Suspense fallback={<p role="status">Preparing report card…</p>}>
          <GameReportCard open onOpenChange={open => { if (!open) setReportPlayer(undefined); }}
            game={playerGameStats(summary.rows[report.id], {
              id: `${game.id}-${report.id}`, date: `${game.date}T12:00:00`, opponent: game.opponent,
              teamName: game.teamName, finalScoreUs: summary.total.points, finalScoreThem: summary.opponent,
            })} playerName={report.name} playerTeam={game.teamName} teamGame />
        </Suspense>
      )}
    </div>
  );
}
