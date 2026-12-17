import { Link, useLocation, useNavigate } from "react-router-dom";
import { UserRound, ClipboardList } from "lucide-react";
import { HoopJournalBrand } from "@/components/HoopJournalBrand";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { MODE_METADATA_KEY, MY_GAME, startMode, type Mode, type ModePreference } from "./modePreference";


const options = [
  {
    mode: "player" as const,
    name: "My Game",
    tryLabel: "Try My Game",
    to: MY_GAME,
    Icon: UserRound,
    detail: "Track my stats",
  },
  {
    mode: "courtside" as const,
    name: "Courtside",
    tryLabel: "Try Courtside Mode",
    to: "/mode/courtside",
    Icon: ClipboardList,
    detail: "Track a team",
  },
];

export function ModeSwitch({ court = false }: { court?: boolean }) {
  return (
    <nav
      aria-label="Hoop Journal mode"
      className="flex shrink-0 justify-center bg-card text-foreground border-b border-border"
    >
      {options.map(({ name, to, Icon }, i) => (
        <Link
          key={name}
          to={to}
          aria-current={+court === i ? "page" : undefined}
          className="flex min-h-11 flex-1 max-w-xs items-center justify-center gap-2 text-sm font-bold border-b-2 border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-secondary aria-[current=page]:text-foreground"
        >
          <Icon size={17} aria-hidden />
          {name}
        </Link>
      ))}
    </nav>
  );
}

function useModeSelection(preference: ModePreference | null) {
  const navigate = useNavigate();
  const location = useLocation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const select = async (mode: Mode) => {
    setSaving(true);
    setError("");
    try {
      const { error: failure } = await supabase.auth.updateUser({
        data: { [MODE_METADATA_KEY]: startMode(preference, mode) },
      });
      if (failure) throw failure;
      const to = options.find(option => option.mode === mode)!.to;
      const courtSearch = mode === "courtside" && location.pathname === "/mode/courtside" ? location.search : "";
      navigate(to + courtSearch, { replace: true, state: mode === "player" ? location.state : undefined });
    } catch {
      setError("Your mode wasn’t saved. Please try again.");
      setSaving(false);
    }
  };
  return { select, saving, error };
}

export function ModeChooser() {
  const { select, saving, error } = useModeSelection(null);
  return (
    <main className="min-h-[100dvh] bg-background text-foreground flex items-center justify-center px-5">
      <div className="w-full max-w-3xl py-10">
        <HoopJournalBrand />
        <h1 className="text-3xl font-bold tracking-tight mt-10 mb-5">
          How do you want to start?
        </h1>
        <p className="text-muted-foreground mb-5">Pick one now. You can try the other later.</p>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {options.map(({ name, mode, Icon, detail }) => (
            <button
              key={name}
              type="button"
              disabled={saving}
              onClick={() => void select(mode)}
              className="text-left group rounded-xl border border-border bg-card hover:border-primary focus-visible:border-primary p-4 sm:p-8"
            >
              <Icon size={30} className="text-primary" aria-hidden />
              <h2 className="text-xl sm:text-3xl font-bold mt-3">{detail}</h2>
              <p className="text-muted-foreground text-sm mt-2">{name}</p>
            </button>
          ))}
        </div>
        {error && <p role="alert" className="mt-4">{error}</p>}
      </div>
    </main>
  );
}


export function TryMode({ mode, preference }: { mode: Mode; preference: ModePreference }) {
  const { select, saving, error } = useModeSelection(preference);
  const option = options.find(item => item.mode === mode)!;
  const { Icon } = option;
  return (
    <section className="flex flex-1 items-center justify-center bg-background p-6 text-foreground">
      <div className="max-w-md text-center">
        <Icon size={36} className="mx-auto text-primary" aria-hidden />
        <h1 className="mt-4 text-2xl font-bold">{option.tryLabel}</h1>
        <p className="mt-3 text-muted-foreground">{option.detail}. Your starting mode stays the same.</p>
        <button type="button" disabled={saving} onClick={() => void select(mode)} className="mt-5 rounded-lg bg-primary px-5 py-3 font-bold text-primary-foreground">
          {option.tryLabel}
        </button>
        {error && <p role="alert" className="mt-4">{error}</p>}
      </div>
    </section>
  );
}
