import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {test,expect} from "vitest";
const raw=readFileSync("src/features/courtside/scorebook.js.txt","utf8");
const start=raw.indexOf("function timeoutCounts(");
const end=raw.indexOf("function logTimeout(",start);
const count=runInNewContext(raw.slice(start,end)+"; timeoutCounts");
test("timeouts count per team and period without an allowance or reset",()=>{
 const events=[...Array.from({length:7},()=>({k:"TIMEOUT",q:1,side:"home"})),{k:"TIMEOUT",q:2,side:"away"},{k:"TIMEOUT",q:5,side:"home"},{k:"TO",q:5,side:"home"}];
 expect(count({events,period:1},"home")).toEqual({total:8,period:7});
 expect(count({events,period:4},"home")).toEqual({total:8,period:0});
 expect(count({events,period:5},"home")).toEqual({total:8,period:1});
 expect(count({events,period:5},"away")).toEqual({total:1,period:0});
});
