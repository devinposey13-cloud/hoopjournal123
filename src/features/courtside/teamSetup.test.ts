import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
const source = readFileSync("src/features/courtside/scorebook.js.txt", "utf8");

function fixture({ family = false, hasTeam = false } = {}) {
  const dom = new JSDOM('<main><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav><div id="app"></div></main>', { runScripts: "dangerously", url: "https://example.invalid/" });
  const w = dom.window;
  try {
    w.eval(source + `\nwindow.observedBooks = [];
      pipe = {postMessage: value => { if (value.type === "save") window.observedBooks.push(JSON.parse(JSON.stringify(value.book))); }};
      reader = ${family};
      if (${hasTeam}) { db.teams.push({id:"existing",name:"Falcons",season:"2026–27",players:[]}); tid = "existing"; }
      render();`);
  } catch(error) {
    dom.window.close();throw error;
  }
  return {
    document: w.document,
    get: (id:string) => w.document.getElementById(id) as HTMLInputElement,
    // Enter in a setup field: the frame blocks form submission, so this must be a key handler.
    enter: (id = w.document.getElementById("setup-player") ? "setup-jersey" : "setup-name") => w.document.getElementById(id)!.dispatchEvent(new w.KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true})),
    click: (label:string) => ([...w.document.querySelectorAll("button")].find(b=>b.textContent?.trim()===label) as HTMLButtonElement).click(),
    saves: (w as unknown as {observedBooks: Array<{teams: Array<{name:string;season:string;players:Array<{name:string;num:string}>}>}>}).observedBooks,
    close: () => w.close(),
  };
}
describe("Courtside first-team setup",()=>{
  it("creates a team and valid roster only once, then shows Start a game",()=>{
    const f=fixture();try{
      expect(f.document.body.textContent).toContain("Create your team");
      expect(f.get("setup-season").value).toMatch(/^\d{4}–\d{2}$/);
      f.get("setup-name").value="Demo Falcons";
      f.enter();expect(f.document.body.textContent).toContain("Add your roster");
      f.get("setup-player").value="Player One";f.get("setup-jersey").value="12";f.enter();
      f.get("setup-player").value="Player Two";f.get("setup-jersey").value="12";f.enter();
      expect(f.document.body.textContent).toContain("already on this roster");
      f.get("setup-jersey").value="3";f.click("Go to team dashboard");
      expect(f.saves).toHaveLength(1);
      expect(f.saves[0].teams[0].players).toMatchObject([{name:"Player One",num:"12"},{name:"Player Two",num:"3"}]);
      expect(f.document.body.textContent).toContain("Start a game");
      expect(f.document.body.textContent).not.toContain("STEP 2 OF 2");
    }finally{f.close();}
  });
  it("can save the team now and finish the roster later",()=>{
    const f=fixture();try{
      f.get("setup-name").value="Demo Falcons";f.enter();
      f.click("Add roster later");
      expect(f.saves).toHaveLength(1);
      expect(f.saves[0].teams[0].players).toHaveLength(0);
      expect(f.document.body.textContent).toContain("Add players");
    }finally{f.close();}
  });
  it("never relies on form submission, which the scorebook frame blocks",()=>{
    const f=fixture();try{
      const noForms=()=>{expect(f.document.querySelectorAll("form")).toHaveLength(0);
        for(const b of f.document.querySelectorAll("#app button")) expect(b.getAttribute("type")).toBe("button");};
      noForms();
      f.click("Continue to roster");
      expect(f.document.body.textContent).toContain("Enter your team name and season.");
      f.get("setup-name").value="Demo Falcons";f.enter("setup-season");
      expect(f.document.body.textContent).toContain("Add your roster");noForms();
      f.click("Add player");
      expect(f.document.body.textContent).toContain("Enter a player name and a jersey number");
      f.get("setup-player").value="Player One";f.get("setup-jersey").value="12";f.click("Add player");
      f.get("setup-player").value="Player Two";f.get("setup-jersey").value="5";f.enter("setup-player");
      expect([...f.document.querySelectorAll(".setup-roster li")]).toHaveLength(2);noForms();
      expect(f.saves).toHaveLength(0);
    }finally{f.close();}
  });
  it("does not offer setup to a returning team or a read-only viewer",()=>{
    for (const opts of [{hasTeam:true},{family:true,hasTeam:true}]){
      const f=fixture(opts);
      try{expect(f.document.body.textContent).not.toContain("Create your team");expect(f.saves).toHaveLength(0);}
      finally{f.close();}
    }
  });
});
