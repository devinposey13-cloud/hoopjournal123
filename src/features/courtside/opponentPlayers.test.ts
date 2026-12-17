import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { expect, test } from "vitest";
import { buildPaperBook } from "./paperBook";

const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
// Two accidental opponent entries: v1 (#12) has a made two and a foul, v2 (#21) has nothing.
const game = {
  id: "g", tid: "t", opp: "Lions", period: 1, op: 2, done: false,
  players: [{ id: "a", num: "4", name: "Player" }],
  visitors: [{ id: "u", num: "?", name: "Unassigned" }, { id: "v1", num: "12", name: "Visitor" }, { id: "v2", num: "21", name: "Visitor" }, { id: "v3", num: "0", name: "Visitor" }],
  awayFive: ["v1", "v2", "v3"], homeFive: ["a"],
  events: [
    { id: "e1", k: "opp", p: null, q: 1, d: 2, detail: { id: "d1", k: "shot", p: "v1", q: 1, v: 2, m: true, x: 10, y: 10 } },
    { id: "e2", k: "opp", p: null, q: 1, d: 0, detail: { id: "d2", k: "PF", p: "v1", q: 1 } },
    { id: "e3", k: "AST", p: "a", q: 1 },
  ],
};
function scorer(opts = "") {
  const dom = new JSDOM('<main><div class="word"><i></i></div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously" });
  const w = dom.window as unknown as { confirm: () => boolean; saves: number; eval: (code: string) => unknown };
  w.confirm = () => true;
  w.eval(source + `
    window.saves=0; pipe={postMessage:m=>{if(m.type==='save')window.saves++;}};
    db={teams:[{id:'t',name:'Owls',players:[{id:'a',num:'4',name:'Player'}]}],games:[${JSON.stringify(game)}]};
    tid='t';gid='g';tab='Live game';away=true;${opts}render();showPanel('roster');
    window.book=()=>JSON.parse(JSON.stringify(game()));
    window.renumber=(id,num)=>{editVisitor(id);document.getElementById('visitor-num').value=num;renumberVisitor(id);};
    window.remove=removeVisitor;
    window.pick=id=>{selected[1]=id;};
    window.current=()=>{render();return pid;};
    window.add=nums=>{showPanel('subs');document.getElementById('jerseys').value=nums;jerseys();};
  `);
  const run = <T,>(code: string) => w.eval(code) as T;
  const text = () => dom.window.document.querySelector(".sheet")?.textContent ?? "";
  return { dom, w, run, text };
}
const untouched = (b: typeof game) => { expect(b.events).toEqual(game.events); expect(b.op).toBe(2); expect(b.players).toEqual(game.players); };

test("renumbering keeps the player's identity, plays, fouls and score", () => {
  const f = scorer(); try {
    f.run("renumber('v1','15')");
    const b = f.run<typeof game>("book()");
    expect(b.visitors.find(p => p.id === "v1")).toEqual({ id: "v1", num: "15", name: "Visitor" });
    untouched(b);
    expect(b.awayFive).toEqual(game.awayFive);
    expect(f.w.saves).toBe(1);
    expect(f.text()).toContain("#12 is now #15. 2 recorded plays stayed with this player.");
    const row = buildPaperBook({ team: "Owls", opponent: "Lions", opponentScore: b.op, players: b.players, visitors: b.visitors, events: b.events });
    expect(JSON.stringify(row)).not.toContain('"num":"12"');
  } finally { f.dom.window.close(); }
});
test("a duplicate opponent number is rejected without merging or saving", () => {
  const f = scorer(); try {
    f.run("renumber('v2','12')");
    expect(f.run("book()")).toEqual(game);
    expect(f.w.saves).toBe(0);
    expect(f.dom.window.document.getElementById("visitor-error")?.textContent).toContain("#12 is already an opponent player");
  } finally { f.dom.window.close(); }
});
test("jersey rules match adding: 1 to 3 digits, with 0 and 00 as different numbers", () => {
  const f = scorer(); try {
    for (const bad of ["", "12a", "1234", "?", "-1"]) f.run(`renumber('v2','${bad}')`);
    expect(f.run("book()")).toEqual(game);
    f.run("renumber('v2','00')");
    expect(f.run<typeof game>("book()").visitors.map(p => p.num)).toEqual(["?", "12", "00", "0"]);
    f.run("renumber('v2','0')");
    expect(f.run<typeof game>("book()").visitors.find(p => p.id === "v2")?.num).toBe("00");
  } finally { f.dom.window.close(); }
});
test("an unused entry is removed, its selection cleared and its number reusable", () => {
  const f = scorer(); try {
    f.run("pick('v2')");
    f.w.confirm = () => false;
    f.run("remove('v2')"); expect(f.run("book()")).toEqual(game);
    f.w.confirm = () => true;
    f.run("remove('v2')");
    const b = f.run<typeof game>("book()");
    expect(b.visitors.map(p => p.id)).toEqual(["u", "v1", "v3"]);
    expect(b.awayFive).toEqual(["v1", "v3"]);
    untouched(b);
    expect(f.run("current()")).toBe("v1");
    f.run("add('21')");
    const again = f.run<typeof game>("book()").visitors.filter(p => p.num === "21");
    expect(again).toHaveLength(1);
    expect(again[0].id).not.toBe("v2");
  } finally { f.dom.window.close(); }
});
test("a player with recorded plays is never removed, and the safe path is explained", () => {
  const f = scorer(); try {
    f.run("remove('v1')");
    expect(f.run("book()")).toEqual(game);
    expect(f.w.saves).toBe(0);
    expect(f.text()).toContain("#12 has 2 recorded plays, so it can’t be removed");
    expect(f.text()).toContain("Change jersey number");
  } finally { f.dom.window.close(); }
});
test("the unassigned placeholder, home players, finalized games and viewers cannot be edited", () => {
  let f = scorer(); try {
    f.run("remove('u');remove('a');editVisitor('u');editVisitor('a')");
    expect(f.dom.window.document.getElementById("visitor-num")).toBeNull();
    expect(f.run("book()")).toEqual(game);
  } finally { f.dom.window.close(); }
  for (const lock of ["game().done=true;", "reader=true;"]) {
    f = scorer(lock); try {
      f.run("remove('v2');renumberVisitor('v2')");
      expect(f.run<typeof game>("book()").visitors).toEqual(game.visitors);
    } finally { f.dom.window.close(); }
  }
});
test("Edit players appears only on the opponent side", () => {
  const f = scorer(); try {
    const has = () => !!f.dom.window.document.querySelector(".edit-players");
    f.run("flip(true)"); expect(has()).toBe(true);
    f.run("flip(false)"); expect(has()).toBe(false);
  } finally { f.dom.window.close(); }
});
