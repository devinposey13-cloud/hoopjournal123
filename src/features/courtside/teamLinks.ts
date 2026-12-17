// Invitation and join links for Courtside teams. A link opened while signed out
// is remembered on this device so it survives the normal sign-in screens.
export type TeamLink = { kind: "invite" | "join"; value: string };

const KEY = "hj:courtside:team-link";
const KEEP_MS = 24 * 60 * 60 * 1000;

export const normalizeCode = (input: string) =>
  input.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 32);
export const formatCode = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");

export function parseTeamLink(search: string): TeamLink | null {
  const params = new URLSearchParams(search);
  const invite = params.get("invite")?.trim();
  if (invite) return { kind: "invite", value: invite.slice(0, 128) };
  const join = normalizeCode(params.get("join") || "");
  return join ? { kind: "join", value: join } : null;
}

export function rememberTeamLink(link: TeamLink, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...link, at: now }));
  } catch {
    /* storage may be unavailable; the link still works while this page is open */
  }
}
export function forgetTeamLink() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}
export function readTeamLink(now = Date.now()): TeamLink | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!saved) return null;
    const fresh = typeof saved.at === "number" && now - saved.at >= 0 && now - saved.at < KEEP_MS;
    const valid = (saved.kind === "invite" || saved.kind === "join") && typeof saved.value === "string" && saved.value;
    if (fresh && valid) return { kind: saved.kind, value: saved.value };
    forgetTeamLink();
  } catch {
    /* unreadable entries are ignored */
  }
  return null;
}

export const inviteUrl = (origin: string, token: string) =>
  `${origin}/mode/courtside?invite=${encodeURIComponent(token)}`;
export const joinUrl = (origin: string, code: string) =>
  `${origin}/mode/courtside?join=${encodeURIComponent(code)}`;

const messages: Record<string, string> = {
  "Join code not recognised": "That team code wasn’t recognised. Check it with the team and try again.",
  "You already manage this team": "You already manage this team.",
  "You already have access to this team": "You already have access to this team.",
  "Too many open requests": "You have 10 requests waiting. Cancel one, or wait for a reply, before asking again.",
  "Team is not taking requests": "This team has too many requests waiting. Try again later.",
  "Invitation unavailable":
    "This invitation link can’t be used. It may have expired, been used already or been turned off, or it was made for a different email than the one you’re signed in with. Ask the team for a new link.",
  "Too many open invitations": "This team has 50 open invitations. Turn some off first.",
  "Check team, athlete and email": "Check the email address. You can’t add your own account.",
  "Request unavailable": "That request is no longer waiting.",
  "Team unavailable": "Wait for this team to finish saving, then try again.",
  "Verified account required": "Verify your sign-in email to use Courtside teams.",
  "Account unavailable": "Your account can’t use Courtside teams right now.",
};
export function explain(error: unknown) {
  const text = error instanceof Error ? error.message : "";
  return messages[text] || "Something went wrong. Check your connection and try again.";
}
