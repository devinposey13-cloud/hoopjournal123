export type Mode = "player" | "courtside";
export type ModePreference = { home: Mode; player: boolean; courtside: boolean };
export const MODE_METADATA_KEY = "hoop_journal_modes_v1";
// The My Game dashboard's own address. "/" alone means "my starting mode", which is
// Courtside for some accounts, so every link that stays inside My Game uses this one.
export const MY_GAME = "/?mode=player";

export function readModePreference(metadata: Record<string, unknown> | undefined): ModePreference | null {
  const value = metadata?.[MODE_METADATA_KEY];
  if (!value || typeof value !== "object" || !("home" in value)) return null;
  const home = value.home;
  if (home !== "player" && home !== "courtside") return null;
  return {
    home,
    player: home === "player" || ("player" in value && value.player === true),
    courtside: home === "courtside" || ("courtside" in value && value.courtside === true),
  };
}

export function startMode(preference: ModePreference | null, mode: Mode): ModePreference {
  return {
    home: preference?.home ?? mode,
    player: preference?.player === true || mode === "player",
    courtside: preference?.courtside === true || mode === "courtside",
  };
}

const authParameters = new Set(["postAuth", "watchdog", "fallback", "ts", "signin"]);
export function chooseHomeMode(location: { search: string; hash: string; state: unknown }, preference: ModePreference | null): Mode | "choose" | "try-player" {
  if (!preference) return "choose";
  const params = new URLSearchParams(location.search);
  const explicitPlayer = location.state || location.hash || [...params.keys()].some(key => !authParameters.has(key));
  if (!explicitPlayer) return preference.home;
  return preference.player ? "player" : "try-player";
}
