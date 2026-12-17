// Turns one finished spoken phrase into stat calls for My Game's one-player
// live scorer. It never guesses: a call counts only when the phrase says it
// plainly; anything negated, hedged, about someone else or unclear comes back
// for review instead, and no shot location is ever made up from words.

export type VoiceStat =
  | 'fgMade' | 'fgAttempted' | 'threePtMade' | 'threePtAttempted' | 'ftMade' | 'ftAttempted'
  | 'offensiveRebounds' | 'defensiveRebounds' | 'assists' | 'steals' | 'blocks' | 'turnovers' | 'fouls';

/** The same labels the buttons record, so a spoken call reads like a tapped one. */
export const VOICE_LABELS: Record<VoiceStat, string> = {
  fgMade: '2PT Made', fgAttempted: '2PT Miss', threePtMade: '3PT Made', threePtAttempted: '3PT Miss',
  ftMade: 'FT Made', ftAttempted: 'FT Miss',
  offensiveRebounds: 'Off. Rebound', defensiveRebounds: 'Def. Rebound',
  assists: 'Assist', steals: 'Steal', blocks: 'Block', turnovers: 'Turnover', fouls: 'Personal Foul',
};

export type ReviewReason = 'unclear' | 'changed' | 'other-player' | 'unknown';
export interface VoiceReview { reason: ReviewReason; options: VoiceStat[] }
export interface ParsedCall { events: VoiceStat[]; reviews: VoiceReview[] }

const NUMBERS: Record<string, string> = { one: '1', two: '2', three: '3', threes: '3', twos: '2' };

export function normalize(text: string): string {
  return ` ${String(text ?? '').toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => NUMBERS[w] ?? w)
    .join(' ')} `
    .replace(/ no good /g, ' missed ')
    .replace(/ air ball /g, ' airball ')
    .replace(/ lay up /g, ' layup ')
    .replace(/ put back /g, ' putback ')
    .replace(/ free throws /g, ' free throw ')
    .replace(/ foul shots? /g, ' free throw ')
    .replace(/ (at|from) the (foul |free throw )?line /g, ' free throw ')
    .replace(/ blocking foul /g, ' foul ')
    .replace(/ (left|right|low|high) block /g, ' $1 post ')
    .replace(/ +/g, ' ');
}

// Said anywhere, these mean the phrase is a correction, a denial or a guess: nothing is counted from it.
const CHANGED = /\b(no|not|nope|didnt|doesnt|dont|wasnt|isnt|never|cancel|scratch|undo|wait|actually|sorry|i mean|maybe|might|almost|nearly|should|would|could|if|think|probably|or|tried|try|tries|trying|wants|going for|looking|will|gonna|about to|attempt|attempts)\b/;
// Said anywhere, these point at somebody other than the player being scored.
const OTHERS = /\b(teammates?|opponents?|other (team|guy|player|kid)|the other|they|their|theyre|someone|somebody|defender|number \d+|got fouled|was fouled|gets fouled|drew (a|the) foul|draws (a|the) foul|and 1|assisted|got blocked|was blocked|gets blocked|blocked by|stolen|got stripped|by)\b/;

const SPLIT_VERBS = /\b(made|makes|make|hit|hits|missed|misses|miss|got|gets|grabbed|grabs|scored|scores|drained|drains|knocked|knocks|sank|sinks|buried|bricked|airballed|stole|blocked|fouled|turned|turns|dunked|pulled|pulls|dished|dishes)\b/g;

