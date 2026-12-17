import { describe, it, expect } from "vitest";
import {buildPaperBook,createPaperBookPdf,type PaperBookGame} from "./paperBook";
const game:PaperBookGame={
  team:"Falcons",opponent:"Knights",done:true,period:5,opponentScore:7,date:"2026-12-16",
  players:[{id:"1",num:"02",name:"Sample Guard"}],
  visitors:[{id:"a",num:"34",name:"Sample Forward"}],
  events:[
    {k:"shot",p:"1",q:1,m:true,v:3},{k:"shot",p:"1",q:1,m:false,v:2},
    {k:"FT-",p:"1",q:2},{k:"FT+",p:"1",q:2},{k:"PF",p:"1",q:2},
    {k:"opp",q:3,d:2,detail:{k:"shot",p:"a",m:true,v:2}},{k:"opp",q:3,d:3},
    {k:"opp",q:3,d:-1},{k:"opp",q:5,d:3},
  ],
};
describe("traditional scorebook",()=>{
  it("reconciles periods and distinguishes missing opponent detail",()=>{
    const b=buildPaperBook(game);
    expect(b.periods).toEqual(["Q1","Q2","Q3","Q4","OT1"]);
    expect(b.home.scores).toEqual([3,1,0,0,0]);
    expect(b.home.fouls).toEqual([0,1,0,0,0]);
    expect(b.home.rows[0]).toMatchObject({num:"02",pts:4,ftm:1,fta:2,pf:1,cells:[["3"],["ft-missed","ft-made"],[],[],[]]});
    expect(b.away.scores).toEqual([0,0,4,0,3]);
    expect(b.running.home).toEqual([1,2,3,4]);
    expect(b.running.away).toEqual([1,2,3,4,5,6,7]);
    expect(b.away.rows[0].pts).toBe(2);
    expect(b.away.adjustments).toHaveLength(1);
    expect(b.official).toBe(7);
  });
  it("uses a separate unallocated field for unlogged scoreboard points",()=>{
    const b=buildPaperBook({...game,opponentScore:10,events:[]});
    expect(b.official).toBe(10);
    expect(b.away.scores.every(n=>n===0)).toBe(true);
    expect(b.reconcile).toBe(10);
    expect(b.running.away).toHaveLength(10);
  });
  it("renders both teams to a landscape PDF and paginates big rosters",async()=>{
    const pdf=await createPaperBookPdf({...game,players:Array.from({length:40},(_,i)=>({id:"p"+i,num:String(i),name:"Fictional Player "+i}))});
    expect(pdf.getNumberOfPages()).toBeGreaterThan(2);
    expect(pdf.internal.pageSize.getWidth()).toBeGreaterThan(pdf.internal.pageSize.getHeight());
    expect(pdf.output().startsWith("%PDF")).toBe(true);
  });
});

it("keeps team timeouts separate from scoring and lists them by quarter",()=>{
  const b=buildPaperBook({...game,events:[...game.events!,{k:"TIMEOUT",q:2,side:"home"},{k:"TIMEOUT",q:5,side:"away"}]});
  expect(b.timeoutsTracked).toBe(true);
  expect(b.home.score).toBe(4);
  expect(b.home.timeouts[1]).toBe(1);
  expect(b.away.timeouts[4]).toBe(1);
  expect(buildPaperBook(game).timeoutsTracked).toBe(false);
});

it("marks every point through a 52–40 final, including multi-point baskets and corrections",()=>{
  const events = [ ...Array.from({length:18},()=>({k:"shot",p:"1",q:1,m:true,v:3})), ...Array.from({length:14},()=>({k:"opp",q:2,d:3})), {k:"opp",q:3,d:-2} ];
  events.splice(0,1,{k:"FT+",p:"1",q:1,m:true,v:1});
  const book=buildPaperBook({...game,opponentScore:40,events});
  expect(book.running.home).toEqual(Array.from({length:52},(_,i)=>i+1));
  expect(book.running.away).toEqual(Array.from({length:40},(_,i)=>i+1));
});
