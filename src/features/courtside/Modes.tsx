import { Link, useLocation, useNavigate } from "react-router-dom";
import { UserRound, ClipboardList } from "lucide-react";
import { HoopJournalBrand } from "@/components/HoopJournalBrand";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { MODE_METADATA_KEY, startMode, type Mode, type ModePreference } from "./modePreference";


const options = [
  {
    mode: "player" as const,
    name: "Player",
    to: "/?mode=player",
    Icon: UserRound,
    detail: "My journal, practice and progress",
  },
  {
    mode: "courtside" as const,
    name: "Courtside",
    to: "/mode/courtside",
    Icon: ClipboardList,
    detail: "Team scoring, coaching and parent access",
  },
];

export function ModeSwitch({ court = false }: { court?: boolean }) {
  return (
    <nav
      aria-label="Hoop Journal mode"
      className="flex shrink-0 justify-center bg-black text-white border-b border-white/15"
    >
      {options.map(({ name, to, Icon }, i) => (
        <Link
          key={name}
          to={to}
          aria-current={+court === i ? "page" : undefined}
          className="flex min-h-11 flex-1 max-w-xs items-center justify-center gap-2 text-sm font-bold border-b-2 border-transparent aria-[current=page]:border-[#ff805e] aria-[current=page]:bg-white/10"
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
    <main className="min-h-[100dvh] bg-black text-white flex items-center justify-center px-5">
      <div className="w-full max-w-3xl py-10">
        <HoopJournalBrand />
        <h1 className="text-3xl font-bold tracking-tight mt-10 mb-5">
          Choose your starting mode
        </h1>
        <p className="text-zinc-300 mb-5">This is where Hoop Journal will open. You can try the other mode anytime.</p>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {options.map(({ name, mode, Icon, detail }) => (
            <button
              key={name}
              type="button"
              disabled={saving}
              onClick={() => void select(mode)}
              className="text-left group rounded-xl border border-white/20 bg-zinc-950 hover:border-[#ff805e] focus-visible:border-[#ff805e] p-4 sm:p-8"
            >
              <Icon size={30} className="text-[#ff805e]" aria-hidden />
              <h2 className="text-xl sm:text-3xl font-bold mt-8">{name}</h2>
              <p className="text-zinc-400 text-sm mt-2">{detail}</p>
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
    <section className="flex flex-1 items-center justify-center bg-black p-6 text-white">
      <div className="max-w-md text-center">
        <Icon size={36} className="mx-auto text-[#ff805e]" aria-hidden />
        <h1 className="mt-4 text-2xl font-bold">{option.name} Mode</h1>
        <p className="mt-3 text-zinc-300">{option.detail}. Setting up this mode is optional and won’t change where Hoop Journal opens.</p>
        <button type="button" disabled={saving} onClick={() => void select(mode)} className="mt-5 rounded-lg bg-[#ff805e] px-5 py-3 font-bold text-black">
          Try {option.name} Mode
        </button>
        {error && <p role="alert" className="mt-4">{error}</p>}
      </div>
    </section>
  );
}
