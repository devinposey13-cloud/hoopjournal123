import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Courtside from "./Courtside";
import { MODE_METADATA_KEY } from "./modePreference";
import { forgetTeamLink, readTeamLink } from "./teamLinks";

const account = {
  id: "user-1",
  email: "fan@example.test",
  user_metadata: { [MODE_METADATA_KEY]: { home: "courtside", player: false, courtside: true } },
};
const empty = { owner: null, feeds: [], grants: [], codes: {}, pending: [], invites: [], requests: [] };
const { auth, read, rpc } = vi.hoisted(() => ({
  auth: { user: null as unknown },
  read: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { updateUser: vi.fn(async () => ({ error: null })) } } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: auth.user, loading: false, signOut: vi.fn() }) }));
vi.mock("@/hooks/useActiveProfile", () => ({ useActiveProfile: () => ({ profiles: [] }) }));
vi.mock("./SavedGames", () => ({ SavedGamesLink: () => null }));
vi.mock("./Frame", () => ({
  Frame: ({ mode, book }: { mode: string; book: { teams: unknown[] } }) => <p>{`scorebook ${mode} with ${book.teams.length} teams`}</p>,
}));
vi.mock("./cloud", () => ({ read, rpc, importTeams: vi.fn(), scorebook: { parse: (x: unknown) => x, safeParse: () => ({ success: true }) } }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
async function open(path: string, extra?: ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p>Shared sign-in</p>} />
          <Route path="/mode/courtside" element={<Courtside />} />
          {extra}
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
}
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
beforeEach(() => {
  auth.user = account;
  read.mockReset().mockResolvedValue(empty);
  rpc.mockReset();
  forgetTeamLink();
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

describe("Courtside Home for an account with no team", () => {
  it("offers creating a team, requesting to join and using an invitation, and no sample", async () => {
    await open("/mode/courtside");
    expect(button("Create a team →")).toBeTruthy();
    expect(button("Request to join")).toBeTruthy();
    expect(host.textContent).toContain("Have an invitation link?");
    expect(host.textContent).toContain("fan@example.test");
    expect(host.textContent).not.toMatch(/sample/i);
    expect(host.querySelector('a[href*="sample"]')).toBeNull();
  });
  it("opens team setup for any signed-in account without asking the server for permission first", async () => {
    await open("/mode/courtside");
    await act(async () => button("Create a team →").click());
    expect(host.textContent).toContain("scorebook coach with 0 teams");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("shows a team shared with the account as view only, alongside adding another", async () => {
    const team = { id: "t", name: "Falcons", season: "2026–27", players: [] };
    read.mockResolvedValue({ ...empty, feeds: [{ id: "g1", athlete: null, profile: null, book: { teams: [team], games: [] } }] });
    await open("/mode/courtside");
    expect(host.textContent).toContain("scorebook viewer with 1 teams");
    expect(host.textContent).toContain("Falcons · 2026–27 · View only");
    expect(button("Add or join a team")).toBeTruthy();
  });
  it("lists the account's own waiting requests and lets it cancel one", async () => {
    read.mockResolvedValue({ ...empty, requests: [{ id: "r1", status: "pending", name: "Falcons", season: "2026–27" }] });
    rpc.mockResolvedValue(true);
    await open("/mode/courtside");
    expect(host.textContent).toContain("Waiting for approval");
    await act(async () => button("Cancel request").click());
    expect(rpc).toHaveBeenCalledWith("withdraw", { id: "r1" });
  });
});

describe("Courtside invitation links", () => {
  const token = "c0".repeat(32);
  it("keeps the link while a signed-out visitor goes to the normal sign-in", async () => {
    auth.user = null;
    await open("/mode/courtside?invite=" + token);
    expect(host.textContent).toContain("Shared sign-in");
    expect(read).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(readTeamLink()).toEqual({ kind: "invite", value: token });
  });
  it("uses a remembered link exactly once after sign-in, then forgets it", async () => {
    rpc.mockResolvedValue({ name: "Falcons", season: "2026–27" });
    await open("/mode/courtside?invite=" + token);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("accept", { token });
    expect(readTeamLink()).toBeNull();
    expect(host.textContent).toContain("Your access is view only");
  });
  it("lands a one-player invitation on that player's view, not the team view the account also has", async () => {
    const team = { id: "t", name: "Falcons", season: "2026–27", players: [{ id: "p1", name: "Ava Stone", num: "4" }] };
    read.mockResolvedValue({
      ...empty,
      feeds: [
        { id: "g1", athlete: null, profile: null, book: { teams: [team], games: [] } },
        { id: "g2", athlete: "p1", profile: null, book: { teams: [team], games: [] } },
      ],
    });
    rpc.mockResolvedValue({ name: "Falcons", season: "2026–27", feed: "g2", player: "Ava Stone" });
    await open("/mode/courtside?invite=" + token);
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="Team view"]')!.value).toBe("g2");
    expect(host.textContent).toContain("view only, for this player");
  });
  it("explains a refused link without granting anything", async () => {
    rpc.mockRejectedValue(new Error("Invitation unavailable"));
    await open("/mode/courtside?invite=" + token);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("can’t be used");
    expect(host.textContent).not.toContain("scorebook viewer");
    expect(readTeamLink()).toBeNull();
  });
  it("turns a join link into a waiting request, not access", async () => {
    rpc.mockResolvedValue({ name: "Falcons", season: "2026–27", status: "pending" });
    await open("/mode/courtside?join=0123-4567-89ab-cdef");
    expect(rpc).toHaveBeenCalledWith("join", { code: "0123456789ABCDEF" });
    expect(host.textContent).toContain("Request sent to Falcons");
    expect(host.textContent).not.toContain("scorebook viewer");
  });
});
