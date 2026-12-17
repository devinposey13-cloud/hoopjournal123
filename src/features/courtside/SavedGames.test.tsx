import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import SavedGames, { SavedGamesLink } from "./SavedGames";

const { read }=vi.hoisted(()=>({read:vi.fn((scope:string)=>({
  workspace: {
    teams: [],
    games: scope==="account:coach" ? [{
      id:"old-game",teamName:"Falcons",opponent:"Knights",date:"2026-12-16",createdAt:1,final:true,
      roster:[{id:"p",name:"Sample Guard",jersey:"3",position:"Guard",active:true}],
      plays:[{player:"p",action:"threeMake"},{player:"opponent",action:"opp2"}],
    }] : [],
  },
  refresh:vi.fn(),
}))}));
vi.mock("@/hooks/useAuth",()=>({useAuth:()=>({user:{id:"coach"},loading:false,isGuest:false})}));
vi.mock("@/features/team-mode/storage",()=>({useTeamWorkspace:read}));

it("only shows an archive link when there are saved records and renders an old game's score without editing it",async()=>{
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement("div");
  document.body.append(host);
  const root=createRoot(host);
  try {
    await act(async()=>root.render(<MemoryRouter initialEntries={["/mode/courtside/saved-games?game=old-game"]}>
      <SavedGamesLink scope="guest" /><SavedGamesLink scope="account:coach" /><SavedGames />
    </MemoryRouter>));
    expect(host.querySelectorAll('a[href="/mode/courtside/saved-games"]')).toHaveLength(1);
    expect(host.textContent).toContain("Falcons 3–2 Knights");
    expect(host.textContent).toContain("#3 Sample Guard");
    expect(host.textContent).toContain("read-only");
    expect(host.querySelector("button")).toBeNull();
  } finally {
    await act(async()=>root.unmount()); host.remove();
  }
});
