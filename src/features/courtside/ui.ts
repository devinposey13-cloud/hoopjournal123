// Shared look for the My Game and Courtside shells: Hoop Journal theme tokens
// (so light and dark both work), the Courtside dashboard's width, hairlines and type scale.
export const type = "font-sans";
export const wrap = "mx-auto w-full max-w-[1060px] px-[4%]";
export const linkish =
  "py-2 font-medium text-foreground/85 underline underline-offset-4 hover:text-foreground disabled:opacity-40";
export const field =
  "min-h-11 max-w-full rounded-md border border-input bg-card px-3 text-base text-foreground placeholder:text-muted-foreground";
export const button = field + " font-semibold hover:bg-secondary disabled:opacity-40";
export const primary =
  "min-h-11 rounded-md bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40";
export const section = "border-t border-border py-5";
export const heading = "text-xl font-bold tracking-[-0.04em]";
export const muted = "text-sm text-muted-foreground";
export const good = "text-[hsl(var(--chart-3))]";
export const bad = "text-destructive";
// Menu row shared by both modes: text tabs, the active one underlined in the primary colour.
export const tabs = "flex gap-[18px] max-[680px]:w-full max-[680px]:justify-between max-[680px]:gap-0";
export const tab =
  "min-h-[60px] px-1 text-[15px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground max-[680px]:min-h-[46px] aria-[current=page]:text-foreground aria-[current=page]:shadow-[inset_0_-3px_hsl(var(--primary))]";
export const strip = wrap + " flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground";
