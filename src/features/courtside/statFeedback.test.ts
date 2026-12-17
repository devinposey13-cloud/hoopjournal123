import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { expect, test } from "vitest";

const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
function scorer(away = false, done = false) {
  const dom = new JSDOM('<main><div class="word"><i></i></div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously" });
  dom.window.eval(source + `
    pipe = {postMessage: () => {}};
    db = {teams:[{id:'t',name:'Owls',players:[{id:'a',num:'12',name:'Player'}]}],games:[{id:'g',tid:'t',opp:'Lions',period:1,op:0,done:${done},players:[{id:'a',num:'12',name:'Player'}],visitors:[{id:'v',num:'3',name:'Visitor'}],events:[]}]};
    tid='t'; gid='g'; tab='Live game'; away=${away}; render();
    window.enter = k => record(k);
    window.book = () => JSON.parse(JSON.stringify(game()));
  `);
  const w = dom.window as unknown as { enter: (k: string) => void; book: () => { op: number; events: Array<{ k: string; p: string; detail?: { k: string; p: string } }> } };
  return { dom, w };
}
test("animated feedback preserves one block per tap, including repeated taps", () => {
  const { dom, w } = scorer();
  try {
    w.enter("BLK"); w.enter("BLK"); w.enter("AST");
    expect(w.book().events.map(e => [e.k, e.p])).toEqual([["BLK", "a"], ["BLK", "a"], ["AST", "a"]]);
    expect(w.book().op).toBe(0);
  } finally { dom.window.close(); }
});
test("opponent feedback keeps the recorded stat on the opponent", () => {
  const { dom, w } = scorer(true);
  try {
    w.enter("BLK"); w.enter("FT+");
    expect(w.book().events.map(e => [e.k, e.detail?.k, e.detail?.p])).toEqual([["opp", "BLK", "v"], ["opp", "FT+", "v"]]);
    expect(w.book().op).toBe(1);
  } finally { dom.window.close(); }
});
test("finalized games do not record button presses", () => {
  const { dom, w } = scorer(false, true);
  try {
    w.enter("BLK");
    expect(w.book().events).toEqual([]);
  } finally { dom.window.close(); }
});