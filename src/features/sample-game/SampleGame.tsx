import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { GameReportCard } from '@/components/GameReportCard';
import hoopJournalLogo from '@/assets/hoop-journal-logo-v2.png';
import {
  actionInfo, asGameStats, away, changePlay, home, periodName, players, readSampleGame,
  sampleGame, scorerName, summarize, undoPlay, validActionsFor,
} from './game';
import type { ActionId, Play, Scorer } from './game';

const storageKey = 'hoop-journal:sample-game:v1';
const periods = [1, 2, 3, 4, 5];
const shotGroups = [
  { label: '2-point', make: 'twoMake', miss: 'twoMiss' },
  { label: '3-point', make: 'threeMake', miss: 'threeMiss' },
  { label: 'Free throw', make: 'ftMake', miss: 'ftMiss' },
] as const;
const otherStats = [
  ['oreb', 'Off. reb'], ['dreb', 'Def. reb'], ['ast', 'Assist'], ['stl', 'Steal'],
  ['blk', 'Block'], ['tov', 'Turnover'], ['foul', 'Foul'],
] as const;
const selectClass = 'min-h-11 min-w-0 rounded-md border border-input bg-secondary px-2 text-sm text-foreground';

function initialGame() {
  try {
    return readSampleGame(sessionStorage.getItem(storageKey));
  } catch {
    return sampleGame();
  }
}

