import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { expect, test } from "vitest";

const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");
function scorer() {
  const dom = new JSDOM('<main><div class="word"><i></i></div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously" });
  dom.window.eval(source + `
    pipe={postMessage:()=>{}};
    db={teams:[{id:'t',name:'Owls',players:[{id:'a',num:'12',name:'Player'}]}],games:[{id:'g',tid:'t',opp:'Lions',period:1,op:0,done:false,players:[{id:'a',num:'12',name:'Player'}],events:[]}]};
    tid='t';gid='g';tab='Live game';render();
    window.book=()=>JSON.parse(JSON.stringify(game()));
    window.change=selectPeriod;
    window.enter=k=>record(k);
    window.finish=finishGame;
    window.draft=()=>{pending={x:100,y:100};};
    window.hasDraft=()=>pending!==null;
    window.readOnly=()=>{reader=true;};
  `);
  return dom;
}
test("each quarter can be selected directly and new stats use that quarter", () => {
  const dom = scorer();
  try {
    for (const q of [4, 2, 3, 1]) {
      dom.window.eval(`change(${q});enter('BLK')`);
      expect(dom.window.eval("book().period")).toBe(q);
      expect(dom.window.eval("book().events.at(-1).q")).toBe(q);
    }
    expect(dom.window.eval("book().events.map(e=>e.q)")).toEqual([4, 2, 3, 1]);
  } finally { dom.window.close(); }
});
test("quarter switches clear an unrecorded shot without changing saved attempts", () => {
  const dom = scorer();
  try {
    dom.window.eval("enter('AST');draft();change(2)");
    expect(dom.window.eval("hasDraft()")).toBe(false);
    expect(dom.window.eval("book().events.map(e=>[e.k,e.q])")).toEqual([["AST", 1]]);
  } finally { dom.window.close(); }
});
test("canceling End game keeps the game live", () => {
  const dom = scorer();
  try {
    dom.window.confirm = () => false;
    dom.window.eval("finish();enter('BLK')");
    expect(dom.window.eval("book().done")).toBe(false);
    expect(dom.window.eval("book().events.length")).toBe(1);
  } finally { dom.window.close(); }
});
test("confirmed End game blocks recording and quarter changes until reopened", () => {
  const dom = scorer();
  try {
    dom.window.confirm = () => true;
    dom.window.eval("enter('AST');finish();change(3);enter('BLK')");
    expect(dom.window.eval("book().done")).toBe(true);
    expect(dom.window.eval("book().period")).toBe(1);
    expect(dom.window.eval("book().events.map(e=>e.k)")).toEqual(["AST"]);
    dom.window.eval("finish();change(3);enter('BLK')");
    expect(dom.window.eval("book().done")).toBe(false);
    expect(dom.window.eval("book().events.at(-1).q")).toBe(3);
  } finally { dom.window.close(); }
});
test("overtime records in the selected overtime period", () => {
  const dom = scorer();
  try {
    dom.window.eval("change(5);enter('BLK');change(4);change(6);enter('AST')");
    expect(dom.window.eval("book().events.map(e=>e.q)")).toEqual([5, 6]);
  } finally { dom.window.close(); }
});
test("read-only viewers cannot change periods or end games", () => {
  const dom = scorer();
  try {
    dom.window.confirm = () => true;
    dom.window.eval("readOnly();change(2);finish()");
    expect(dom.window.eval("book().period")).toBe(1);
    expect(dom.window.eval("book().done")).toBe(false);
  } finally { dom.window.close(); }
});