const MADE = /\b(made|makes|make|hit|hits|scored|scores|drained|drains|knocked down|knocks down|sank|sinks|buried|bucket|buckets|swish|splash|cash|count it|dunk|dunks|dunked)\b/;
const MISSED = /\b(missed|misses|miss|bricked|brick|airball|airballed|rimmed out|off the mark)\b/;
const THREE = /\b(3|3s|triple|trey|from deep|downtown|beyond the arc)\b/;
const TWO = /\b(2|layup|layups|dunk|dunks|dunked|putback|floater|tip in|hook shot|in the paint|mid range|midrange)\b/;
const SHOT = /\b(shot|shots|jumper|jump shot|pointer|basket|bucket|buckets|swish|splash|field goal|it)\b/;
const FT = /\bfree throw\b/;
const REBOUND = /\b(rebound|rebounds|board|boards)\b/;
const OFFENSIVE = /\b(offensive|own|o board)\b/;
const DEFENSIVE = /\b(defensive|d board)\b/;
const ASSIST = /\b(assist|assists|assisted|dime|dimes|dished|dishes)\b/;
const STEAL = /\b(steal|steals|stole|swiped)\b/;
const BLOCK = /\b(block|blocks|blocked|swat|swatted|rejected|rejection)\b/;
const TURNOVER = /\b(turnover|turnovers|turned it over|turns it over|travel|travels|traveled|travelled|traveling|travelling|double dribble|lost the ball)\b/;
const FOUL = /\b(foul|fouls|fouled)\b/;
const COUNT = /\b(\d+|both) (?=(more |straight |offensive |defensive |personal )?(rebounds|boards|assists|dimes|steals|blocks|turnovers|fouls)\b)/g;
const SEVERAL = /\b(\d+|both|couple|few|several) (more |straight |offensive |defensive |personal )?(rebounds|boards|assists|dimes|steals|blocks|turnovers|fouls|shots|buckets|layups|3s|2s)\b/;

// Words that carry no call and name nobody: a phrase made only of these (and the player's name) is just chatter around a call.
const FILLER = new Set(('a an the he she i you we it that this and then just also again another his her my our your own ball nice great good ok okay yes yeah yep so now with on off in at from for of up down is was has had gets got get him hers its to out over back there here way one more big huge tough easy clean quick quickly wide open ' +
  'left right top corner wing elbow key baseline paint lane block side middle center arc line rim glass post high low short long deep range mid break fast transition pass shot play score basket hoop court for ' +
  'first second half time').split(' '));

interface Segment { text: string; events: VoiceStat[]; options: VoiceStat[]; empty: boolean; outcomeOnly: boolean; shotOnly: boolean }

function shotCall(pts: 2 | 3 | null, made: boolean | null): { events: VoiceStat[]; options: VoiceStat[] } {
  const of = (p: 2 | 3, m: boolean): VoiceStat => (p === 3 ? (m ? 'threePtMade' : 'threePtAttempted') : (m ? 'fgMade' : 'fgAttempted'));
  if (pts && made !== null) return { events: [of(pts, made)], options: [] };
  const options: VoiceStat[] = [];
  for (const p of pts ? [pts] : [2, 3] as const) for (const m of made === null ? [true, false] : [made]) options.push(of(p, m));
  return { events: [], options };
}