export default function SampleGame() {
  const [game, setGame] = useState(initialGame);
  const [showAll, setShowAll] = useState(false);
  const [edit, setEdit] = useState<Play | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [status, setStatus] = useState('');
  const summary = useMemo(() => summarize(game.plays), [game.plays]);
  const report = asGameStats(game.selected, summary);
  const plays = [...game.plays].reverse().slice(0, showAll ? undefined : 5);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(game));
    } catch {
      // Keep the current game playable without browser storage.
    }
  }, [game]);

  const record = (action: ActionId, player: Scorer = game.selected) => {
    setGame(current => current.final ? current : changePlay(current, current.nextId, {
      id: current.nextId, quarter: current.quarter, player, action,
    }));
    setStatus(`${scorerName(player)} · ${actionInfo(action).label} recorded.`);
  };

  function saveEdit(replacement: Play | null) {
    if (!edit) return;
    setGame(current => changePlay(current, edit.id, replacement));
    setStatus(replacement ? 'Play corrected.' : 'Play removed.');
    setEdit(null);
  }

  function toggleFinal() {
    setGame(current => ({ ...current, final: !current.final }));
    setStatus(game.final ? 'Game reopened.' : 'Game marked final.');
    if (!game.final) setReportOpen(true);
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="courtside-nav border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <Link to="/" className="flex min-h-11 items-center gap-2 text-base font-extrabold tracking-tight sm:text-lg">
            <img src={hoopJournalLogo} alt="" className="h-8 w-8 rounded-lg" />
            <span>Hoop<span className="text-primary"> Journal</span></span>
          </Link>
          <Button asChild variant="outline" size="sm"><Link to="/">Welcome</Link></Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 py-7 sm:px-6">
        <header className="courtside-hero flex flex-wrap items-end justify-between gap-3 px-4 py-5 sm:px-7 sm:py-7">
          <div>
            <p className="courtside-highlight text-xs font-extrabold uppercase tracking-[0.14em]">Summer Tip-Off · 15U</p>
            <h1 className="mt-1 text-3xl font-black leading-none sm:text-5xl">Event Quick Mode</h1>
          </div>
          <span className="rounded-md border border-white/20 bg-[#202938] px-2.5 py-1 text-sm text-white">Fictional game</span>
        </header>

        <Card className="gradient-card grid grid-cols-[1fr_auto_1fr] items-center gap-1 px-2 py-4 text-center sm:gap-4 sm:px-5">
          <div className="break-words text-sm font-extrabold sm:text-lg">{home}</div>
          <div>
            <p className="text-4xl font-black leading-none tabular-nums text-foreground sm:text-6xl"
              aria-label={`${home} ${summary.total.points}, ${away} ${summary.opponent}`}>
              <span className="text-primary" data-testid="sample-home-score">{summary.total.points}</span>
              <span className="mx-1.5 text-muted-foreground sm:mx-3" aria-hidden="true">:</span>
              <span data-testid="sample-away-score">{summary.opponent}</span>
            </p>
            <div className="mt-2 flex items-center justify-center gap-1.5">
              <select aria-label="Current quarter" className={selectClass} value={game.quarter} disabled={game.final}
                onChange={event => setGame(current => ({ ...current, quarter: Number(event.target.value) }))}>
                {periods.map(period => <option key={period} value={period}>{periodName(period)}</option>)}
              </select>
              <span className="text-xs text-muted-foreground sm:text-sm">{game.final ? 'Final' : 'In progress'}</span>
            </div>
          </div>
          <div className="break-words text-sm font-extrabold sm:text-lg">{away}</div>
        </Card>
        <p role="status" className="sr-only">{status}</p>

        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <section className="min-w-0 rounded-lg border bg-card p-3 sm:p-5" aria-labelledby="record-play">
            <header className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-extrabold" id="record-play">Record a play</h2>
                <p className="text-sm text-muted-foreground">Pick a player, then tap a stat.</p>
              </div>
              <Button variant="outline" className="min-h-11" onClick={() => {
                setGame(undoPlay);
                setStatus('Last change undone.');
              }} disabled={game.undo.length === 0}>Undo</Button>
            </header>
            <div className="mt-4 grid grid-cols-5 gap-1.5" role="group" aria-label="Choose a player">
              {players.map(player => (
                <Button key={player.id} variant="outline"
                  aria-label={`Select #${player.number} ${player.name}, ${player.position}`}
                  aria-pressed={player.id === game.selected}
                  className="min-h-14 flex-col gap-0.5 px-1 text-xs aria-pressed:border-primary aria-pressed:bg-primary/10"
                  onClick={() => setGame(current => ({ ...current, selected: player.id }))}>
                  <span className="text-muted-foreground">#{player.number}</span>
                  {player.name.split(' ')[0]}
                </Button>
              ))}
            </div>
            <p className="my-3 text-sm">
              <strong>{scorerName(game.selected)}</strong>
              <span className="ml-2 text-muted-foreground">{report.points} PTS · {report.rebounds} REB · {report.assists} AST</span>
            </p>

            <fieldset disabled={game.final} className="space-y-3 disabled:opacity-60">
              <legend className="sr-only">Record player and opponent stats</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {shotGroups.map(group => (
                  <div key={group.label} className="min-w-0">
                    <p className="mb-1 text-xs font-semibold text-muted-foreground">{group.label}</p>
                    <div className="flex gap-0.5">
                      <Button variant="outline" className="min-h-11 min-w-0 flex-1 border-primary/40 bg-primary/10 px-0 text-xs text-primary"
                        aria-label={actionInfo(group.make).label} onClick={() => record(group.make)}>Make</Button>
                      <Button variant="outline" className="min-h-11 min-w-0 flex-1 px-0 text-xs"
                        aria-label={actionInfo(group.miss).label} onClick={() => record(group.miss)}>Miss</Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {otherStats.map(([action, label]) => (
                  <Button key={action} variant="outline" className="min-h-11 px-0 text-xs sm:text-sm"
                    aria-label={actionInfo(action).label} onClick={() => record(action)}>{label}</Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t pt-3" role="group" aria-label="Opponent points">
                <span className="mr-auto text-sm text-muted-foreground">Opponent points</span>
                {(['opp1', 'opp2', 'opp3'] as const).map(action => (
                  <Button key={action} variant="outline" className="min-h-11 px-3"
                    aria-label={`Add ${actionInfo(action).label} for ${away}`} onClick={() => record(action, 'opponent')}>
                    +{actionInfo(action).points}
                  </Button>
                ))}
              </div>
            </fieldset>
          </section>

          <section className="min-w-0 rounded-lg border bg-card p-3 sm:p-5" aria-labelledby="play-log">
            <h2 className="text-2xl font-extrabold" id="play-log">Play log</h2>
            <ol className="mt-3 max-h-80 divide-y overflow-y-auto border-y">
              {plays.map(play => (
                <li key={play.id} className="flex items-center gap-2 py-1.5">
                  <span className="rounded bg-secondary px-1.5 py-1 text-xs font-extrabold text-muted-foreground">{periodName(play.quarter)}</span>
                  <div className="mr-auto min-w-0">
                    <p className="text-sm font-bold">{scorerName(play.player)}</p>
                    <p className="text-xs text-muted-foreground">{actionInfo(play.action).label}</p>
                  </div>
                  <Button variant="outline" className="min-h-11 px-2 text-xs"
                    aria-label={`Edit ${scorerName(play.player)}, ${actionInfo(play.action).label}, ${periodName(play.quarter)}`}
                    onClick={() => setEdit(play)}>Edit</Button>
                </li>
              ))}
            </ol>
            <Button variant="ghost" className="mt-1 min-h-11 px-1" aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>
              {showAll ? 'Show latest plays' : 'View full play log'}
            </Button>
            <div className="mt-2 flex flex-wrap gap-2 rounded-lg border bg-secondary/60 p-2 sm:p-3">
              <Button className="min-h-11" onClick={toggleFinal} variant={game.final ? 'outline' : 'default'}>
                {game.final ? 'Reopen game' : 'Finish & view report'}
              </Button>
              {game.final && <Button onClick={() => setReportOpen(true)} className="min-h-11">View report card</Button>}
            </div>
          </section>
        </div>

        <section className="rounded-lg border bg-card p-3 sm:p-5" aria-labelledby="box-score">
          <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="box-score" className="text-xl font-extrabold">{home} box score</h2>
              <p className="text-sm text-muted-foreground">Sample plays stay in this tab.</p>
            </div>
            <Button variant="outline" className="min-h-11" onClick={() => setResetOpen(true)}>Reset demo</Button>
          </header>
          <div className="overflow-x-auto rounded-md border" role="region" aria-label="Player stats" tabIndex={0}>
            <table className="w-full min-w-[36rem] text-right text-sm tabular-nums">
              <thead className="bg-secondary text-muted-foreground">
                <tr>{['Player', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TO', 'PF', 'FG', '3PT', 'FT'].map((label, index) => (
                  <th key={label} scope="col" className={`px-2 py-2 ${index === 0 ? 'text-left' : ''}`}>{label}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y">
                {players.map(player => {
                  const stats = asGameStats(player.id, summary);
                  return (
                    <tr key={player.id}>
                      <th scope="row" className="whitespace-nowrap px-2 py-2 text-left">#{player.number} {player.name}</th>
                      {[stats.points, stats.rebounds, stats.assists, stats.steals, stats.blocks, stats.turnovers, stats.fouls,
                        `${stats.fgMade}/${stats.fgAttempted}`, `${stats.threePtMade}/${stats.threePtAttempted}`,
                        `${stats.ftMade}/${stats.ftAttempted}`].map((value, index) => <td key={index} className="px-2 py-2">{value}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <Dialog open={edit !== null} onOpenChange={open => { if (!open) setEdit(null); }}>
        <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
          <DialogHeader><DialogTitle>Correct a play</DialogTitle><DialogDescription>Update the player, stat, or quarter.</DialogDescription></DialogHeader>
          {edit && (
            <form className="grid gap-3" onSubmit={event => { event.preventDefault(); saveEdit(edit); }}>
              <label className="grid gap-1 text-sm">Player or team
                <select className={selectClass} value={edit.player} onChange={event => {
                  const player = event.target.value as Scorer;
                  const options = validActionsFor(player);
                  setEdit({ ...edit, player, action: options.includes(edit.action) ? edit.action : options[0] });
                }}>
                  {players.map(player => <option key={player.id} value={player.id}>#{player.number} {player.name}</option>)}
                  <option value="opponent">{away}</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">Stat
                <select className={selectClass} value={edit.action} onChange={event => setEdit({ ...edit, action: event.target.value as ActionId })}>
                  {validActionsFor(edit.player).map(action => <option key={action} value={action}>{actionInfo(action).label}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm">Quarter
                <select className={selectClass} value={edit.quarter} onChange={event => setEdit({ ...edit, quarter: Number(event.target.value) })}>
                  {periods.map(period => <option key={period} value={period}>{periodName(period)}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap justify-between gap-2">
                <Button type="button" variant="destructive" onClick={() => saveEdit(null)}>Remove play</Button>
                <Button type="submit">Save correction</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
          <DialogHeader>
            <DialogTitle>Reset the sample game?</DialogTitle>
            <DialogDescription>Restore the opening score, roster, and plays in this tab.</DialogDescription>
          </DialogHeader>
          <Button onClick={() => {
            setGame(sampleGame());
            setResetOpen(false);
            setShowAll(false);
            setStatus('Sample game restored.');
          }}>Reset game</Button>
        </DialogContent>
      </Dialog>

      {reportOpen && <GameReportCard open={reportOpen} onOpenChange={setReportOpen} game={report}
        playerName={scorerName(game.selected)} playerTeam={home} sampleGame />}
    </div>
  );
}
