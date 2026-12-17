import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { button, field, heading, linkish, muted, primary, wrap } from "./ui";
import { check, confirmed, NAME_MAX, toRows, type Player, type Row } from "./rosterImport";

type Found = Array<{ name?: string; number?: string; unclear?: boolean }>;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

// Shrinks the photo in memory and sends it once to be read. It is never stored:
// not on this device, not in the cloud, and it is gone when this panel closes.
export async function readRosterPhoto(file: File, team: string | null): Promise<Found> {
  if (file.size > 20 * 1024 * 1024) throw new Error("That photo is over 20 MB. Choose a smaller one.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This photo format can’t be opened here. Choose a JPEG, PNG or WebP photo, or take a screenshot of it.");
  }
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const imageBase64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  const { data, error } = await supabase.functions.invoke("parse-roster-image", {
    body: { imageBase64, mimeType: "image/jpeg", team },
  });
  if (error) {
    let message = "";
    try {
      message = (await (error as { context?: Response }).context?.json())?.error ?? "";
    } catch {
      /* no readable reason */
    }
    throw new Error(message || "The photo couldn’t be read. Check your connection, or type the players in instead.");
  }
  return Array.isArray(data?.players) ? data.players : [];
}

type Props = {
  team: string | null;
  existing: Player[];
  // Most players this roster can hold.
  limit: number;
  read?: (file: File, team: string | null) => Promise<Found>;
  onAdd: (players: Player[]) => void;
  onClose: () => void;
};

export function RosterImport({ team, existing, limit, read = readRosterPhoto, onAdd, onClose }: Props) {
  const [rows, setRows] = useState<Row[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const next = useRef(1000);

  async function chosen(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    // Closing the camera or the picker without a photo changes nothing.
    if (!file) return;
    if (file.type && !TYPES.includes(file.type) && !file.type.startsWith("image/")) {
      setError("Choose a photo or screenshot (JPEG, PNG or WebP).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const found = await read(file, team);
      setRows(toRows(found, existing));
      if (!found.length) setError("No players were found in that photo. Try a clearer, straight-on photo, or type the players in.");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "The photo couldn’t be read. Type the players in instead.");
    } finally {
      setBusy(false);
    }
  }
  const edit = (key: number, change: Partial<Row>) =>
    setRows((old) => old?.map((r) => (r.key === key ? { ...r, ...change, unclear: "name" in change || "num" in change ? false : r.unclear } : r)));
  const checkedRows = rows ? check(rows, existing) : [];
  const adding = rows ? confirmed(rows, existing) : [];
  const room = limit - existing.length;
  const over = adding.length > room;
  return (
    <section aria-labelledby="roster-import-title" className={wrap + " max-h-[70dvh] overflow-auto border-y border-border py-4"}>
      <div className="flex items-start gap-3">
        <h2 id="roster-import-title" className={heading + " mr-auto"}>
          Import roster from photo
        </h2>
        <button type="button" className={linkish} onClick={onClose}>
          Cancel
        </button>
      </div>
      <p className={muted + " mt-1"}>
        Reads player names and jersey numbers only. You check every line before anything is added, and players already on the roster are never changed. The photo isn’t kept.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => camera.current?.click()}>
          Take photo
        </button>
        <button type="button" className={button} disabled={busy} onClick={() => picker.current?.click()}>
          Choose photo or file
        </button>
        {/* On a phone the first opens the camera; where there is no camera, or it is refused, it opens the photo picker instead. */}
        <input ref={camera} hidden type="file" accept="image/*" capture="environment" aria-label="Take a photo of the roster" onChange={(e) => void chosen(e.currentTarget)} />
        <input ref={picker} hidden type="file" accept="image/jpeg,image/png,image/webp,image/*" aria-label="Choose a roster photo or file" onChange={(e) => void chosen(e.currentTarget)} />
      </div>
      <p className={muted + " mt-2"}>No camera, or camera access refused? Use “Choose photo or file”, or close this and type players in as usual.</p>
      {busy && <p role="status" className="mt-3 text-sm">Reading the photo…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {rows && rows.length > 0 && (
        <>
          <h3 className="mt-4 font-bold">Check each line</h3>
          <ul className="mt-2" aria-label="Players read from the photo">
            {checkedRows.map((r, i) => (
              <li key={r.key} className="border-t border-border py-2" data-testid="roster-row">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5"
                    aria-label={`Add line ${i + 1}`}
                    checked={r.include && !r.errors.length}
                    disabled={r.errors.length > 0}
                    onChange={(e) => edit(r.key, { include: e.target.checked })}
                  />
                  <input className={field + " w-20"} inputMode="numeric" maxLength={3} aria-label={`Jersey number, line ${i + 1}`} placeholder="#" value={r.num} onChange={(e) => edit(r.key, { num: e.target.value })} />
                  <input className={field + " min-w-0 flex-1"} maxLength={NAME_MAX} aria-label={`Player name, line ${i + 1}`} placeholder="Player name" value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} />
                  <button type="button" className={linkish} aria-label={`Remove line ${i + 1}`} onClick={() => setRows((old) => old?.filter((x) => x.key !== r.key))}>
                    Remove
                  </button>
                </div>
                {[...r.errors, ...r.warnings].map((text) => (
                  <p key={text} className={"mt-1 text-sm " + (r.errors.includes(text) ? "text-destructive" : "text-muted-foreground")}>
                    {text}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={primary} disabled={!adding.length || over} onClick={() => onAdd(adding)}>
              {adding.length ? `Add ${adding.length} player${adding.length === 1 ? "" : "s"}` : "Tick the players to add"}
            </button>
            <button type="button" className={linkish} onClick={() => setRows((old) => [...(old || []), { key: next.current++, name: "", num: "", unclear: false, include: true }])}>
              Add a line
            </button>
            {over && (
              <p role="alert" className="text-sm text-destructive">
                This roster has room for {Math.max(room, 0)} more player{room === 1 ? "" : "s"} (limit {limit}). Untick some lines.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