function readSegment(text: string): Segment {
  const t = ` ${text} `;
  const ft = FT.test(t);
  // "2 rebounds" is a count, not a two-point shot.
  const noCounts = t.replace(COUNT, ' ');
  const three = THREE.test(noCounts), two = TWO.test(noCounts);
  // "good" only means a make when it is said about a shot ("the three is good"), never on its own ("good defense").
  const made = MADE.test(t) || (/\bgood\b/.test(t) && (ft || three || two || /\b(shot|jumper|jump shot|pointer|basket|field goal)\b/.test(t)));
  const missed = MISSED.test(t);
  const outcome = made === missed ? null : made;
  const pts: 2 | 3 | null = three === two ? null : three ? 3 : 2;
  const families: { events: VoiceStat[]; options: VoiceStat[] }[] = [];

  if (ft) {
    if (made && missed) families.push({ events: [], options: ['ftMade', 'ftAttempted'] });
    else if (/\b(1 (of|for|out of) 2|split)\b/.test(t)) families.push({ events: ['ftMade', 'ftAttempted'], options: [] });
    else if (outcome === null) families.push({ events: [], options: ['ftMade', 'ftAttempted'] });
    else {
      const one: VoiceStat = outcome ? 'ftMade' : 'ftAttempted';
      families.push({ events: /\b(both|2)\b/.test(t) ? [one, one] : [one], options: [] });
    }
  } else if (three || two || made || missed || /\b(shot|shots|jumper|jump shot|pointer|field goal)\b/.test(t)) {
    families.push(shotCall(three && two ? null : pts, made && missed ? null : outcome));
  }
  if (REBOUND.test(t)) {
    const off = OFFENSIVE.test(t), def = DEFENSIVE.test(t);
    families.push(off === def ? { events: [], options: ['offensiveRebounds', 'defensiveRebounds'] }
      : { events: [off ? 'offensiveRebounds' : 'defensiveRebounds'], options: [] });
  }
  if (ASSIST.test(t)) families.push({ events: ['assists'], options: [] });
  if (STEAL.test(t)) families.push({ events: ['steals'], options: [] });
  if (TURNOVER.test(t)) families.push({ events: ['turnovers'], options: [] });
  if (!ft && FOUL.test(t)) families.push({ events: ['fouls'], options: [] });
  else if (BLOCK.test(t)) families.push({ events: ['blocks'], options: [] });

  const hasShotWord = ft || three || two || SHOT.test(t);
  const base = {
    text,
    empty: families.length === 0,
    outcomeOnly: families.length === 1 && !hasShotWord && (made || missed) && !REBOUND.test(t),
    shotOnly: families.length === 1 && hasShotWord && !made && !missed,
  };
  // One clear call, and only one, counts. Two calls squeezed into one breath without a clear break, or several of a thing, are offered for review.
  if (families.length === 1 && families[0].events.length && !SEVERAL.test(t)) return { ...base, events: families[0].events, options: [] };
  return { ...base, events: [], options: families.flatMap((f) => [...f.events, ...f.options]).filter((v, i, all) => all.indexOf(v) === i) };
}

/**
 * Reads one finished phrase. `playerName` lets the scorer say the player's
 * own name; any other unfamiliar word in front of a call is treated as
 * possibly another player and held for review.
 */
export function parseCall(transcript: string, playerName = ''): ParsedCall {
  const text = normalize(transcript);
  if (!text.trim()) return { events: [], reviews: [] };
  const names = new Set(normalize(playerName).trim().split(' ').filter(Boolean));

  const parts = text
    .replace(SPLIT_VERBS, ' | $1')
    .split(/\||\band then\b|\bthen\b|\band\b|\bbut\b/)
    .map((s) => s.trim())
    .filter(Boolean);

  // "three pointer | made" and "free throw | good" are one call said noun first.
  const segments: Segment[] = [];
  for (const part of parts) {
    const seg = readSegment(part);
    const prev = segments[segments.length - 1];
    if (prev && prev.shotOnly && seg.outcomeOnly) segments[segments.length - 1] = readSegment(`${prev.text} ${part}`);
    else segments.push(seg);
  }

  const calls = segments.filter((s) => !s.empty);
  const options = calls.flatMap((s) => [...s.events, ...s.options]).filter((v, i, all) => all.indexOf(v) === i);
  if (!calls.length) return { events: [], reviews: [{ reason: 'unknown', options: [] }] };
  if (CHANGED.test(text)) return { events: [], reviews: [{ reason: 'changed', options }] };
  const stranger = segments.some((s) => s.empty && s.text.split(' ').some((w) => !FILLER.has(w) && !names.has(w)));
  if (OTHERS.test(text) || stranger) return { events: [], reviews: [{ reason: 'other-player', options }] };

  return {
    events: calls.flatMap((s) => s.events),
    reviews: calls.filter((s) => !s.events.length).map((s) => ({ reason: 'unclear' as const, options: s.options })),
  };
}

export const REVIEW_TEXT: Record<ReviewReason, string> = {
  unclear: 'Not sure which stat that was',
  changed: 'Sounded like a correction or a maybe',
  'other-player': 'May have been about another player',
  unknown: "Didn't catch a stat",
};
