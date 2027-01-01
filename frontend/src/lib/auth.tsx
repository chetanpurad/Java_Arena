import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, ApiError } from './api';
import { Spinner } from '@/components/ui';

export interface Department { id: number; name: string; code: string }

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'student' | 'faculty' | 'admin';
  is_active: boolean;
  department: Department | null;
  usn: string | null;
  semester: number | null;
  section: string;
  designation: string;
  /** The administrator allows this person examinations only (the server enforces it). */
  exams_only: boolean;
  created_at: string;
  last_login: string | null;
  last_seen_at: string | null;
}

interface AuthValue {
  user: User | null;
  loading: boolean;
  /** `identifier` is the USN for students and the email for faculty. */
  login: (email: string, password: string, portal: 'student' | 'faculty', remember: boolean, gate?: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

// Faculty sign in at a hidden address (/portal/<key>). A faculty member's own browser remembers
// it after a successful sign-in so "Sign out" can bring them back to the right page.
const DOOR_KEY = 'javaarena-faculty-door';
const rememberFacultyDoor = (key: string) => { try { localStorage.setItem(DOOR_KEY, key); } catch { /* ignore */ } };
export function facultyLoginPath() {
  try {
    const key = localStorage.getItem(DOOR_KEY);
    if (key) return `/portal/${encodeURIComponent(key)}`;
  } catch { /* ignore */ }
  return '/login';      // unknown visitors are never pointed at the faculty page
}

export const homeFor = (user: User) => (user.role === 'student' ? '/student' : '/faculty');
export const isFaculty = (user: User | null) => !!user && user.role !== 'student';

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery<User | null>({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api.get<User>('/api/auth/me/');
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // The API client raises this when the session cookie is no longer valid.
  useEffect(() => {
    const onExpired = () => qc.setQueryData(['me'], null);
    window.addEventListener('javaarena:unauthenticated', onExpired);
    return () => window.removeEventListener('javaarena:unauthenticated', onExpired);
  }, [qc]);

  // Never show one account's cached data to the next account on the same browser.
  const dropOtherData = () => qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });

  const value: AuthValue = {
    user: me.data ?? null,
    // While the server cannot be reached we do not know who is signed in: keep waiting rather than
    // sending a signed-in person to the sign-in page.
    loading: me.isLoading || (me.data === undefined && me.error instanceof ApiError && me.error.status === 0),
    login: async (email, password, portal, remember, gate) => {
      const user = await api.post<User>('/api/auth/login/', { [portal === 'student' ? 'usn' : 'email']: email, password, portal, remember, gate });
      if (portal === 'faculty' && gate) rememberFacultyDoor(gate);
      // Update the session query in place (do NOT clear the whole cache: that would detach the
      // mounted 'me' observer and the app would keep thinking nobody is signed in).
      qc.setQueryData(['me'], user);
      dropOtherData();
      return user;
    },
    logout: async () => {
      try { await api.post('/api/auth/logout/'); } finally {
        qc.setQueryData(['me'], null);
        dropOtherData();
      }
    },
    setUser: (u) => qc.setQueryData(['me'], u),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

function FullPageLoader() {
  return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
}

/**
 * Route guard. This only decides what the UI shows - every API endpoint
 * independently enforces the role on the server.
 */
export function RequireRole({ area }: { area: 'student' | 'faculty' }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to={area === 'faculty' ? facultyLoginPath() : '/login'} state={{ from: location.pathname }} replace />;
  const allowed = area === 'student' ? user.role === 'student' : user.role !== 'student';
  if (!allowed) return <Navigate to={homeFor(user)} replace />;
  return <Outlet />;
}

/** Pages for people who are allowed everything; others are sent to their start page. */
export function FullAccess() {
  const { user } = useAuth();
  return user?.exams_only ? <Navigate to={homeFor(user)} replace /> : <Outlet />;
}

/** Sends signed-in users away from login / register pages. */
export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return <Outlet />;
}
