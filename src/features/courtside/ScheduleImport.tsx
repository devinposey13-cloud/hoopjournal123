import { useRef, useState } from "react";
import { callFunction, photoToBase64 } from "./photo";
import { addressProblem, check, confirmed, deviceZone, fromPhoto, fromText, toRows, type Game, type Known, type Row, type Side } from "./scheduleImport";
import { button, field, heading, linkish, muted, primary, wrap } from "./ui";

// The same server functions My Game's schedule import uses; nothing new is contacted.
export const fetchFeed = async (url: string) =>
  (await callFunction<{ content?: string }>("fetch-schedule", { url }, "That address couldn’t be fetched. Open it yourself and paste the feed text below instead.")).content ?? "";
export const readSchedulePhoto = async (file: File) =>
  (await callFunction<{ games?: Parameters<typeof fromPhoto>[0] }>(
    "parse-schedule-image",
    { imageBase64: await photoToBase64(file), mimeType: "image/jpeg" },
    "The picture couldn’t be read. Check your connection and try again, or add the games by hand.",
  )).games ?? [];

type Props = {
  teamName: string;
  existing: Known[];
  fetchText?: typeof fetchFeed;
  readPhoto?: typeof readSchedulePhoto;
  onAdd: (games: Game[]) => void;
  onClose: () => void;
};
const ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "UTC"];

