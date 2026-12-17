import type { jsPDF } from "jspdf";

type Player = { id: string; name: string; num: string };
type Play = {
  k?: string; q?: number; p?: string | null; m?: boolean; v?: number;
  d?: number; detail?: Play; side?: "home" | "away";
};
export type PaperBookGame = {
  team: string; opponent: string; date?: string; period?: number; done?: boolean;
  opponentScore?: number; timeoutTracking?: boolean; players?: Player[]; visitors?: Player[]; events?: Play[];
};
type ScoringMark = "2" | "3" | "ft-made" | "ft-missed";
type Row = Player & { cells: ScoringMark[][]; pf: number; twos: number; threes: number; ftm: number; fta: number; pts: number };
type Side = { name: string; rows: Row[]; scores: number[]; fouls: number[]; score: number; unknown: number; adjustments: string[]; timeouts: number[] };
const safeText = (value: unknown, limit = 90) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, limit) : "";
const integer = (v: unknown, min: number, max: number, fallback = 0) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback;
const periodName = (q: number) => q <= 4 ? `Q${q}` : `OT${q - 4}`;

export function buildPaperBook(data: PaperBookGame) {
  if (!data || typeof data !== "object") throw new Error("No game selected.");
  const events = (Array.isArray(data.events) ? data.events : []).slice(0, 6000).filter(e => e && typeof e === "object");
  const periodCount = Math.max(4, integer(data.period, 1, 16), ...events.map(e => integer(e.q ?? e.detail?.q, 1, 16)));
  const newRow = (p: Player): Row => ({...p, cells: Array.from({length:periodCount},()=>[]),pf:0,twos:0,threes:0,ftm:0,fta:0,pts:0});
  function side(name: unknown, list: Player[] | undefined, fallback: string): Side {
    const rows: Row[] = [];
    for (const p of (Array.isArray(list)?list:[]).slice(0, 80)) {
      const id = safeText(p?.id, 110);
      if(id && !rows.some(row=>row.id===id)) rows.push(newRow({id,name:safeText(p.name)||"Unidentified",num:safeText(p.num,12)||"?"}));
    }
    return {name:safeText(name)||fallback,rows,scores:Array(periodCount).fill(0),fouls:Array(periodCount).fill(0),score:0,unknown:0,adjustments:[],timeouts:Array(periodCount).fill(0)};
  }
  const home=side(data.team,data.players,"Your team"),away=side(data.opponent,data.visitors,"Opponent");
  function playerPlay(s: Side, e: Play, q: number) {
    let pts=0, symbol: ScoringMark | undefined;
    if(e.k==="shot" && e.m===true && (e.v===2 || e.v===3)) {pts=e.v;symbol=e.v===2?"2":"3";}
    else if(e.k==="FT+") {pts=1;symbol="ft-made";}
    else if(e.k==="FT-") symbol="ft-missed";
    if(e.k==="PF")s.fouls[q-1]++;
    if(!symbol && e.k!=="PF") return pts;
    const id=safeText(e.p,110) || "(unknown)";
    let row=s.rows.find(p=>p.id===id);
    if(!row){row=newRow({id,name:"Unidentified",num:"?"});s.rows.push(row);}
    row.pts+=pts;
    if(symbol)row.cells[q-1].push(symbol);
    if(e.k==="PF")row.pf++;
    if(symbol==="2")row.twos++;
    if(symbol==="3")row.threes++;
    if(symbol==="ft-made")row.ftm++;
    if(symbol==="ft-made"||symbol==="ft-missed")row.fta++;
    return pts;
  }
  function score(s: Side,q:number,pts:number){
    if(!pts)return;
    s.scores[q-1]+=pts;
    s.score+=pts;
    if(pts<0) {
      s.adjustments.push(`${periodName(q)}: ${pts} (running score ${s.score})`);
    }
  }
  for(const e of events){
    const q=integer(e.q ?? e.detail?.q,1,periodCount,1);
    if(e.k==="TIMEOUT"){
      if(e.side==="home"||e.side==="away")(e.side==="home"?home:away).timeouts[q-1]++;
      continue;
    }
    if(e.k!=="opp"){score(home,q,playerPlay(home,e,q));continue;}
    const shotPoints=e.detail && typeof e.detail==="object"?playerPlay(away,e.detail,q):0;
    const n=integer(e.d,-999,999,shotPoints);
    if(n>0 && n!==shotPoints)away.unknown+=n;
    score(away,q,n);
  }
  const official=integer(data.opponentScore,0,999,away.score);
  const reconcile=official-away.score;
  const runningCells=(total:number)=>Array.from({length:Math.max(0,total)},(_,i)=>i+1);
  return {running:{home:runningCells(home.score),away:runningCells(official)},date:safeText(data.date),timeoutsTracked:data.timeoutTracking===true||events.some(e=>e.k==="TIMEOUT"),done:data.done===true,periods:Array.from({length:periodCount},(_,i)=>periodName(i+1)),home,away,official,reconcile};
}

