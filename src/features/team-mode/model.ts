import { z } from 'zod';
import { actions, validActionsFor, type ActionId } from '@/features/game-capture/stats';

export const teamNameSchema = z.string().trim().min(1, 'Enter a team name.').max(60);
export const playerDetailsSchema = z.object({
  name: z.string().trim().min(1, 'Enter the player’s name.').max(60),
  jersey: z.string().trim().regex(/^(\d{1,3})?$/, 'Use up to three digits for the jersey number.'),
  position: z.string().trim().max(24),
});
const idSchema = z.string().uuid();
const periodSchema = z.number().int().positive();
const playerSchema = playerDetailsSchema.extend({ id: idSchema, active: z.boolean() });
const teamSchema = z.object({ id: idSchema, name: teamNameSchema, players: z.array(playerSchema) });
const playSchema = z.object({
  id: idSchema,
  player: z.union([idSchema, z.literal('opponent')]),
  action: z.custom<ActionId>(value => typeof value === 'string' && Object.prototype.hasOwnProperty.call(actions, value)),
  period: periodSchema,
});
const gameSchema = z.object({
  id: idSchema, teamId: idSchema, teamName: teamNameSchema,
  opponent: z.string().trim().min(1).max(60),
  date: z.string().date(),
  roster: z.array(playerSchema),
  regulation: z.union([z.literal(2), z.literal(4)]),
  period: periodSchema, periodsPlayed: periodSchema,
  plays: z.array(playSchema),
  undo: z.array(z.object({ id: idSchema, index: z.number().int().nonnegative(), previous: playSchema.nullable() })),
  final: z.boolean(),
  createdAt: z.number(),
});
const workspaceSchema = z.object({
  version: z.literal(1), revision: z.number().int().nonnegative(), teams: z.array(teamSchema), games: z.array(gameSchema),
});

// This app compiles without strictNullChecks. Keep the required storage fields
// explicit so the runtime schema and the stat engine agree on the data shape.
export type PlayerDetails = { name: string; jersey: string; position: string };
export type TeamPlayer = PlayerDetails & { id: string; active: boolean };
export type Team = { id: string; name: string; players: TeamPlayer[] };
export type TeamPlay = { id: string; player: string; action: ActionId; period: number };
export type TeamGame = {
  id: string;
  teamId: string;
  teamName: string;
  opponent: string;
  date: string;
  roster: TeamPlayer[];
  regulation: 2 | 4;
  period: number;
  periodsPlayed: number;
  plays: TeamPlay[];
  undo: { id: string; index: number; previous: TeamPlay | null }[];
  final: boolean;
  createdAt: number;
};
export type Workspace = { version: 1; revision: number; teams: Team[]; games: TeamGame[] };
export type WorkspaceChange = (workspace: Workspace) => Workspace;

export const emptyWorkspace = (): Workspace => ({ version: 1, revision: 0, teams: [], games: [] });
export const readWorkspace = (value: unknown): Workspace =>
  value === undefined ? emptyWorkspace() : workspaceSchema.parse(value) as Workspace;

export function formatPeriod(period: number, regulation: TeamGame['regulation']) {
  if (period > regulation) {
    const overtime = period - regulation;
    return overtime === 1 ? 'OT' : `OT ${overtime}`;
  }
  return `${regulation === 4 ? 'Q' : 'Half '}${period}`;
}

export function playerLabel(player: TeamPlayer) {
  return player.jersey ? `#${player.jersey} ${player.name}` : player.name;
}

export function saveTeamName(workspace: Workspace, id: string, rawName: string): Workspace {
  const name = teamNameSchema.parse(rawName);
  const team = workspace.teams.find(item => item.id === id);
  if (!team) return { ...workspace, teams: [...workspace.teams, { id, name, players: [] }] };
  if (name === team.name) return workspace;
  return syncTeam(workspace, { ...team, name });
}

function findTeam(workspace: Workspace, id: string) {
  const team = workspace.teams.find(item => item.id === id);
  if (!team) throw new Error('This team could not be found.');
  return team;
}

// Keep active lineups current and preserve the roster used for every completed game.
function syncTeam(workspace: Workspace, team: Team): Workspace {
  return {
    ...workspace,
    teams: workspace.teams.map(current => current.id === team.id ? team : current),
    games: workspace.games.map(game => {
      if (game.teamId !== team.id || game.final) return game;
      const included = new Set(game.roster.map(player => player.id));
      return {
        ...game, teamName: team.name,
        roster: team.players.filter(player => player.active || included.has(player.id)),
      };
    }),
  };
}

function ensureJerseyAvailable(team: Team, player: TeamPlayer) {
  if (player.active && player.jersey && team.players.some(current =>
    current.active && current.id !== player.id && current.jersey === player.jersey
  )) {
    throw new Error(`Jersey #${player.jersey} already belongs to an active player.`);
  }
}

