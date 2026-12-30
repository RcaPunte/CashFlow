import * as React from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpen,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Target,
  User,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthProvider';
import { deriveDisplayName, initialsFor } from '@/features/auth/authUtils';
import { YearSelector } from '@/components/YearSelector';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/**
 * Port of the post-login shell (`home/home_screen.dart`, a `CupertinoTabScaffold`)
 * with the same 4 tabs in the same order (project_docs.md §2.5.3):
 *   0 Cashbook → `/`   1 Ledger → `/ledger`   2 Accounts → `/accounts`   3 Budget → `/budget`
 *
 * The tab bar stays mounted across those routes; `<Outlet/>` renders the tab.
 */
const TABS = [
  { to: '/', label: 'Cashbook', icon: LayoutDashboard, end: true },
  { to: '/ledger', label: 'Ledger', icon: BookOpen, end: false },
  { to: '/accounts', label: 'Accounts', icon: Wallet, end: false },
  { to: '/budget', label: 'Budget', icon: Target, end: false },
] as const;

const SECONDARY_LINKS = [
  { to: '/cashbook', label: 'Cash book', icon: BookOpen },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/import', label: 'Import', icon: FileSpreadsheet },
] as const;

export function AppShell() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [signingOut, setSigningOut] = React.useState(false);

  const displayName = deriveDisplayName(user);
  const initials = initialsFor(user);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  // __APPSHELL_PROFILE_MENU__
  const profileMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account" className="rounded-full">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
            {initials}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate font-normal">
          <span className="block truncate text-sm font-medium text-foreground">{displayName}</span>
          <span className="block truncate text-xs text-muted-foreground">{user?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <User />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => void handleSignOut()} disabled={signingOut}>
          <LogOut />
          {signingOut ? 'Signing out…' : 'Log out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );


  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <PieChart className="h-4 w-4" />
            </span>
            <span className="hidden sm:inline">CashFlow</span>
          </Link>

          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-secondary text-secondary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )
                }
              >
                {tab.label}
              </NavLink>
            ))}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="text-muted-foreground">
                  More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {SECONDARY_LINKS.map((link) => (
                  <DropdownMenuItem key={link.to} asChild>
                    <Link to={link.to}>
                      <link.icon />
                      {link.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <YearSelector />
            {profileMenu}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 md:pb-10">
        <Outlet />
      </main>

      <MobileTabBar pathname={location.pathname} onSignOut={handleSignOut} />
    </div>
  );
}

interface MobileTabBarProps {
  pathname: string;
  onSignOut: () => void;
}

/**
 * Bottom tab bar for small screens — the `CupertinoTabBar` analog. Carries the
 * same 4 tabs plus a "More" sheet for Reports / Import / Profile / Logout.
 */
function MobileTabBar({ pathname, onSignOut }: MobileTabBarProps) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur md:hidden">
      <div className="grid grid-cols-5">
        {TABS.map((tab) => {
          const isActive = tab.end ? pathname === tab.to : pathname.startsWith(tab.to);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={cn(
                'flex flex-col items-center gap-1 py-2 text-[11px] font-medium',
                isActive ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <tab.icon className="h-5 w-5" />
              {tab.label}
            </Link>
          );
        })}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground"
            >
              <Menu className="h-5 w-5" />
              More
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="mb-2 w-52">
            {SECONDARY_LINKS.map((link) => (
              <DropdownMenuItem key={link.to} asChild>
                <Link to={link.to}>
                  <link.icon />
                  {link.label}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/profile">
                <User />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem destructive onSelect={onSignOut}>
              <LogOut />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
