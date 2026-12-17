import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ScheduleImport } from "./ScheduleImport";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
const existing = [{ opp: "Rams", date: "2027-01-05" }];
async function show(props: Partial<Parameters<typeof ScheduleImport>[0]> = {}) {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<ScheduleImport teamName="Falcons · 2026–27" existing={existing} onAdd={onAdd} onClose={onClose} {...props} />));
  return { onAdd, onClose };
}
const button = (label: string | RegExp) => [...host.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent || "")))!;
async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function settle() {
  await act(async () => {});
  await act(async () => {});
}
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});
const ICS = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Hoops vs. Eagles\nDTSTART;TZID=America/Chicago:20270112T180000\nEND:VEVENT\nBEGIN:VEVENT\nSUMMARY:Hoops vs. Rams\nDTSTART;TZID=America/Chicago:20270105T180000\nEND:VEVENT\nEND:VCALENDAR";

describe("Import schedule", () => {
  it("does not fetch a MaxPreps page or an unknown address, and explains what to do instead", async () => {
    const fetchText = vi.fn();
    await show({ fetchText });
    const address = host.querySelector<HTMLInputElement>('input[type="url"]')!;
    await type(address, "https://www.maxpreps.com/va/school/basketball/schedule/");
    await act(async () => button("Fetch schedule").click());
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("Upload a screenshot of the schedule instead");
    await type(address, "https://example.com/team.rss");
    await act(async () => button("Fetch schedule").click());
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("paste the feed text");
    expect(fetchText).not.toHaveBeenCalled();
  });
  it("fetches an allowed calendar address, shows the review and adds only what is confirmed", async () => {
    const fetchText = vi.fn(async () => ICS);
    const { onAdd } = await show({ fetchText });
    await type(host.querySelector<HTMLInputElement>('input[type="url"]')!, "https://calendar.google.com/calendar/ical/x/basic.ics");
    await act(async () => button("Fetch schedule").click());
    await settle();
    expect(fetchText).toHaveBeenCalledWith("https://calendar.google.com/calendar/ical/x/basic.ics");
    const rows = host.querySelectorAll('[data-testid="schedule-row"]');
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain("Already on this team’s schedule");
    expect(rows[0].textContent).toContain("Location not given");
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Add game 2"]')!.disabled).toBe(true);
    expect(onAdd).not.toHaveBeenCalled();
    await act(async () => button("Add 1 game to the schedule").click());
    expect(onAdd).toHaveBeenCalledWith([{ opp: "Eagles", date: "2027-01-12", time: "18:00", tz: "America/Chicago", side: "home", location: "" }]);
  });
  it("reads a photo through the existing reader, and cancel adds nothing", async () => {
    const readPhoto = vi.fn(async () => [{ opponent: "Titans", date: "2027-02-02", time: "TBD", home_or_away: "unknown", confidence: "medium" }]);
    const { onAdd, onClose } = await show({ readPhoto });
    const camera = host.querySelector<HTMLInputElement>('input[aria-label="Take a photo of the schedule"]')!;
    expect(camera.getAttribute("capture")).toBe("environment");
    const picker = host.querySelector<HTMLInputElement>('input[aria-label="Choose a schedule photo or screenshot"]')!;
    Object.defineProperty(picker, "files", { configurable: true, value: [new File(["x"], "s.png", { type: "image/png" })] });
    await act(async () => picker.dispatchEvent(new Event("change", { bubbles: true })));
    await settle();
    expect(host.textContent).toContain("The reader wasn’t sure about this line");
    expect(host.textContent).toContain("Time TBD");
    expect(host.textContent).toContain("Home/away not stated");
    expect(button("Tick the games to add").disabled).toBe(true);
    await act(async () => button("Cancel").click());
    expect(onClose).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });
});
