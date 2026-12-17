import { Link } from 'react-router-dom';
import hoopJournalLogo from '@/assets/hoop-journal-logo-v2.png';
import { cn } from '@/lib/utils';

export function HoopJournalMark({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  return (
    <img src={hoopJournalLogo} alt={decorative ? '' : 'Hoop Journal'} className={cn('shrink-0 rounded-lg object-cover', className)} />
  );
}

/** `to` is where the mark leads: "/" unless the screen belongs to one mode. */
export function HoopJournalBrand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} aria-label="Hoop Journal home" className="inline-flex min-h-11 shrink-0 items-center gap-2.5">
      <HoopJournalMark decorative className="h-9 w-9 sm:h-10 sm:w-10" />
      <span className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
        Hoop<span className="text-primary"> Journal</span>
      </span>
    </Link>
  );
}

export function MobileJournalHeader() {
  return (
    <header className="courtside-nav border-b border-border px-4 py-1.5">
      <HoopJournalBrand />
    </header>
  );
}
