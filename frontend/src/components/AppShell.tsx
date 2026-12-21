import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, ClipboardList, Code2, FileText, LayoutDashboard, ListChecks, LogOut, Monitor, Moon, Settings, Sun, Terminal, Trophy, Users, UsersRound, History, Menu as MenuIcon, User as UserIcon, type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { facultyLoginPath, useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Avatar, IconButton, Menu, MenuItem } from './ui';
import { playGoodbye } from './motion';

interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; adminOnly?: boolean }
interface NavGroup { title?: string; items: NavItem[] }

const FACULTY_NAV: NavGroup[] = [
  { items: [
    { to: '/faculty', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/faculty/students', label: 'Students', icon: Users },
  ] },
  { title: 'Assess', items: [
    { to: '/faculty/question-bank', label: 'Question Bank', icon: ListChecks },
    { to: '/faculty/problems', label: 'Coding Problems', icon: Code2 },
    { to: '/faculty/topic-progress', label: 'Topic Progress', icon: BarChart3 },
    { to: '/faculty/exams', label: 'Examinations', icon: ClipboardList },
    { to: '/faculty/results', label: 'Results', icon: Trophy },
  ] },
  { title: 'Account', items: [
    { to: '/faculty/team', label: 'Faculty Team', icon: UsersRound, adminOnly: true },
    { to: '/faculty/profile', label: 'Profile', icon: UserIcon },
    { to: '/faculty/settings', label: 'Settings', icon: Settings },
  ] },
];

const STUDENT_NAV: NavGroup[] = [
  { items: [{ to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true }] },
  { title: 'Practice', items: [
    { to: '/student/practice', label: 'Practice', icon: Terminal },
    { to: '/student/challenges', label: 'Coding Challenges', icon: Code2 },
  ] },
  { title: 'Assess', items: [
    { to: '/student/exams', label: 'Examinations', icon: ClipboardList },
    { to: '/student/submissions', label: 'My Submissions', icon: History },
    { to: '/student/results', label: 'My Results', icon: FileText },
  ] },
  { title: 'Account', items: [
    { to: '/student/profile', label: 'Profile', icon: UserIcon },
    { to: '/student/settings', label: 'Settings', icon: Settings },
  ] },
];

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-extrabold tracking-tight', className)}>
      <span className="grid h-7 w-7 place-items-center rounded-md border border-ink bg-[#191b16] text-white">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /><path d="M13.5 5l-3 14" className="stroke-accent" />
        </svg>
      </span>
      <span className="text-[1.0625rem]">Java<span className="marker">Arena</span></span>
    </span>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  return <IconButton key={theme} className="spin-once" icon={Icon} label={`Theme: ${theme}. Switch to ${next}`} onClick={() => setTheme(next)} />;
}

