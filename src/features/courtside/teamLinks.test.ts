import { beforeEach, describe, expect, it } from "vitest";
import { forgetTeamLink, formatCode, inviteUrl, joinUrl, normalizeCode, parseTeamLink, readTeamLink, rememberTeamLink } from "./teamLinks";

const token = "ab".repeat(32);
describe("Courtside invitation and join links", () => {
  beforeEach(() => forgetTeamLink());
  it("reads an invitation or a join code from the address it was shared as", () => {
    expect(parseTeamLink(new URL(inviteUrl("https://app.invalid", token)).search)).toEqual({ kind: "invite", value: token });
    expect(parseTeamLink(new URL(joinUrl("https://app.invalid", "0123456789ABCDEF")).search)).toEqual({ kind: "join", value: "0123456789ABCDEF" });
    expect(parseTeamLink("?feed=abc")).toBeNull();
  });
  it("accepts a code however it is typed", () => {
    expect(normalizeCode(" 0123-4567 89ab-cdef ")).toBe("0123456789ABCDEF");
    expect(formatCode("0123456789ABCDEF")).toBe("0123-4567-89AB-CDEF");
    expect(parseTeamLink("?join=0123-4567-89ab-cdef")).toEqual({ kind: "join", value: "0123456789ABCDEF" });
  });
  it("keeps a link through sign-in for a day, then drops it", () => {
    const opened = 1_000_000;
    rememberTeamLink({ kind: "invite", value: token }, opened);
    expect(readTeamLink(opened + 23 * 60 * 60 * 1000)).toEqual({ kind: "invite", value: token });
    expect(readTeamLink(opened + 24 * 60 * 60 * 1000)).toBeNull();
    expect(readTeamLink(opened + 1)).toBeNull();
  });
  it("ignores anything else stored in its place", () => {
    localStorage.setItem("hj:courtside:team-link", JSON.stringify({ kind: "admin", value: "x", at: Date.now() }));
    expect(readTeamLink()).toBeNull();
    localStorage.setItem("hj:courtside:team-link", "not json");
    expect(readTeamLink()).toBeNull();
  });
});
