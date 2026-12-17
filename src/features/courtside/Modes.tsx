import { Link, Navigate, useLocation } from "react-router-dom";
import { UserRound, ClipboardList } from "lucide-react";
import { HoopJournalBrand } from "@/components/HoopJournalBrand";
import type { ReactNode } from "react";

const options = [
  {
    name: "Player",
    to: "/?mode=player",
    Icon: UserRound,
    detail: "My journal, practice and progress",
  },
  {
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
          onClick={() => {
            try {
              sessionStorage.removeItem("hj:courtside:login");
            } catch {
              /* optional */
            }
          }}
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

// Preserve existing deep links, callbacks and internal navigation back to Player.
export function ModeHome({ children }: { children: ReactNode }) {
  const location = useLocation();
  // OAuth completes at Hoop Journal's root. Preserve the user's mode for that trip.
  let returning = false;
  try {
    returning =
      Number(sessionStorage.getItem("hj:courtside:login")) > Date.now();
  } catch {
    /* webview storage disabled */
  }
  if (
    returning &&
    !location.hash &&
    !location.state &&
    (!location.search || new URLSearchParams(location.search).has("postAuth"))
  )
    return <Navigate replace to="/mode/courtside" />;
  if (
    location.search ||
    location.hash ||
    location.state ||
    location.key !== "default"
  )
    return <>{children}</>;
  return (
    <main className="min-h-[100dvh] bg-black text-white flex items-center justify-center px-5">
      <div className="w-full max-w-3xl py-10">
        <HoopJournalBrand />
        <h1 className="text-3xl font-bold tracking-tight mt-10 mb-5">
          Choose your mode
        </h1>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {options.map(({ name, to, Icon, detail }) => (
            <Link
              key={name}
              to={to}
              className="group rounded-xl border border-white/20 bg-zinc-950 hover:border-[#ff805e] focus-visible:border-[#ff805e] p-4 sm:p-8"
            >
              <Icon size={30} className="text-[#ff805e]" aria-hidden />
              <h2 className="text-xl sm:text-3xl font-bold mt-8">{name}</h2>
              <p className="text-zinc-400 text-sm mt-2">{detail}</p>
            </Link>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 text-center text-sm text-zinc-300">
          <Link className="py-5" to="/demo">
            Try Player
          </Link>
          <Link className="py-5" to="/mode/courtside/sample">
            Try Courtside
          </Link>
        </div>
      </div>
    </main>
  );
}
