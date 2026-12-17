// Review rules for a roster read from a photo. Nothing here guesses: a line the
// reader was unsure of stays flagged until a person edits it, and only rows the
// coach ticks, with a valid name and number that clash with nobody, are added.
export type Player = { name: string; num: string };
export type Row = Player & { key: number; unclear: boolean; include: boolean };
export type Checked = Row & { errors: string[]; warnings: string[] };

export const NAME_MAX = 60;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const validNum = (n: string) => /^\d{1,3}$/.test(n.trim());

/** What the reader returned, as rows to review. A row starts ticked only when nothing about it is in doubt. */
export function toRows(found: Array<{ name?: string; number?: string; unclear?: boolean }>, existing: Player[]): Row[] {
  const rows = found.slice(0, 100).map((p, key) => ({
    key,
    name: (p.name ?? "").trim().slice(0, NAME_MAX),
    num: (p.number ?? "").trim(),
    unclear: !!p.unclear || !(p.name ?? "").trim() || !validNum(p.number ?? ""),
    include: false,
  }));
  return check(rows, existing).map(({ errors, warnings, ...row }) => ({ ...row, include: !errors.length && !warnings.length }));
}

/** Problems per row. Errors block adding the row; warnings need the coach's tick. */
export function check(rows: Row[], existing: Player[]): Checked[] {
  return rows.map((row) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const name = row.name.trim();
    const num = row.num.trim();
    const others = rows.filter((r) => r.key !== row.key);
    if (row.unclear) warnings.push("Couldn’t read this line clearly. Check it against the photo.");
    if (!name) errors.push("Enter the player’s name.");
    else if (name.length > NAME_MAX) errors.push(`Keep the name to ${NAME_MAX} characters.`);
    if (!validNum(num)) errors.push("Enter a jersey number (up to 3 digits).");
    else {
      if (existing.some((p) => String(p.num).trim() === num)) errors.push(`#${num} is already on this roster.`);
      if (others.some((r) => r.num.trim() === num)) errors.push(`#${num} appears on more than one line.`);
    }
    if (name) {
      if (existing.some((p) => same(p.name, name))) warnings.push(`${name} is already on this roster.`);
      if (others.some((r) => same(r.name, name))) warnings.push("This name appears on more than one line.");
    }
    return { ...row, errors, warnings };
  });
}

/** The rows that will be added: ticked and free of errors. Existing players are never changed. */
export function confirmed(rows: Row[], existing: Player[]): Player[] {
  return check(rows, existing)
    .filter((r) => r.include && !r.errors.length)
    .map((r) => ({ name: r.name.trim(), num: r.num.trim() }));
}
