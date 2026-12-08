import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { playerDetailsSchema, playerLabel, saveRosterPlayer, setRosterPlayerActive } from './model';
import type { PlayerDetails, Team, TeamPlayer, Workspace } from './model';

export type SaveTeamWorkspace = (change: (workspace: Workspace) => Workspace) => Promise<Workspace>;

export function showSaveError(error: unknown) {
  return error instanceof Error ? error.message : 'This change could not be saved. Try again.';
}

const blankPlayer: PlayerDetails = { name: '', jersey: '', position: '' };
type Draft = PlayerDetails & { id: string; isNew: boolean };

export function RosterEditor({ team, save }: { team: Team; save: SaveTeamWorkspace }) {
  const [draft, setDraft] = useState<Draft>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const activeCount = team.players.filter(player => player.active).length;

  function edit(player?: TeamPlayer) {
    setError(undefined);
    setDraft(player ? { ...player, isNew: false } : { ...blankPlayer, id: crypto.randomUUID(), isNew: true });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || pending) return;
    const check = playerDetailsSchema.safeParse(draft);
    if (!check.success) {
      setError(check.error.issues[0].message);
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await save(current => saveRosterPlayer(current, team.id, draft.id, {
        name: check.data.name, jersey: check.data.jersey, position: check.data.position,
      }));
      setDraft(undefined);
    } catch (error) {
      setError(showSaveError(error));
    } finally {
      setPending(false);
    }
  }

  async function toggle(player: TeamPlayer) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      await save(current => setRosterPlayerActive(current, team.id, player.id, !player.active));
    } catch (error) {
      setError(showSaveError(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card id="team-roster">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-4 pt-4 sm:px-6">
        <div>
          <CardTitle className="flex items-center gap-2 text-xl font-bold">
            <Users className="h-5 w-5 text-primary" aria-hidden="true" /> Roster
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{activeCount} active {activeCount === 1 ? 'player' : 'players'}</p>
        </div>
        <Button onClick={() => edit()} disabled={pending} className="min-h-11 gap-2">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add player
        </Button>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6">
        {team.players.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add players to build your starting group and bench.</p>
        ) : (
          <ul className="divide-y divide-border">
            {team.players.map(player => (
              <li key={player.id} className="flex min-h-16 flex-wrap items-center gap-2 py-2">
                <div className="mr-auto min-w-0 flex-1">
                  <p className="break-words font-semibold">{playerLabel(player)}</p>
                  {(player.position || !player.active) && <p className="text-xs text-muted-foreground">
                    {[player.position, !player.active && 'Archived'].filter(Boolean).join(' · ')}
                  </p>}
                </div>
                <Button variant="outline" className="min-h-11 px-2.5" aria-label={`Edit ${playerLabel(player)}`} onClick={() => edit(player)} disabled={pending}>
                  <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                </Button>
                <Button variant="ghost" className="min-h-11 px-2.5" onClick={() => void toggle(player)} disabled={pending}
                  aria-label={`${player.active ? 'Archive' : 'Restore'} ${playerLabel(player)}`}>
                  {player.active ? 'Archive' : 'Restore'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {!draft && error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      </CardContent>
      <Dialog open={Boolean(draft)} onOpenChange={open => { if (!open && !pending) setDraft(undefined); }}>
        <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
          <DialogHeader>
            <DialogTitle>{draft?.isNew ? 'Add player' : 'Edit player'}</DialogTitle>
            <DialogDescription>Use a name or nickname, with an optional jersey number and position.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form className="grid gap-3" onSubmit={submit}>
              <div className="grid gap-1.5">
                <Label htmlFor="team-player-name">Player name</Label>
                <Input id="team-player-name" autoComplete="off" maxLength={60} required value={draft.name} className="min-h-11"
                  onChange={event => setDraft({ ...draft, name: event.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="team-player-jersey">Jersey number</Label>
                  <Input id="team-player-jersey" inputMode="numeric" autoComplete="off" maxLength={3}
                    className="min-h-11" value={draft.jersey} onChange={event => setDraft({ ...draft, jersey: event.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="team-player-position">Position</Label>
                  <Input id="team-player-position" autoComplete="off" maxLength={24} className="min-h-11"
                    value={draft.position} onChange={event => setDraft({ ...draft, position: event.target.value })} />
                </div>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="min-h-11" disabled={pending}>{pending ? 'Saving…' : 'Save player'}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
