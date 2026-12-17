import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

const raw = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
const source = raw.slice(raw.indexOf("function zone("), raw.indexOf("function tap("));
const events = [
  { k: "shot", p: "a", q: 1, x: 100, y: 300, m: true },
  { k: "shot", p: "a", q: 2, x: 200, y: 100, m: false },
  { k: "shot", p: "b", q: 2, x: 300, y: 100, m: true },
  { k: "shot", p: "a", q: 5, x: 400, y: 300, m: true },
];
function chart(p = "a", period = 2, currentPlayer = true, filter = "all", mode = "dots") {
  const court = runInNewContext(source + "; court", {
    pid: p, game: () => ({ period }), pending: null, filter, mode,
  });
  return court(events, currentPlayer, currentPlayer);
}

test("live chart shows only the highlighted player's makes and misses in the current quarter", () => {
  expect(chart("a", 1)).toContain('cx="100" cy="300" r="6"');
  const html = chart();
  expect(html).toContain('d="M195 95l10 10m0 -10l-10 10"');
  expect(html).not.toContain('cx="100" cy="300" r="6"');
  expect(html).not.toContain('cx="300" cy="100" r="6"');
  expect(html).not.toContain('cx="400" cy="300" r="6"');
});
test("switching players switches the live shot results", () => {
  expect(chart("b")).toContain('cx="300" cy="100" r="6"');
  expect(chart("b")).not.toContain('d="M195 95l10 10m0 -10l-10 10"');
});
test("period changes include overtime and show no shots when none were recorded", () => {
  expect(chart("a", 5)).toContain('cx="400" cy="300" r="6"');
  expect(chart("a", 3)).not.toContain('r="6"');
  expect(chart("a", 3)).not.toContain('stroke="#ff7077"');
});
test("live charts ignore review filters and apply player-period scope to zone totals", () => {
  expect(chart("a", 2, true, "b")).toContain('d="M195 95l10 10m0 -10l-10 10"');
  const html = chart("a", 2, true, "all", "zones");
  expect(html).toContain("0/1 0%");
  expect(html).not.toContain("1/1 100%");
});
test("game review stays cumulative with team and player filters", () => {
  const team = chart("a", 2, false);
  expect(team).toContain('cx="100" cy="300" r="6"');
  expect(team).toContain('cx="300" cy="100" r="6"');
  expect(team).toContain('cx="400" cy="300" r="6"');
  const player = chart("a", 2, false, "a");
  expect(player).toContain('cx="100" cy="300" r="6"');
  expect(player).toContain('cx="400" cy="300" r="6"');
  expect(player).not.toContain('cx="300" cy="100" r="6"');
});