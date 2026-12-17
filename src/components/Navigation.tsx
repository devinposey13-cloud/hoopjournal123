import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Gamepad2, Settings, Shield, CalendarRange, UserCircle, LogOut, UserPlus, HelpCircle, Zap } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { ModeSwitch } from '@/features/courtside/Modes';
import { MY_GAME } from '@/features/courtside/modePreference';
import { linkish, strip, tab, tabs, type, wrap } from '@/features/courtside/ui';
import { MoreMenu } from './MoreMenu';
import { HoopJournalBrand } from '@/components/HoopJournalBrand';
import { SeasonSelector } from './SeasonSelector';
import { ProfileSelector } from './profile/ProfileSelector';
import { AddProfileDialog } from './profile/AddProfileDialog';
import { FeedbackDialog } from './FeedbackDialog';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Season } from '@/types/basketball';
import { useAuth } from '@/hooks/useAuth';
import { useActiveProfile } from '@/hooks/useActiveProfile';
import { useBroadcastCount } from '@/hooks/useBroadcastCount';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';

export type Tab = 'dashboard' | 'log' | 'progress' | 'games' | 'stats' | 'schedule' | 'minigames' | 'coach' | 'settings' | 'admin' | 'profile' | 'quickmode';

interface NavigationProps {
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
  seasons: Season[];
  activeSeason: Season | null;
  onSeasonChange: (seasonId: string) => void;
  onCreateSeason: (name: string) => Promise<void>;
  onDeleteSeason?: (seasonId: string) => Promise<boolean>;
  isAdmin?: boolean;
  adminNotificationCount?: number;
  onProfileCreated?: (profileId: string) => void;
}

// The menu row, in the same order on every screen size. Log and Progress have their own addresses.
const primaryTabs: { id: Tab; label: string; route?: string }[] = [
  { id: 'dashboard', label: 'Dashboard', route: MY_GAME },
  { id: 'log', label: 'Log', route: '/log/history' },
  { id: 'progress', label: 'Progress', route: '/progress/overview' },
  { id: 'coach', label: 'Coach' },
];

// Helper to check if a tab is in the "More" menu
const isMoreTab = (tab: Tab): boolean => {
  return ['profile', 'minigames', 'settings', 'admin', 'quickmode'].includes(tab);
};

// Map display tabs to actual tabs
const getActualTab = (tabId: Tab): Tab => {
  if (tabId === 'log') return 'games';
  if (tabId === 'progress') return 'stats';
  return tabId;
};

// Map actual tabs to display tabs for highlighting
const getDisplayTab = (actualTab: Tab): Tab => {
  if (actualTab === 'games') return 'log';
  if (actualTab === 'stats') return 'progress';
  return actualTab;
};