export function saveRosterPlayer(workspace: Workspace, teamId: string, id: string, details: PlayerDetails): Workspace {
  const team = findTeam(workspace, teamId);
  const existing = team.players.find(player => player.id === id);
  const player = { ...(playerDetailsSchema.parse(details) as PlayerDetails), id, active: existing?.active ?? true };
  ensureJerseyAvailable(team, player);
  const players = existing ? team.players.map(current => current.id === id ? player : current) : [...team.players, player];
  return syncTeam(workspace, { ...team, players });
}

export function setRosterPlayerActive(workspace: Workspace, teamId: string, playerId: string, active: boolean): Workspace {
  const team = findTeam(workspace, teamId);
  const existing = team.players.find(player => player.id === playerId);
  if (!existing || existing.active === active) return workspace;
  const player = { ...existing, active };
  ensureJerseyAvailable(team, player);
  return syncTeam(workspace, { ...team, players: team.players.map(current => current.id === playerId ? player : current) });
}

export function startTeamGame(
  workspace: Workspace,
  input: Pick<TeamGame, 'id' | 'teamId' | 'opponent' | 'date' | 'regulation' | 'createdAt'>,
): Workspace {
  if (workspace.games.some(game => game.id === input.id)) return workspace;
  const team = findTeam(workspace, input.teamId);
  const roster = team.players.filter(player => player.active);
  if (!roster.length) throw new Error('Add at least one active player before starting the game.');
  const game = gameSchema.parse({
    ...input, teamName: team.name, roster, period: 1, periodsPlayed: 1, plays: [], undo: [], final: false,
  }) as TeamGame;
  return { ...workspace, games: [...workspace.games, game] };
}

export function updateGame(workspace: Workspace, id: string, change: (game: TeamGame) => TeamGame): Workspace {
  const game = workspace.games.find(item => item.id === id);
  if (!game) throw new Error('This game could not be found.');
  const updated = change(game);
  if (updated === game) return workspace;
  return { ...workspace, games: workspace.games.map(item => item.id === id ? updated : item) };
}

function requireInProgress(game: TeamGame) {
  if (game.final) throw new Error('Reopen the game to make changes.');
}

export function setGamePeriod(game: TeamGame, period: number): TeamGame {
  requireInProgress(game);
  if (!Number.isInteger(period) || period < 1 || period > Math.max(game.regulation, game.periodsPlayed + 1)) return game;
  return { ...game, period, periodsPlayed: Math.max(period, game.periodsPlayed) };
}

function validatePlay(game: TeamGame, play: TeamPlay, activeOnly: boolean) {
  if (!validActionsFor(play.player).includes(play.action) || play.period < 1 || play.period > game.periodsPlayed ||
      (play.player !== 'opponent' && !game.roster.some(player => player.id === play.player && (!activeOnly || player.active)))) {
    throw new Error('Choose a player and stat that are available for this game.');
  }
}

export function recordTeamPlay(game: TeamGame, play: Omit<TeamPlay, 'period'>): TeamGame {
  requireInProgress(game);
  if (game.plays.some(current => current.id === play.id)) return game;
  const entry = { ...play, period: game.period };
  validatePlay(game, entry, true);
  return {
    ...game, plays: [...game.plays, entry],
    undo: [...game.undo.slice(-49), { id: entry.id, index: game.plays.length, previous: null }],
  };
}

function samePlay(first: TeamPlay, second: TeamPlay) {
  return first.id === second.id && first.player === second.player &&
    first.action === second.action && first.period === second.period;
}

export function correctTeamPlay(game: TeamGame, original: TeamPlay, replacement: TeamPlay | null): TeamGame {
  requireInProgress(game);
  const index = game.plays.findIndex(play => play.id === original.id);
  if (index < 0 || !samePlay(game.plays[index], original)) {
    throw new Error('This play changed. Open it again to make a correction.');
  }
  if (replacement) {
    if (replacement.id !== original.id) throw new Error('This correction does not match the selected play.');
    validatePlay(game, replacement, false);
    if (samePlay(original, replacement)) return game;
  }
  const plays = [...game.plays];
  plays.splice(index, 1, ...(replacement ? [replacement] : []));
  return { ...game, plays, undo: [...game.undo.slice(-49), { id: original.id, index, previous: original }] };
}

export function undoTeamPlay(game: TeamGame): TeamGame {
  requireInProgress(game);
  const entry = game.undo.at(-1);
  if (!entry) return game;
  const plays = game.plays.filter(play => play.id !== entry.id);
  if (entry.previous) plays.splice(entry.index, 0, entry.previous);
  return { ...game, plays, undo: game.undo.slice(0, -1) };
}

export function setGameFinal(game: TeamGame, final: boolean): TeamGame {
  return game.final === final ? game : { ...game, final };
}