export function ScheduleImport({ teamName, existing, fetchText = fetchFeed, readPhoto = readSchedulePhoto, onAdd, onClose }: Props) {
  const [rows, setRows] = useState<Row[]>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [address, setAddress] = useState("");
  const [text, setText] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const next = useRef(1000);
  const zone = deviceZone();

  async function load(label: string, work: () => Promise<{ games: Parameters<typeof toRows>[0]; skipped?: number }>) {
    setBusy(label);
    setError("");
    setNote("");
    try {
      const { games, skipped = 0 } = await work();
      setRows(toRows(games, existing));
      if (!games.length) setError("No games were found. Try another source, or add the games by hand in Games.");
      else if (skipped) setNote(`${skipped} entr${skipped === 1 ? "y wasn’t a game" : "ies weren’t games"} the importer could read and ${skipped === 1 ? "was" : "were"} left out.`);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That couldn’t be read. Try another source.");
    } finally {
      setBusy("");
    }
  }
  function fromAddress() {
    const problem = addressProblem(address);
    if (problem) {
      setError(problem);
      return;
    }
    void load("Fetching the feed…", async () => fromText(await fetchText(address.trim())));
  }
  function chosen(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return; // camera or picker closed without a picture: nothing changes
    void load("Reading the picture…", async () => ({ games: fromPhoto(await readPhoto(file)) }));
  }
  const edit = (key: number, change: Partial<Row>) => setRows((old) => old?.map((r) => (r.key === key ? { ...r, ...change, doubt: "include" in change ? r.doubt : [] } : r)));
  const checked = rows ? check(rows, existing) : [];
  const adding = rows ? confirmed(rows, existing) : [];
  const zones = [...new Set([zone, ...ZONES, ...(rows || []).map((r) => r.tz)].filter(Boolean))];
  return (
    <section aria-labelledby="schedule-import-title" className={wrap + " max-h-[72dvh] overflow-auto border-y border-border py-4"}>
      <div className="flex items-start gap-3">
        <h2 id="schedule-import-title" className={heading + " mr-auto"}>
          Import schedule · {teamName}
        </h2>
        <button type="button" className={linkish} onClick={onClose}>
          Cancel
        </button>
      </div>
      <p className={muted + " mt-1"}>
        Adds upcoming games to this team’s schedule only. You review every line first; games already on the schedule are never changed or removed, and nothing is added until you confirm.
      </p>
      {!rows?.length && (
        <div className="mt-3 grid gap-x-[7%] gap-y-4 md:grid-cols-2">
          <div>
            <h3 className="font-bold">Feed or calendar</h3>
            <label className="mt-2 block text-sm">
              Calendar or RSS address
              <input className={field + " mt-1 w-full"} type="url" inputMode="url" placeholder="https://calendar.google.com/…" value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <button type="button" className={button + " mt-2"} disabled={!!busy || !address.trim()} onClick={fromAddress}>
              Fetch schedule
            </button>
            <label className="mt-3 block text-sm">
              Or paste the feed or calendar text (.ics or RSS)
              <textarea className={field + " mt-1 h-24 w-full py-2 font-mono text-sm"} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <button type="button" className={button + " mt-2"} disabled={!!busy || !text.trim()} onClick={() => void load("Reading…", async () => fromText(text))}>
              Read pasted text
            </button>
          </div>
          <div>
            <h3 className="font-bold">Photo or screenshot</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={button} disabled={!!busy} onClick={() => camera.current?.click()}>
                Take photo
              </button>
              <button type="button" className={button} disabled={!!busy} onClick={() => picker.current?.click()}>
                Choose photo or screenshot
              </button>
              <input ref={camera} hidden type="file" accept="image/*" capture="environment" aria-label="Take a photo of the schedule" onChange={(e) => chosen(e.currentTarget)} />
              <input ref={picker} hidden type="file" accept="image/jpeg,image/png,image/webp,image/*" aria-label="Choose a schedule photo or screenshot" onChange={(e) => chosen(e.currentTarget)} />
            </div>
            <p className={muted + " mt-2"}>The picture is read once and isn’t kept. No camera? Use “Choose photo or screenshot”.</p>
            <p className={muted + " mt-3"}>
              <b>MaxPreps:</b> there is no MaxPreps feed this app is allowed to read, so MaxPreps page addresses don’t work. Upload a screenshot of the schedule, or use an official calendar feed if your school has one.
            </p>
          </div>
        </div>
      )}
      {busy && <p role="status" className="mt-3 text-sm">{busy}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {note && <p className={muted + " mt-3"}>{note}</p>}
      {rows && rows.length > 0 && (
        <>
          <h3 className="mt-4 font-bold">Review before adding</h3>
          <ul className="mt-2" aria-label="Games to review">
            {checked.map((r, i) => (
              <li key={r.key} className="border-t border-border py-3" data-testid="schedule-row">
                <div className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" className="size-5" aria-label={`Add game ${i + 1}`} checked={r.include && !r.errors.length} disabled={r.errors.length > 0} onChange={(e) => edit(r.key, { include: e.target.checked })} />
                  <input className={field + " min-w-0 flex-1 basis-40"} maxLength={80} aria-label={`Opponent, game ${i + 1}`} placeholder="Opponent" value={r.opp} onChange={(e) => edit(r.key, { opp: e.target.value })} />
                  <input className={field} type="date" aria-label={`Date, game ${i + 1}`} value={r.date} onChange={(e) => edit(r.key, { date: e.target.value })} />
                  <input className={field} type="time" aria-label={`Time, game ${i + 1}`} value={r.time} onChange={(e) => edit(r.key, { time: e.target.value })} />
                  <select className={field} aria-label={`Time zone, game ${i + 1}`} value={r.tz} onChange={(e) => edit(r.key, { tz: e.target.value })}>
                    <option value="">Zone not stated</option>
                    {zones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                  <select className={field} aria-label={`Home or away, game ${i + 1}`} value={r.side} onChange={(e) => edit(r.key, { side: e.target.value as Side })}>
                    <option value="">Home/away not stated</option>
                    <option value="home">Home</option>
                    <option value="away">Away</option>
                  </select>
                  <input className={field + " min-w-0 flex-1 basis-40"} maxLength={120} aria-label={`Location, game ${i + 1}`} placeholder="Location" value={r.location} onChange={(e) => edit(r.key, { location: e.target.value })} />
                  <button type="button" className={linkish} aria-label={`Remove game ${i + 1}`} onClick={() => setRows((old) => old?.filter((x) => x.key !== r.key))}>
                    Remove
                  </button>
                </div>
                {r.errors.map((t) => (
                  <p key={t} className="mt-1 text-sm text-destructive">{t}</p>
                ))}
                {r.warnings.map((t) => (
                  <p key={t} className="mt-1 text-sm">{t}</p>
                ))}
                {(r.missing.length > 0 || r.notes.length > 0) && <p className={muted + " mt-1"}>{[...r.missing, ...r.notes].join(" · ")}</p>}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className={primary} disabled={!adding.length} onClick={() => onAdd(adding)}>
              {adding.length ? `Add ${adding.length} game${adding.length === 1 ? "" : "s"} to the schedule` : "Tick the games to add"}
            </button>
            <button type="button" className={linkish} onClick={() => setRows((old) => [...(old || []), { key: next.current++, opp: "", date: "", time: "", tz: "", side: "", location: "", include: true, doubt: [], notes: [] }])}>
              Add a line
            </button>
            <button type="button" className={linkish} onClick={() => { setRows(undefined); setError(""); setNote(""); }}>
              Start over
            </button>
          </div>
        </>
      )}
    </section>
  );
}
