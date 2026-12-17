import { describe, expect, it } from "vitest";
import { chooseHomeMode, MODE_METADATA_KEY, MY_GAME, readModePreference, startMode } from "./modePreference";

const root = { search: "", hash: "", state: null };
describe("account setup mode selection", () => {
  it("shows an initial choice even on an OAuth return", () => {
    expect(chooseHomeMode(root, null)).toBe("choose");
    expect(chooseHomeMode({...root,search:"?postAuth=1&fallback=1&ts=7"}, null)).toBe("choose");
  });
  it.each(["player","courtside"] as const)("opens %s as the default without starting the other mode", (mode) => {
    const selected=startMode(null,mode);
    expect(chooseHomeMode(root,selected)).toBe(mode);
    expect(selected[mode === "player" ? "courtside" : "player"]).toBe(false);
  });
  it("does not change the home mode when the other is started", () => {
    const one=startMode(null,"courtside");
    expect(chooseHomeMode({...root,search:"?mode=player"},one)).toBe("try-player");
    const both=startMode(one,"player");
    expect(chooseHomeMode({...root,search:"?mode=player"},both)).toBe("player");
    expect(chooseHomeMode(root,both)).toBe("courtside");
    expect(startMode(startMode(null,"player"),"courtside").home).toBe("player");
  });
  it("reads the preference on another device from the signed-in account", () => {
    const preference=startMode(startMode(null,"player"),"courtside");
    expect(readModePreference({[MODE_METADATA_KEY]:preference})).toEqual(preference);
    expect(readModePreference({[MODE_METADATA_KEY]:{home:"invalid"}})).toBeNull();
  });
  it("keeps the My Game dashboard link in My Game for an account that starts in Courtside", () => {
    const preference=startMode(startMode(null,"courtside"),"player");
    const link=new URL(MY_GAME,"https://app.test");
    expect(link.pathname).toBe("/");
    expect(chooseHomeMode({search:link.search,hash:link.hash,state:null},preference)).toBe("player");
    expect(chooseHomeMode(root,preference)).toBe("courtside");
  });
  it("preserves Player action links once Player is enabled", () => {
    const preference=startMode(startMode(null,"courtside"),"player");
    expect(chooseHomeMode({...root,state:{openLiveStats:true}},preference)).toBe("player");
  });
});