export function Navigation({ 
  activeTab, 
  onTabChange,
  seasons,
  activeSeason,
  onSeasonChange,
  onCreateSeason,
  onDeleteSeason,
  isAdmin = false,
  adminNotificationCount = 0,
  onProfileCreated,
}: NavigationProps) {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showAddProfileDialog, setShowAddProfileDialog] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useAuth();
  const { activeProfile, hasMultipleProfiles } = useActiveProfile();
  const broadcastCount = useBroadcastCount();
  const isMobile = useIsMobile();

  // Derive display values from active profile
  const displayName = activeProfile?.display_name || activeProfile?.name || 'Player';
  const positionShort = activeProfile?.position
    ? activeProfile.position.replace('Point Guard', 'PG').replace('Shooting Guard', 'SG').replace('Combo Guard', 'CG').replace('Small Forward', 'SF').replace('Power Forward', 'PF').replace('Center', 'C')
    : '';
  const jerseyNumber = activeProfile?.number != null ? `#${activeProfile.number}` : '';
  const profileSubtitle = [positionShort, jerseyNumber].filter(Boolean).join(' · ');

  const handleSignOut = async () => {
    await signOut();
    setMoreMenuOpen(false);
  };

  const handleAddProfile = () => {
    setShowAddProfileDialog(true);
    setMoreMenuOpen(false);
  };

  const handleProfileCreated = (profileId: string) => {
    setShowAddProfileDialog(false);
    onProfileCreated?.(profileId);
  };

  // Check if we're on a /log or /progress route
  const isLogRoute = location.pathname.startsWith('/log');
  const isProgressRoute = location.pathname.startsWith('/progress');
  const displayActiveTab = isLogRoute ? 'log' : isProgressRoute ? 'progress' : getDisplayTab(activeTab);

  const handleTabClick = (tab: typeof primaryTabs[0]) => {
    // The dashboard page keeps its tabs in its own state. Every other page changes
    // address below, and telling it too would add the same address to history twice,
    // so Back would need two presses.
    if (!tab.route || location.pathname === '/') onTabChange(getActualTab(tab.id));
    // Scroll to top on every tab switch (iOS WKWebView compatible)
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    // Then navigate if there's a route
    if (tab.route) {
      navigate(tab.route);
    }
  };

  const handleMoreItemClick = (item: { id: Tab; route?: string; label?: string; icon?: unknown }) => {
    if (item.route) {
      navigate(item.route);
    } else {
      onTabChange(item.id);
    }
    setMoreMenuOpen(false);
  };

  const more = isMobile ? (
    <button
      type="button"
      className={cn(tab, 'relative')}
      aria-current={isMoreTab(activeTab) ? 'page' : undefined}
      onClick={() => setMoreMenuOpen(true)}
    >
      More
      {(broadcastCount > 0 || (isAdmin && adminNotificationCount > 0)) && (
        <span className="absolute right-0 top-2 h-2 w-2 rounded-full bg-destructive" aria-hidden />
      )}
    </button>
  ) : (
            <DropdownMenu open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
              <DropdownMenuTrigger asChild>
                <button type="button" className={tab} aria-current={isMoreTab(activeTab) ? 'page' : undefined}>
                  More
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent 
                align="end" 
                className="w-72 bg-popover border border-border shadow-lg z-50"
              >
                {/* Player Identity Header */}
                <div className="flex items-center gap-3 px-3 py-3">
                  <Avatar className="w-10 h-10 border-2 border-border">
                    <AvatarImage src={activeProfile?.avatar_url || undefined} alt={displayName} />
                    <AvatarFallback className="bg-muted text-muted-foreground text-sm font-bold">
                      {displayName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate">{displayName}</p>
                    {profileSubtitle && (
                      <p className="text-xs text-muted-foreground">{profileSubtitle}</p>
                    )}
                  </div>
                  {hasMultipleProfiles && (
                    <ProfileSelector onAddProfile={handleAddProfile} compact />
                  )}
                </div>

                <DropdownMenuSeparator />

                {/* PLAYER Section */}
                <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 py-1">
                  Player
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleMoreItemClick({ id: 'profile' as Tab, label: 'Profile', icon: UserCircle, route: '/profile' })}
                  className={cn('flex items-center gap-3 px-3 py-2.5 cursor-pointer', activeTab === 'profile' && 'bg-primary/10 text-primary')}
                >
                  <UserCircle className="w-4 h-4" />
                  <span>Profile</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleAddProfile}
                  className="flex items-center gap-3 px-3 py-2.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add Player</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                {/* APP Section */}
                <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 py-1">
                  App
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleMoreItemClick({ id: 'settings' as Tab, label: 'Settings', icon: Settings })}
                  className={cn('flex items-center gap-3 px-3 py-2.5 cursor-pointer', activeTab === 'settings' && 'bg-primary/10 text-primary')}
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleMoreItemClick({ id: 'minigames' as Tab, label: 'Play', icon: Gamepad2 })}
                  className={cn('flex items-center gap-3 px-3 py-2.5 cursor-pointer', activeTab === 'minigames' && 'bg-primary/10 text-primary')}
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Play</span>
                </DropdownMenuItem>
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <CalendarRange className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm flex-1">Season</span>
                  <SeasonSelector
                    seasons={seasons}
                    activeSeason={activeSeason}
                    onSeasonChange={onSeasonChange}
                    onCreateSeason={onCreateSeason}
                    onDeleteSeason={onDeleteSeason}
                  />
                </div>

                {/* ADMIN Section (conditional) */}
                {isAdmin && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 py-1">
                      Admin
                    </DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => handleMoreItemClick({ id: 'admin' as Tab, label: 'Admin Console', icon: Shield })}
                      className={cn('flex items-center gap-3 px-3 py-2.5 cursor-pointer', activeTab === 'admin' && 'bg-primary/10 text-primary')}
                    >
                      <Shield className="w-4 h-4" />
                      <span className="flex-1">Admin Console</span>
                      {adminNotificationCount > 0 && (
                        <Badge variant="destructive" className="h-5 min-w-5 flex items-center justify-center px-1 text-xs">
                          {adminNotificationCount > 99 ? '99+' : adminNotificationCount}
                        </Badge>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handleMoreItemClick({ id: 'quickmode' as Tab, label: 'Event Quick Mode', icon: Zap })}
                      className={cn('flex items-center gap-3 px-3 py-2.5 cursor-pointer', activeTab === 'quickmode' && 'bg-primary/10 text-primary')}
                    >
                      <Zap className="w-4 h-4" />
                      <span>Event Quick Mode</span>
                    </DropdownMenuItem>
                  </>
                )}

                <DropdownMenuSeparator />

                {/* SUPPORT Section */}
                <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 py-1">
                  Support
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => {
                    window.open('mailto:support@hoopjournal.me', '_blank');
                    setMoreMenuOpen(false);
                  }}
                  className="flex items-center gap-3 px-3 py-2.5 cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" />
                  <span>Help Center</span>
                </DropdownMenuItem>
                <div className="px-1 [&_button]:w-full [&_button]:justify-start [&_button]:gap-3 [&_button]:px-2 [&_button]:py-2.5 [&_button]:h-auto [&_button]:rounded-sm [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-foreground [&_button]:hover:bg-accent [&_button]:font-normal [&_button]:text-sm">
                  <FeedbackDialog />
                </div>

                <DropdownMenuSeparator />

                {/* ACCOUNT Section */}
                <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 py-1">
                  Account
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={handleSignOut}
                  className="flex items-center gap-3 px-3 py-2.5 cursor-pointer text-destructive focus:text-destructive focus:bg-destructive/10"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
  );
  const brand = (
    <span className="py-1.5">
      <HoopJournalBrand to={MY_GAME} />
    </span>
  );

  return (
    <>
      <header className={type + ' bg-background pt-[env(safe-area-inset-top)]'}>
        <ModeSwitch />
        {/* Who and which season, then the account actions: the same row Courtside uses for teams. */}
        <div className={strip}>
          {hasMultipleProfiles ? (
            <ProfileSelector onAddProfile={handleAddProfile} compact />
          ) : null}
          <span className="min-w-0 truncate py-2">
            {[displayName, activeSeason?.name].filter(Boolean).join(' · ')}
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-x-4">
            <button type="button" className={linkish} onClick={() => navigate('/notifications')}>
              Notifications{broadcastCount > 0 ? ` · ${broadcastCount > 99 ? '99+' : broadcastCount}` : ''}
            </button>
            <button type="button" className={linkish} onClick={() => void handleSignOut()}>
              Sign out
            </button>
          </span>
        </div>
        <div className={wrap + ' min-[681px]:hidden pt-2'}>{brand}</div>
      </header>
      {/* The menu row stays reachable while the page scrolls. */}
      <div className={type + ' sticky top-0 z-40 bg-background'}>
        <div className={wrap}>
          <div className="flex items-center justify-between gap-2.5 border-b border-border">
            <span className="max-[680px]:hidden">{brand}</span>
            <nav aria-label="My Game" className={tabs}>
              {primaryTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={tab}
                  aria-current={!isMoreTab(activeTab) && displayActiveTab === item.id ? 'page' : undefined}
                  onClick={() => handleTabClick(item)}
                >
                  {item.label}
                </button>
              ))}
              {more}
            </nav>
          </div>
        </div>
      </div>

      {isMobile && (
        <MoreMenu
          open={moreMenuOpen}
          onOpenChange={setMoreMenuOpen}
          onSelect={(next) => {
            onTabChange(next);
            setMoreMenuOpen(false);
          }}
          activeTab={activeTab}
          isAdmin={isAdmin}
          adminNotificationCount={adminNotificationCount}
          seasons={seasons}
          activeSeason={activeSeason}
          onSeasonChange={onSeasonChange}
          onCreateSeason={onCreateSeason}
          onDeleteSeason={onDeleteSeason}
          onProfileCreated={onProfileCreated}
        />
      )}

      {/* Add Profile Dialog */}
      <AddProfileDialog
        open={showAddProfileDialog}
        onOpenChange={setShowAddProfileDialog}
        onProfileCreated={handleProfileCreated}
      />
    </>
  );
}
