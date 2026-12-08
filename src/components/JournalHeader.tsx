import { cn } from '@/lib/utils';

interface JournalHeaderProps {
  playerName?: string;
  className?: string;
}

export function JournalHeader({ playerName, className }: JournalHeaderProps) {
  return (
    <header className={cn('courtside-hero px-5 py-7 sm:px-9 sm:py-10', className)}>
      <p className="courtside-highlight text-xs font-extrabold uppercase tracking-[0.16em]">Hoop Journal</p>
      <h1 className="mt-2 text-3xl font-black leading-tight text-white sm:text-5xl">Dashboard</h1>
      <p className="courtside-description mt-2 text-sm sm:text-base">
        {playerName ? `${playerName}’s basketball journal` : 'Your basketball journal'}
      </p>
    </header>
  );
}
