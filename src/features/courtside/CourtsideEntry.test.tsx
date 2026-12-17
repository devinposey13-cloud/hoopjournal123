import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Courtside from "./Courtside";
import { ModeChooser, TryMode } from "./Modes";
import { MODE_METADATA_KEY, startMode } from "./modePreference";

const { updateUser } = vi.hoisted(() => ({ updateUser: vi.fn(async (_change: unknown) => ({ error: null })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { updateUser } } }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/hooks/useActiveProfile", () => ({ useActiveProfile: () => ({}) }));
vi.mock("./Frame", () => ({ Frame: () => <p>Sample scorebook content</p> }));
vi.mock("./cloud", () => ({}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
async function render(node: ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(node));
}
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); });

describe("Courtside entry", () => {
  it("takes signed-out users to the shared sign-in instead of showing a mode switch", async () => {
    await render(<MemoryRouter initialEntries={["/mode/courtside"]}><Routes>
      <Route path="/" element={<p>Shared sign-in</p>} />
      <Route path="/mode/courtside" element={<Courtside />} />
    </Routes></MemoryRouter>);
    expect(host.textContent).toContain("Shared sign-in");
    expect(host.querySelector("nav")).toBeNull();
  });
  it("opens the sample directly without signing in", async () => {
    await render(<MemoryRouter initialEntries={["/mode/courtside/sample"]}><Courtside sample /></MemoryRouter>);
    expect(host.textContent).toContain("Sample scorebook content");
    expect(host.querySelector('a[href="/"]')?.textContent).toBe("Exit sample");
  });
  it("offers both starting choices equally and saves only the selected setup", async () => {
    await render(<MemoryRouter><ModeChooser /></MemoryRouter>);
    const [player, courtside]=Array.from(host.querySelectorAll("button"));
    expect(player.textContent).toBe("Track my statsMy Game");
    expect(courtside.textContent).toBe("Track a teamCourtside");
    expect(courtside.textContent).toContain("Courtside");
    expect(player.className).toBe(courtside.className);
    updateUser.mockClear();
    await act(async () => courtside.click());
    expect(updateUser).toHaveBeenCalledWith({data:{[MODE_METADATA_KEY]:{home:"courtside",player:false,courtside:true}}});
  });
  it("does not start optional setup just by opening the tab, and preserves home after opt-in", async () => {
    updateUser.mockClear();
    await render(<MemoryRouter><TryMode mode="player" preference={startMode(null,"courtside")} /></MemoryRouter>);
    expect(updateUser).not.toHaveBeenCalled();
    const button=host.querySelector("button")!;
    expect(host.querySelector("h1")!.textContent).toBe("Try My Game");
    expect(button.textContent).toBe("Try My Game");
    await act(async () => button.click());
    expect(updateUser).toHaveBeenCalledWith({data:{[MODE_METADATA_KEY]:{home:"courtside",player:true,courtside:true}}});
  });
});