const trim = (doc:jsPDF, value:string, width:number) => {
  if(doc.getTextWidth(value)<=width)return value;
  let out=value;
  while(out && doc.getTextWidth(out+"...")>width)out=out.slice(0,-1);
  return out+"...";
};

export async function createPaperBookPdf(data: PaperBookGame) {
  const {jsPDF}=await import("jspdf");
  const book=buildPaperBook(data);
  const doc=new jsPDF({orientation:"landscape",unit:"mm",format:"letter",compress:true});
  doc.setProperties({title:"Courtside traditional scorebook",subject:"Game log transfer copy"});
  const x=10,w=doc.internal.pageSize.getWidth()-20, h=doc.internal.pageSize.getHeight(), bottom=h-13;
  const border=()=>{doc.setLineWidth(.22);doc.setDrawColor(112,141,130);};
  const navy=()=>doc.setTextColor(24,44,38);
  function heading(current:Side, suffix = ""){
    navy();doc.setFont("helvetica","bold");doc.setFontSize(9);
    doc.text("COURTSIDE  /  TRADITIONAL SCOREBOOK",x,12);
    doc.setFontSize(16);doc.text(trim(doc,current.name+(suffix?"  "+suffix:""),w-54),x,21);
    doc.setFontSize(10);doc.text(book.done?"FINAL":"IN PROGRESS",x+w,12,{align:"right"});
    doc.setFont("helvetica","normal");doc.setFontSize(8);
    doc.text(trim(doc,book.home.name+" vs. "+book.away.name+(book.date?"   |   "+book.date:""),w-50),x,27);
    doc.text(`${book.home.score} - ${book.official}`,x+w,24,{align:"right"});
    return 32;
  }
  function row(y:number, indexes:number[], values:string[], height:number, shaded=false){
    border();let at=x;
    doc.setFontSize(8);
    indexes.forEach((width,i)=>{
      if(shaded){doc.setFillColor(227,239,231);doc.rect(at,y,width,height,"FD");}
      else doc.rect(at,y,width,height);
      const lines=doc.splitTextToSize(values[i]||"",width-2);
      if(lines.length)doc.text(lines,at+1,y+3.5,{lineHeightFactor:1.12});
      at+=width;
    });
  }
  function paragraph(s:string,y:number){
    doc.setFont("helvetica","normal");doc.setFontSize(7.5);
    const lines=doc.splitTextToSize(s,w);
    doc.text(lines,x,y,{lineHeightFactor:1.15});
    return y+lines.length*3.3;
  }
  function sectionTitle(y:number,label:string){
    doc.setFont("helvetica","bold");doc.setFontSize(8);
    doc.text(label,x,y);doc.setFont("helvetica","normal");return y+2;
  }
  function totals(y:number,s:Side){
    const widths=[46,...book.periods.map(()=> (w-63)/book.periods.length),17];
    row(y,widths,["BY PERIOD",...book.periods,"TOTAL"],5,true);
    row(y+5,widths,["Points",...s.scores.map(String),String(s===book.away?book.official:s.score)],5);
    row(y+10,widths,["Recorded personal fouls",...s.fouls.map(String),String(s.fouls.reduce((a,b)=>a+b,0))],5);
    row(y+15,widths,["Team timeouts",...s.timeouts.map(n=>book.timeoutsTracked?String(n):"-"),book.timeoutsTracked?String(s.timeouts.reduce((a,b)=>a+b,0)):"-"],5);
    return y+26;
  }
  function running(y:number,s:Side){
    y=sectionTitle(y,"RUNNING SCORE");
    const columns=28,width=w/columns,marked=s===book.away?book.running.away:book.running.home,max=Math.max(112,marked.length);
    const limit=Math.min(280,Math.ceil(max/columns)*columns);

    border();
    for(let start=1;start<=limit;start+=columns){
      for(let i=0;i<columns;i++){
        const n=start+i,at=x+i*width,k=n<=marked.length;
        if(k){doc.setFillColor(227,239,231);doc.rect(at,y,width,7.5,"FD");}else doc.rect(at,y,width,7.5);
        doc.setFontSize(6);doc.text(String(n),at+1,y+2.5);
        if(k){doc.setFillColor(0,0,0);doc.circle(at+width/2,y+5.2,.77,"F");}
      }y+=7.5;
    }
    y=paragraph("Running score: each marked box is one point. Read across from 1 to the current score.",y+4);
    if(max>limit)y=paragraph("Running score grid stops at 280; use the period totals for higher scores.",y);
    if(s.unknown)y=paragraph(`${s.unknown} points were logged without player detail. The scoreboard and player totals may differ.`,y);
    if(s.adjustments.length)y=paragraph("Score corrections (check the play log before copying): "+s.adjustments.slice(0,6).join("; ")+(s.adjustments.length>6?"; additional corrections in play log.":"."),y);
    if(s===book.away && book.reconcile)y=paragraph(`Scoreboard has ${book.reconcile>0?"+":""}${book.reconcile} points not allocated to a logged period. Don’t assign them to a player or a quarter.`,y);
    return y+2;
  }
  function renderSide(s:Side, first:boolean){
    if(!first)doc.addPage();
    let y=totals(heading(s),s);
    y=running(y,s);
    y=paragraph("Coach: __________________    Scorer: __________________    Venue: __________________",y+1);
    y=paragraph("Possession arrow: __________________    Technical fouls: __________________  (manual)",y);
    if(!book.timeoutsTracked)y=paragraph("This game predates timeout tracking. Add timeouts from the original book if available.",y);
    const widths=[11,38,...book.periods.map(()=> (w-101)/book.periods.length),9,10,10,13,10];
    const labels=["No.","Player",...book.periods,"PF","2s","3s","FT","PTS"];
    function freeThrow(x:number,y:number,made:boolean){
      doc.setDrawColor(0);doc.setFillColor(0,0,0);doc.setLineWidth(.26);
      doc.circle(x,y,.72,made?"F":"S");
    }
    function playerHeader(){
      y=sectionTitle(y,"PLAYER SCOREBOOK");
      freeThrow(x+1,y+1,true);doc.text("FT made",x+3,y+2);
      freeThrow(x+24,y+1,false);doc.text("FT missed",x+26,y+2);
      doc.text("2/3 = made baskets     + = see play log",x+53,y+2);
      y+=4;row(y,widths,labels,5,true);y+=5;
    }
    if(y+18>bottom){doc.addPage();y=heading(s,"(continued)");}
    playerHeader();
    const pitch=3.25;
    const across=Math.max(1,Math.floor((widths[2]-2)/pitch));
    for(const p of s.rows){
      const marks=p.cells.map(c=>c.length>32?[...c.slice(0,32),"+" as const]:c);
      const values=[p.num,p.name,...marks.map(()=>""),String(p.pf),String(p.twos),String(p.threes),p.ftm+"/"+p.fta,String(p.pts)];
      doc.setFontSize(8);
      const size=Math.max(6,...values.map((v,i)=>doc.splitTextToSize(v,widths[i]-2).length*pitch+1.6),...marks.map(c=>Math.ceil(c.length/across)*pitch+1.6));
      if(y+size>bottom){doc.addPage();y=heading(s,"(continued)");playerHeader();}
      row(y,widths,values,size);
      let at=x+widths[0]+widths[1];
      for(const [q,cell] of marks.entries()){
        cell.forEach((mark,i)=>{
          const cx=at+1.6+(i%across)*pitch, cy=y+2.55+Math.floor(i/across)*pitch;
          if(mark==="ft-made"||mark==="ft-missed")freeThrow(cx,cy,mark==="ft-made");
          else doc.text(mark,cx,cy+.85,{align:"center"});
        });
        at+=widths[q+2];
      }
      y+=size;
    }
    if(!s.rows.length)y=paragraph("No player detail recorded for this side.",y+4);
    for(let slots=s.rows.length;slots<12 && y+6<=bottom;slots++){
      row(y,widths,[],6);y+=6;
    }
  }
  renderSide(book.home,true);renderSide(book.away,false);
  for(let i=1;i<=doc.getNumberOfPages();i++){
    doc.setPage(i);navy();doc.setFontSize(8);doc.setFont("helvetica","normal");
    doc.text("Transfer copy from recorded plays. Verify against the official book.",x,h-7);
    doc.text(`${i} / ${doc.getNumberOfPages()}`,x+w,h-7,{align:"right"});
  }
  return doc;
}

export async function downloadPaperBook(data:PaperBookGame) {
  const doc=await createPaperBookPdf(data);
  const name=safeText(data.opponent).replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-|-$/g,"");
  doc.save(`Courtside-Scorebook${name?"-"+name:""}.pdf`);
}
