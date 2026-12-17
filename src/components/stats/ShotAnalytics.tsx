import { useSearchParams } from 'react-router-dom';
import { ShotCourt } from '@/components/live/ShotCourt';
import { cn } from '@/lib/utils';
import {
  coverage, hotSpots, lastGames, locatedShots, pct, previousGames, RANGES, totals, trend,
  ZONES, ZONE_STRIPS, zoneTable, type ShotGame, type Tone, type TrendMetric,
} from '@/lib/shotAnalytics';

// Courtside's zone colours: half or better, 35% or better, below that, no attempts.
const fill: Record<Tone, string> = { hot: '#15803d', warm: '#a16207', cold: '#b91c1c', none: '#64748b' };
const toneName: Record<Tone, string> = { hot: '50% or better', warm: '35–49%', cold: 'Under 35%', none: 'No attempts' };

const views = [['dots', 'Shot locations'], ['zones', 'Zone efficiency'], ['heat', 'Hot spots']] as const;
const shows = [['all', 'All'], ['made', 'Made'], ['missed', 'Missed']] as const;
const metrics: [TrendMetric, string][] = [['fg', 'FG %'], ['three', '3PT %'], ['located', 'Located shots']];

const pill = 'min-h-10 rounded-md border border-border px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground';
const day = (date: string) => {
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? String(date).slice(0, 10) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
};
const ratio = (made: number, attempts: number) => `${made}/${attempts}`;
const percent = (value: number | null) => (value === null ? '—' : value + '%');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Shot charts, trends and hot spots across one player's saved games: Courtside's
 * player shot chart (ranges, locations, zone efficiency) for My Game. Only spots
 * the player tapped are drawn; every attempt still counts in the totals.
 */
