import { useEffect, useRef, useState } from "react";
import styles from "./scorebook.css?raw";
import teamSetupStyles from "./teamSetup.css?raw";
import themeStyles from "./theme.css?raw";
import source from "./scorebook.js.txt?raw";
import type { Book } from "./cloud";
import type { PaperBookGame } from "./paperBook";
import { isDespia } from "@/lib/platform";

// Preserve the original touch UI, isolated from auth tokens and the host DOM.
// Only the host may call the database. Never transfer credentials into srcdoc.
const tokens = [
  "background", "foreground", "card", "secondary", "muted-foreground", "accent",
  "border", "input", "primary", "primary-foreground", "ring", "destructive",
];
// The frame cannot inherit the host's theme, so its tokens are copied in when the
// scorebook opens: the current theme as --hj-*, and the dark set as --hjd-*.
function palette() {
  const read = (element: Element, prefix: string) => {
    const style = getComputedStyle(element);
    return tokens
      .map((name) => [name, style.getPropertyValue("--" + name).trim()])
      .filter(([, value]) => value)
      .map(([name, value]) => `--${prefix}-${name}:hsl(${value})`)
      .join(";");
  };
  const root = document.documentElement;
  const dark = document.createElement("div");
  dark.className = "dark";
  dark.hidden = true;
  document.body.append(dark);
  const scheme = root.classList.contains("dark") ? "dark" : "light";
  const css = `:root{color-scheme:${scheme};${read(root, "hj")};${read(dark, "hjd")}}`;
  dark.remove();
  return css;
}
const css = () => `${styles}
${teamSetupStyles}
${themeStyles}
${palette()}`;
const body = `<main><div class="top"><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav></div><div id="app"></div></main>`;
const page = () => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">
<style>${css()}</style>
${body}
<script>${source}</script></html>`;
// The installed app shows a blank frame for a page that has no address, so there the
// frame opens the empty page in public/ and is handed the same scorebook to run.
const SHELL = "/courtside-frame.html";

type Props = {
  mode: "sample" | "viewer" | "coach";
  book?: Book;
  athlete?: string;
  start?: "Teams";
  save?: (b: Book) => void;
  immersive?: (v: boolean) => void;
  // Coach: the roster's "Invite parent" button. Viewer: the My Game card's buttons.
  inviteParent?: (team: string, athlete: string) => void;
  // Coach: "Import roster from photo". The frame says which roster is open; the
  // host reads the photo and hands back only the rows the coach confirmed.
  importRoster?: (job: { team: string | null; existing: Array<{ name: string; num: string }>; limit: number }) => void;
  rosterAdded?: (added: number, skipped: number) => void;
  addPlayers?: { rows: Array<{ name: string; num: string }>; n: number };
  // Coach: "Import schedule" in Games. Same shape as the roster import.
  importSchedule?: (job: { team: string; name: string; existing: Array<{ opp: string; date: string }> }) => void;
  scheduleAdded?: (added: number, skipped: number) => void;
  addGames?: { rows: object[]; n: number };
  exploreMyGame?: () => void;
  linkProfile?: () => void;
};
export function Frame(props: Props) {
  const port = useRef<MessagePort>();
  // Built once per scorebook, so a theme change never reloads a game in progress.
  const [shell] = useState(() => (isDespia() ? { css: css() } : null));
  const [html] = useState(() => (shell ? "" : page()));
  const current = useRef(props);
  current.current = props;
  useEffect(() => () => port.current?.close(), []);
  useEffect(() => {
    if (props.mode === "coach" && props.addPlayers) port.current?.postMessage({ rosterRows: props.addPlayers.rows });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.addPlayers?.n]);
  useEffect(() => {
    if (props.mode === "coach" && props.addGames) port.current?.postMessage({ scheduleRows: props.addGames.rows });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.addGames?.n]);
  useEffect(() => {
    if (props.mode === "viewer") port.current?.postMessage(props.book);
  }, [props.book, props.mode]);
  return (
    <iframe
      title="Courtside basketball scorebook"
      sandbox="allow-scripts allow-downloads allow-modals"
      className="w-full flex-1 min-h-0 border-0"
      {...(shell ? { src: SHELL } : { srcDoc: html })}
      onLoad={(evt) => {
        port.current?.close();
        const { port1, port2 } = new MessageChannel();
        port.current = port1;
        port1.onmessage = ({ data }) => {
          if (data.type === "immersive")
            current.current.immersive?.(!!data.value);
          if (data.type === "paper-book" && current.current.mode !== "viewer") {
            void import("./paperBook")
              .then(({ downloadPaperBook }) => downloadPaperBook(data.game as PaperBookGame))
              .catch(() => port1.postMessage({ paperBookError: true }));
          }
          const now = current.current;
          if (data.type === "invite-parent" && now.mode === "coach" && typeof data.team === "string" && typeof data.athlete === "string")
            now.inviteParent?.(data.team, data.athlete);
          if (data.type === "roster-import" && now.mode === "coach" && Array.isArray(data.existing))
            now.importRoster?.({
              team: typeof data.team === "string" ? data.team : null,
              existing: data.existing.map((p: { name?: unknown; num?: unknown }) => ({ name: String(p.name ?? ""), num: String(p.num ?? "") })),
              limit: Number(data.limit) || 80,
            });
          if (data.type === "schedule-import" && now.mode === "coach" && typeof data.team === "string" && Array.isArray(data.existing))
            now.importSchedule?.({
              team: data.team,
              name: String(data.name ?? ""),
              existing: data.existing.map((g: { opp?: unknown; date?: unknown }) => ({ opp: String(g.opp ?? ""), date: String(g.date ?? "") })),
            });
          if (data.type === "schedule-added" && now.mode === "coach") now.scheduleAdded?.(Number(data.added) || 0, Number(data.skipped) || 0);
          if (data.type === "roster-added" && now.mode === "coach") now.rosterAdded?.(Number(data.added) || 0, Number(data.skipped) || 0);
          // The school field in the team form. The frame cannot load anything itself, so the
          // host looks the name up in the school list and hands back only name, city and state.
          if (data.type === "school-search" && now.mode === "coach" && typeof data.q === "string" && Number.isFinite(data.id)) {
            const reply = (result: object) => port1.postMessage({ schoolResults: { id: data.id, ...result } });
            void import("./schoolDirectory")
              .then((m) => m.suggestSchools(data.q.slice(0, 60)))
              .then((items) => reply({ items }), () => reply({ error: true }));
          }
          if (data.type === "my-game" && now.mode === "viewer") now.exploreMyGame?.();
          if (data.type === "link-profile" && now.mode === "viewer") now.linkProfile?.();
          if (data.type === "save" && props.mode === "coach")
            current.current.save?.(data.book);
        };
        if (shell) evt.currentTarget.contentWindow?.postMessage({ courtsideShell: 1, css: shell.css, body, js: source }, "*");
        evt.currentTarget.contentWindow?.postMessage(
          { mode: props.mode, book: props.book, athlete: props.athlete, start: props.start },
          "*",
          [port2],
        );
      }}
    />
  );
}