function Sidebar({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const { user } = useAuth();
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main">
      {groups.map((group, i) => (
        <div key={i}>
          {group.title && <div className="eyebrow mb-1.5 px-2.5">{group.title}</div>}
          <ul className="space-y-0.5">
            {group.items.filter((item) => !item.adminOnly || user?.role === 'admin').map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} onClick={onNavigate}
                  className={({ isActive }) => cn('nav-link group flex items-center gap-2.5 rounded-md border px-2.5 py-[0.4rem] text-sm font-medium transition-colors',
                    isActive ? 'pill-in border-ink bg-accent font-semibold text-accent-fg' : 'border-transparent text-dim hover:bg-subtle hover:text-fg')}>
                  {({ isActive }) => (<>
                    <item.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-accent-fg' : 'text-faint group-hover:text-dim')} />
                    {item.label}
                  </>)}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ area }: { area: 'faculty' | 'student' }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const groups = area === 'faculty' ? FACULTY_NAV : STUDENT_NAV;
  const base = `/${area}`;

  useEffect(() => setDrawer(false), [location.pathname]);

  // While solving a coding challenge the menu and top bar are hidden so the editor gets the whole screen.
  const focusMode = area === 'student' && /^\/student\/challenges\/[^/]+/.test(location.pathname);

  // Students cannot copy, cut, paste or drag text anywhere in the portal: they type their own code.
  useEffect(() => {
    if (area !== 'student') return;
    const block = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    const blockKeys = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (((e.ctrlKey || e.metaKey) && ['c', 'v', 'x'].includes(k)) || (e.shiftKey && k === 'insert')) block(e);
    };
    const types = ['copy', 'cut', 'paste', 'drop', 'dragstart', 'contextmenu'];
    types.forEach((t) => document.addEventListener(t, block, true));
    window.addEventListener('keydown', blockKeys, true);
    return () => {
      types.forEach((t) => document.removeEventListener(t, block, true));
      window.removeEventListener('keydown', blockKeys, true);
    };
  }, [area]);

  const signOut = async () => {
    playGoodbye((user?.full_name ?? '').split(' ')[0] || 'friend');
    await logout();
    navigate(area === 'faculty' ? facultyLoginPath() : '/login', { replace: true });
  };

  const brand = (
    <div className="flex h-14 shrink-0 items-center justify-between border-b border-ink px-4">
      <Link to={base}><Logo /></Link>
      <span className="rounded border border-strong px-1.5 py-0.5 text-2xs font-semibold uppercase tracking-wider text-dim">{area}</span>
    </div>
  );

  return (
    <div className={cn('flex h-screen overflow-hidden', area === 'student' && 'select-none')}>
      <aside className={cn('hidden w-60 shrink-0 flex-col border-r border-ink bg-bg', !focusMode && 'lg:flex')}>
        {brand}
        <Sidebar groups={groups} />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 animate-slide-up flex-col border-r border-ink bg-bg shadow-pop">
            {brand}
            <Sidebar groups={groups} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className={cn('h-14 shrink-0 items-center justify-between gap-3 border-b border-ink bg-bg px-4', focusMode ? 'hidden' : 'flex')}>
          <div className="flex items-center gap-2">
            <IconButton icon={MenuIcon} label="Open navigation" className="lg:hidden" onClick={() => setDrawer(true)} />
            <Link to={base} className="lg:hidden"><Logo /></Link>
          </div>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Menu trigger={
              <button type="button" className="flex items-center gap-2.5 rounded-md py-1 pl-1 pr-2 transition-colors hover:bg-subtle" aria-label="Account menu">
                <Avatar name={user?.full_name} className="h-7 w-7" />
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[10rem] truncate text-[0.8125rem] font-semibold leading-4">{user?.full_name}</span>
                  <span className="block text-2xs capitalize leading-4 text-faint">{user?.role}{user?.usn ? ` - ${user.usn}` : ''}</span>
                </span>
              </button>}>
              {(close) => (<>
                <div className="border-b px-2.5 pb-2 pt-1.5">
                  <div className="truncate text-sm font-medium">{user?.full_name}</div>
                  <div className="truncate text-xs text-faint">{user?.email}</div>
                </div>
                <div className="pt-1">
                  <MenuItem icon={UserIcon} onClick={() => { close(); navigate(`${base}/profile`); }}>Profile</MenuItem>
                  <MenuItem icon={Settings} onClick={() => { close(); navigate(`${base}/settings`); }}>Settings</MenuItem>
                  <MenuItem icon={LogOut} danger onClick={() => { close(); signOut(); }}>Sign out</MenuItem>
                </div>
              </>)}
            </Menu>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto"><Outlet /></main>
      </div>
    </div>
  );
}

/** Standard padded page container. Full-bleed screens (code workspace, learn) skip it. */
export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <div className={cn('mx-auto w-full animate-[rise_420ms_cubic-bezier(0.2,0.8,0.2,1)_both] px-4 py-6 sm:px-6 lg:px-8', wide ? 'max-w-[90rem]' : 'max-w-6xl', className)}>{children}</div>;
}
