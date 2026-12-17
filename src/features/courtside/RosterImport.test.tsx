import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RosterImport } from "./RosterImport";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
const existing = [{ name: "Ava Stone", num: "4" }];
async function show(props: Partial<Parameters<typeof RosterImport>[0]> = {}) {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<RosterImport team="t" existing={existing} limit={100} onAdd={onAdd} onClose={onClose} {...props} />));
  return { onAdd, onClose };
}
const button = (label: string | RegExp) => [...host.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent || "")))!;
const input = (label: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
async function pick(label: string, file?: File) {
  const el = input(label);
  Object.defineProperty(el, "files", { configurable: true, value: file ? [file] : [] });
  await act(async () => el.dispatchEvent(new Event("change", { bubbles: true })));
  await act(async () => {});
}
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const photo = new File(["x"], "roster.jpg", { type: "image/jpeg" });
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

describe("Import roster from photo", () => {
  it("offers the camera and a file picker, and a refused or closed camera changes nothing", async () => {
    const read = vi.fn();
    const { onAdd } = await show({ read });
    expect(input("Take a photo of the roster").getAttribute("capture")).toBe("environment");
    expect(input("Choose a roster photo or file").hasAttribute("capture")).toBe(false);
    await pick("Take a photo of the roster");
    expect(read).not.toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
    expect(host.textContent).toContain("camera access refused");
  });
  it("shows an editable review and adds only the lines the coach confirmed", async () => {
    const read = vi.fn(async () => [
      { name: "Bea Moss", number: "9" },
      { name: "C?? Lane", number: "12", unclear: true },
      { name: "New Kid", number: "4" },
    ]);
    const { onAdd } = await show({ read });
    await pick("Choose a roster photo or file", photo);
    expect(read).toHaveBeenCalledWith(photo, "t");
    expect(host.querySelectorAll('[data-testid="roster-row"]')).toHaveLength(3);
    expect(host.textContent).toContain("Couldn’t read this line clearly");
    expect(host.textContent).toContain("#4 is already on this roster.");
    expect(input("Add line 3").disabled).toBe(true);
    expect(button(/^Add 1 player$/)).toBeTruthy();
    // Fix the unclear line by hand, then tick it; remove the clashing one.
    await type(input("Player name, line 2"), "Cy Lane");
    await act(async () => input("Add line 2").click());
    await act(async () => button("Remove").click());
    expect(host.querySelectorAll('[data-testid="roster-row"]')).toHaveLength(2);
    await act(async () => button(/^Add 1 player$/).click());
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith([{ name: "Cy Lane", num: "12" }]);
  });
  it("adds nothing on cancel, and says so plainly when the photo can't be read", async () => {
    const read = vi.fn(async () => {
      throw new Error("The photo couldn’t be read. Check your connection, or type the players in instead.");
    });
    const { onAdd, onClose } = await show({ read });
    await pick("Choose a roster photo or file", photo);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("type the players in instead");
    expect(host.querySelector('[data-testid="roster-row"]')).toBeNull();
    await act(async () => button("Cancel").click());
    expect(onClose).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });
  it("won't add more players than the roster has room for", async () => {
    const read = vi.fn(async () => [{ name: "Bea Moss", number: "9" }, { name: "Cy Lane", number: "12" }]);
    await show({ read, limit: 2 });
    await pick("Choose a roster photo or file", photo);
    expect(button(/^Add 2 players$/).disabled).toBe(true);
    expect(host.textContent).toContain("room for 1 more player");
  });
});