export function ShotAnalytics({ games }: { games: ShotGame[] }) {
  const [params, setParams] = useSearchParams();
  const set = (key: string, value: string, fallback: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === fallback) next.delete(key);
      else next.set(key, value);
      // A game picked in one range may not be in another.
      if (key === 'range') next.delete('game');
      return next;
    }, { replace: true });

  const span = RANGES.find((n) => String(n) === params.get('range')) ?? 0;
  const view = views.find(([id]) => id === params.get('chart'))?.[0] ?? 'dots';
  const show = shows.find(([id]) => id === params.get('show'))?.[0] ?? 'all';
  const metric = metrics.find(([id]) => id === params.get('trend'))?.[0] ?? 'fg';

  const inRange = lastGames(games, span);
  const one = inRange.find((g) => g.id === params.get('game')) ?? null;
  const scope = one ? [one] : inRange;

  if (!games.length) {
    return (
      <section aria-label="Shot charts" className="stat-card rounded-xl py-12 text-center">
        <h2 className="text-lg font-semibold">Shot charts</h2>
        <p className="mt-2 text-sm text-muted-foreground">Save a game to see where your shots come from.</p>
      </section>
    );
  }

  const sum = totals(scope);
  const before = one ? null : previousGames(games, span);
  const beforeSum = before && totals(before);
  const cover = coverage(scope);
  const shots = locatedShots(scope);
  const zones = zoneTable(shots);
  const drawn = view === 'dots' ? shots.filter((s) => show === 'all' || (show === 'made') === s.made) : [];
  const bars = trend(inRange, metric);
  const peak = metric === 'located' ? Math.max(1, ...bars.map((b) => b.value ?? 0)) : 100;
  const rows = view === 'heat' ? hotSpots(zones) : zones;

  const change = (now: number | null, then: number | null | undefined) => {
    if (now === null || then === null || then === undefined) return null;
    const d = now - then;
    return (
      <small className={cn('block', d > 0 ? 'text-[hsl(var(--chart-3))]' : d < 0 ? 'text-destructive' : 'text-muted-foreground')}>
        {d > 0 ? '+' : ''}{d} pts vs previous {span}
      </small>
    );
  };
  const tiles: [string, string, string, React.ReactNode?][] = [
    ['Field goals', percent(pct(sum.fgMade, sum.fgAtt)), ratio(sum.fgMade, sum.fgAtt), change(pct(sum.fgMade, sum.fgAtt), beforeSum && pct(beforeSum.fgMade, beforeSum.fgAtt))],
    ['2-pointers', percent(pct(sum.twoMade, sum.twoAtt)), ratio(sum.twoMade, sum.twoAtt)],
    ['3-pointers', percent(pct(sum.threeMade, sum.threeAtt)), ratio(sum.threeMade, sum.threeAtt), change(pct(sum.threeMade, sum.threeAtt), beforeSum && pct(beforeSum.threeMade, beforeSum.threeAtt))],
    ['Effective FG', sum.efg === null ? '—' : sum.efg.toFixed(1) + '%', 'extra credit for threes'],
    ['Free throws', percent(pct(sum.ftMade, sum.ftAtt)), ratio(sum.ftMade, sum.ftAtt) + ' · not on the chart'],
  ];

  return (
    <section aria-label="Shot charts" className="space-y-6" data-testid="shot-analytics">
      <div>
        <h2 className="text-lg font-semibold">Shot charts</h2>
        <p className="text-sm text-muted-foreground">
          Where your shots come from across saved games. Only spots you tapped on the court in Live Stats are drawn; nothing is guessed for other shots.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Games to include">
        {RANGES.map((n) => (
          <button key={n} type="button" className={pill} aria-pressed={span === n} onClick={() => set('range', String(n), '0')}>
            {n ? 'Last ' + n : 'Season'}
          </button>
        ))}
        <select
          aria-label="Show one game"
          className="min-h-10 max-w-full rounded-md border border-input bg-card px-2 text-sm text-foreground"
          value={one?.id ?? ''}
          onChange={(e) => set('game', e.target.value, '')}
        >
          <option value="">All {plural(inRange.length, 'game')}</option>
          {inRange.map((g) => (
            <option key={g.id} value={g.id}>
              {day(g.date)} · {g.opponent} · {g.shotChart?.length ? g.shotChart.length + ' located' : 'no locations'}
            </option>
          ))}
        </select>
        {one && (
          <button type="button" className="min-h-10 text-sm font-medium underline underline-offset-4" onClick={() => set('game', '', '')}>
            Back to all games
          </button>
        )}
      </div>

      <p className="text-sm" data-testid="shot-coverage">
        <strong>{one ? `${day(one.date)} vs ${one.opponent}` : `${plural(inRange.length, 'saved game')}`}</strong>
        {' · '}
        {cover.attempts
          ? `${cover.located} of ${cover.attempts} field goal attempts located (${percent(cover.share)})`
          : 'no field goal attempts'}
        {!one && ` · ${cover.gamesWithLocations} of ${cover.games} games have locations`}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="shot-totals">
        {tiles.map(([name, value, detail, extra]) => (
          <div key={name} className="stat-card rounded-xl p-3">
            <small className="text-muted-foreground">{name}</small>
            <strong className="block text-2xl">{value}</strong>
            <small className="block text-muted-foreground">{detail}</small>
            {extra}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Totals count every attempt in these games, located or not.
        {span > 0 && !one && (before ? ` Changes compare with the ${span} games before.` : ` A comparison needs ${span * 2} saved games.`)}
      </p>

      {shots.length ? (
        <div className="grid gap-6 md:grid-cols-[minmax(0,26rem)_1fr]">
          <div>
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Chart type">
              {views.map(([id, name]) => (
                <button key={id} type="button" className={pill} aria-pressed={view === id} onClick={() => set('chart', id, 'dots')}>{name}</button>
              ))}
            </div>
            {view === 'dots' && (
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Shots to show">
                {shows.map(([id, name]) => (
                  <button key={id} type="button" className={pill} aria-pressed={show === id} onClick={() => set('show', id, 'all')}>{name}</button>
                ))}
              </div>
            )}
            <div className="aspect-[500/420] w-full">
              <ShotCourt
                shots={drawn}
                label={view === 'dots'
                  ? `Shot chart with ${plural(drawn.length, 'located shot')}`
                  : `${view === 'heat' ? 'Hot spots' : 'Zone efficiency'} from ${plural(shots.length, 'located attempt')}`}
                underlay={view === 'heat' && ZONE_STRIPS.map((s, i) => zones[s.zone].attempts > 0 && (
                  <rect key={i} x={s.x} y={s.y} width={s.w} height={5.2} fill={fill[zones[s.zone].tone]} opacity=".5" />
                ))}
              >
                {view !== 'dots' && ZONES.map((z, i) => {
                  const row = zones[i];
                  return (
                    <g key={z.name} data-zone={i}>
                      <rect x={z.x - 39} y={z.y - 20} width="78" height="40" rx="5" fill={view === 'heat' ? 'rgba(15,23,42,.82)' : fill[row.tone]} />
                      <text x={z.x} y={z.y - 2} textAnchor="middle" fill="white" fontSize="14" fontWeight="700">{percent(row.pct)}</text>
                      <text x={z.x} y={z.y + 13} textAnchor="middle" fill="white" fontSize="11">{ratio(row.made, row.attempts)}</text>
                    </g>
                  );
                })}
              </ShotCourt>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {view === 'dots'
                ? `${drawn.length} shown: ● made, ✕ missed.`
                : 'Green is 50% or better, amber 35–49%, red under 35%, as in Courtside. A zone with no located attempts stays neutral and shows a dash.'}
            </p>
            {shots.length < 10 && (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="shot-sparse">
                Only {plural(shots.length, 'located attempt')} here, so treat the percentages as early signs.
              </p>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="zone-table">
              <caption className="pb-2 text-left font-semibold">{view === 'heat' ? 'Hot spots, best first' : 'By zone'} · located attempts only</caption>
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 font-medium">Zone</th>
                  <th className="py-2 font-medium">Made / attempts</th>
                  <th className="py-2 font-medium">%</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.zone} className="border-b border-border">
                    <td className="py-2">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: fill[row.tone] }} title={toneName[row.tone]} />
                      {row.name}
                    </td>
                    <td className="py-2">{ratio(row.made, row.attempts)}</td>
                    <td className="py-2 font-semibold">{percent(row.pct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="stat-card rounded-xl px-4 py-10 text-center" data-testid="shot-empty">
          <p className="font-semibold">No shot locations in {one ? 'this game' : 'these games'}.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Locations are saved when you tap the court in Live Stats. Games logged another way keep their shooting totals above, without a chart.
          </p>
        </div>
      )}

      <div>
        <h3 className="font-semibold">Trend by game</h3>
        <div className="my-3 flex flex-wrap gap-2" role="group" aria-label="Trend to show">
          {metrics.map(([id, name]) => (
            <button key={id} type="button" className={pill} aria-pressed={metric === id} onClick={() => set('trend', id, 'fg')}>{name}</button>
          ))}
        </div>
        <div className="overflow-x-auto pb-2">
          <div className="flex items-end gap-2" style={{ minWidth: bars.length * 64 }} data-testid="shot-trend">
            {bars.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={one?.id === b.id}
                aria-label={`${day(b.date)} vs ${b.opponent}: ${metric === 'located' ? plural(b.located, 'located shot') : `${percent(b.value)} (${ratio(b.made, b.attempts)})`}. Show this game`}
                onClick={() => set('game', one?.id === b.id ? '' : b.id, '')}
                className="flex w-14 shrink-0 flex-col items-center rounded-md p-1 text-xs hover:bg-secondary aria-pressed:bg-primary/10"
              >
                <b>{metric === 'located' ? b.located : percent(b.value)}</b>
                <span className="flex h-24 w-full items-end">
                  <i className="block w-full rounded-t bg-primary" style={{ height: `${Math.round(((b.value ?? 0) * 100) / peak)}%` }} />
                </span>
                <small className="text-muted-foreground">{metric === 'located' ? '' : ratio(b.made, b.attempts)}</small>
                <small className="text-muted-foreground">{day(b.date)}</small>
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Oldest to newest. Percentages use every attempt in the game; a dash means no attempts. Tap a game to see only its shots.
        </p>
      </div>
    </section>
  );
}
