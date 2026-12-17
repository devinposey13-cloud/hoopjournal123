import { useEffect, useRef } from "react";
import styles from "./scorebook.css?raw";
import teamSetupStyles from "./teamSetup.css?raw";
import source from "./scorebook.js.txt?raw";
import type { Book } from "./cloud";
import type { PaperBookGame } from "./paperBook";

// Preserve the original touch UI, isolated from auth tokens and the host DOM.
// Only the host may call the database. Never transfer credentials into srcdoc.
const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">
<style>${styles}
${teamSetupStyles}</style>
<main><div class="top"><div class="word"><i></i>COURTSIDE</div><nav id="nav"></nav></div><div id="app"></div></main>
<script>${source}</script></html>`;

type Props = {
  mode: "sample" | "viewer" | "coach";
  book?: Book;
  athlete?: string;
  start?: "Teams";
  save?: (b: Book) => void;
  immersive?: (v: boolean) => void;
};
export function Frame(props: Props) {
  const port = useRef<MessagePort>();
  const current = useRef(props);
  current.current = props;
  useEffect(() => () => port.current?.close(), []);
  useEffect(() => {
    if (props.mode === "viewer") port.current?.postMessage(props.book);
  }, [props.book, props.mode]);
  return (
    <iframe
      title="Courtside basketball scorebook"
      sandbox="allow-scripts allow-downloads allow-modals"
      className="w-full flex-1 min-h-0 border-0"
      srcDoc={html}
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
          if (data.type === "save" && props.mode === "coach")
            current.current.save?.(data.book);
        };
        evt.currentTarget.contentWindow?.postMessage(
          { mode: props.mode, book: props.book, athlete: props.athlete, start: props.start },
          "*",
          [port2],
        );
      }}
    />
  );
}
