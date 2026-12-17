import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Family } from "./Family";
import { TeamAccess } from "./TeamAccess";

const { rpc, mine } = vi.hoisted(() => ({ rpc: vi.fn(), mine: { profiles: [] as Array<{ id: string; name: string }> } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useActiveProfile", () => ({ useActiveProfile: () => ({ profiles: mine.profiles }) }));
vi.mock("./cloud", () => ({ rpc }));
vi.mock("./Frame", () => ({
  Frame: (p: { athlete?: string | null; exploreMyGame?: () => void; linkProfile?: () => void }) => (
    <div>
      <p>{`viewer for ${p.athlete ?? "team"}`}</p>
      <button onClick={p.exploreMyGame}>Explore My Game</button>
      <button onClick={p.linkProfile}>Show these stats in My Game</button>
    </div>
  ),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
async function show(ui: ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(ui));
}
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
async function choose(select: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
beforeEach(() => {
  rpc.mockReset().mockResolvedValue(true);
  mine.profiles = [];
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

const team = { id: "t", name: "Falcons", season: "2026–27", players: [{ id: "p1", name: "Ava Stone", num: "4" }, { id: "p2", name: "Bea Moss", num: "9" }] };
const none = { grants: [], codes: {}, pending: [], invites: [] };

describe("Inviting a parent for one player", () => {
  it("creates the invitation for that player only, and shows the link to copy", async () => {
    const run = vi.fn(async () => ({ token: "ab".repeat(32), expires: "2026-12-24T00:00:00Z" }));
    await show(<TeamAccess teams={[team]} data={none} synced run={run as never} preset={{ team: "t", athlete: "p2", n: 1 }} />);
    expect(host.querySelector('[data-testid="invite-focus"]')!.textContent).toContain("#9 Bea Moss");
    const form = host.querySelector('section[aria-labelledby="access-invite"] form') as HTMLFormElement;
    (form.elements.namedItem("email") as HTMLInputElement).value = "Parent@Example.test";
    await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("invite", { team: "t", email: "Parent@Example.test", athlete: "p2" });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Invitation link"]')!.value).toContain("/mode/courtside?invite=" + "ab".repeat(32));
  });
  it("leaves the whole-team invitation as the default when opened from Team access", async () => {
    await show(<TeamAccess teams={[team]} data={none} synced run={vi.fn() as never} />);
    expect(host.querySelector('[data-testid="invite-focus"]')).toBeNull();
    expect(host.querySelector<HTMLSelectElement>('section[aria-labelledby="access-invite"] select')!.value).toBe("team");
  });
});

describe("The My Game card for an invited parent", () => {
  const feed = { id: "g2", athlete: "p1", profile: null, book: { teams: [{ ...team, players: [team.players[0]] }], games: [] } };
  const page = (f = feed, changed = vi.fn()) => (
    <MemoryRouter initialEntries={["/mode/courtside"]}>
      <Routes>
        <Route path="/" element={<p>My Game page</p>} />
        <Route path="/mode/courtside" element={<Family feed={f} changed={changed} />} />
      </Routes>
    </MemoryRouter>
  );
  it("Explore My Game only navigates: it saves, links and creates nothing", async () => {
    mine.profiles = [{ id: "k1", name: "Ava" }];
    await show(page());
    await act(async () => button("Explore My Game").click());
    expect(host.textContent).toContain("My Game page");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("links only after the parent picks one of their own profiles and confirms", async () => {
    mine.profiles = [{ id: "k1", name: "Ava Stone" }, { id: "k2", name: "Other Kid" }];
    const changed = vi.fn();
    await show(page(feed, changed));
    expect(host.textContent).not.toContain("coach-verified stats in My Game");
    await act(async () => button("Show these stats in My Game").click());
    expect(host.textContent).toContain("nothing is sent to Coach AI");
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="My Game player profile"]')!;
    // Never guessed from a matching name.
    expect(select.value).toBe("");
    expect(button("Show on this profile").disabled).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
    await choose(select, "k2");
    await act(async () => button("Show on this profile").click());
    expect(rpc).toHaveBeenCalledWith("link", { id: "g2", profile: "k2" });
    expect(changed).toHaveBeenCalled();
  });
  it("can be undone, and explains honestly when there is no profile to link", async () => {
    mine.profiles = [{ id: "k1", name: "Ava" }];
    await show(page({ ...feed, profile: "k1" } as never));
    await act(async () => button("Show these stats in My Game").click());
    await act(async () => button("Stop showing").click());
    expect(rpc).toHaveBeenCalledWith("link", { id: "g2", profile: null });
    await act(async () => root.unmount());
    host.remove();
    rpc.mockReset();
    mine.profiles = [];
    await show(page());
    await act(async () => button("Show these stats in My Game").click());
    expect(host.textContent).toContain("Nothing is created for you");
    expect(host.querySelector('select[aria-label="My Game player profile"]')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
