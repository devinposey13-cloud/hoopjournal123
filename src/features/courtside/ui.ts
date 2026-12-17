// Shared look for the Courtside screens that live outside the scorebook frame.
// Mirrors the standalone Courtside dashboard: black, compact, system type.
export const type = "[font-family:-apple-system,BlinkMacSystemFont,'Helvetica_Neue',Arial,sans-serif]";
export const wrap = "mx-auto w-full max-w-[1060px] px-[4%]";
export const linkish = "py-2 font-medium text-[#ddd] underline underline-offset-4 hover:text-white disabled:opacity-40";
export const field =
  "min-h-11 max-w-full rounded-[5px] border border-[#383838] bg-[#161616] px-3 text-base text-[#f1f1f1] placeholder:text-[#777]";
export const button = field + " font-semibold hover:bg-[#232323] disabled:opacity-40";
export const primary =
  "min-h-11 rounded-[5px] border border-[#f5f5f5] bg-[#f5f5f5] px-5 font-semibold text-[#090909] hover:bg-[#ddd] disabled:opacity-40";
export const section = "border-t border-[#303030] py-5";
export const heading = "text-xl font-bold tracking-[-0.04em]";
export const muted = "text-sm text-[#aaa]";
