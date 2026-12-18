/**
 * What students and faculty see when the site cannot answer - it is starting, restarting, very
 * busy, or the connection dropped - instead of a page that loads forever or a blank screen.
 * The page checks the server every few seconds and carries on by itself when it is back.
 */
import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { Loader2, WifiOff } from 'lucide-react';
import { pingServer, serverStatus } from '../lib/server';

const CHECK_EVERY_MS = 3000;

function useSeconds(running: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) { setSeconds(0); return; }
    const started = Date.now();
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return seconds;
}

export function WaitingPage({ seconds, title, children }: { seconds: number; title?: string; children?: ReactNode }) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return (
    <div role="alert" aria-live="assertive" className="fixed inset-0 z-[200] grid place-items-center bg-bg p-6">
      <div className="w-full max-w-md rounded-xl border border-ink bg-surface p-8 text-center">
        {offline
          ? <WifiOff className="mx-auto h-9 w-9 text-warning" aria-hidden />
          : <Loader2 className="mx-auto h-9 w-9 animate-spin text-fg" aria-hidden />}
        <h1 className="mt-5 text-2xl font-extrabold text-fg">{title ?? (offline ? 'No internet connection' : 'Please wait')}</h1>
        <p className="mt-2 text-sm leading-6 text-dim">
          {children ?? (offline
            ? 'This computer is not connected to the internet. Check the Wi-Fi or network cable.'
            : 'JavaArena is starting or is very busy right now.')}
        </p>
        <p className="mt-4 rounded-md bg-subtle px-3 py-2 text-sm font-medium text-fg">
          This page will continue by itself. Do not refresh or close it.
        </p>
        <p className="mt-4 text-xs text-faint">
          {seconds < 60
            ? `Checking again every few seconds… waited ${seconds} s`
            : `Still trying… waited ${Math.floor(seconds / 60)} min ${seconds % 60} s. If this continues, tell your faculty.`}
        </p>
      </div>
    </div>
  );
}

/** Shown inside an examination instead of the full page, so the student can keep working. */
function WaitingBanner() {
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[200] flex items-center justify-center gap-2 bg-warning px-4 py-1.5 text-center text-sm font-medium text-white">
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
      The server is not answering. Keep working: your answers are kept on this computer and are sent when it returns. Do not refresh.
    </div>
  );
}

export function ServerWaiting() {
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const unreachable = useSyncExternalStore(serverStatus.subscribe, serverStatus.unreachable);
  // A single failed request is not shown at once: only when a direct check also fails.
  const [confirmed, setConfirmed] = useState(false);
  const seconds = useSeconds(confirmed);
  const wasDown = useRef(false);

  useEffect(() => {
    if (!unreachable) {
      setConfirmed(false);
      if (wasDown.current) {
        wasDown.current = false;
        qc.invalidateQueries();              // the server is back: load whatever failed while it was away
      }
      return;
    }
    wasDown.current = true;
    let stopped = false;
    let timer = 0;
    const check = async () => {
      const up = await pingServer();
      if (stopped) return;
      if (up) { serverStatus.reportReachable(); return; }
      setConfirmed(true);
      timer = window.setTimeout(check, CHECK_EVERY_MS);
    };
    check();
    const onOnline = () => { window.clearTimeout(timer); check(); };
    window.addEventListener('online', onOnline);
    return () => { stopped = true; window.clearTimeout(timer); window.removeEventListener('online', onOnline); };
  }, [unreachable, qc]);

  if (!unreachable || !confirmed) return null;
  return pathname.startsWith('/student/exams/attempt/') ? <WaitingBanner /> : <WaitingPage seconds={seconds} />;
}

const RELOADS_KEY = 'javaarena-auto-reloads';

/** At most a few automatic reloads in a short time, so a real fault cannot reload the page for ever. */
function mayReload() {
  try {
    const now = Date.now();
    const recent = (JSON.parse(sessionStorage.getItem(RELOADS_KEY) || '[]') as number[]).filter((t) => now - t < 120_000);
    if (recent.length >= 3) return false;
    sessionStorage.setItem(RELOADS_KEY, JSON.stringify([...recent, now]));
    return true;
  } catch {
    return false;
  }
}

function CrashPage({ error }: { error: Error }) {
  // A part of the site failed to load (typically while the server was restarting) or a page broke.
  // Wait for the server, then load the site afresh - work in an examination is saved on the server
  // and on this computer, so nothing is lost.
  const loadFailure = /dynamically imported module|Failed to fetch|Importing a module script failed|Loading chunk/i.test(error.message);
  const [gaveUp, setGaveUp] = useState(false);
  const seconds = useSeconds(!gaveUp);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const check = async () => {
      const up = await pingServer();
      if (stopped) return;
      if (up) {
        if (mayReload()) window.location.reload();
        else setGaveUp(true);
        return;
      }
      timer = window.setTimeout(check, CHECK_EVERY_MS);
    };
    timer = window.setTimeout(check, loadFailure ? 500 : 2500);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [loadFailure]);

  if (gaveUp) {
    return (
      <div role="alert" className="fixed inset-0 z-[200] grid place-items-center bg-bg p-6">
        <div className="w-full max-w-md rounded-xl border border-ink bg-surface p-8 text-center">
          <h1 className="text-lg font-semibold text-fg">This page could not be shown</h1>
          <p className="mt-2 text-sm leading-6 text-dim">Press the button to try again. If it keeps happening, tell your faculty what you were doing.</p>
          <button type="button" onClick={() => window.location.reload()}
            className="mt-5 rounded-md border border-ink bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:brightness-95">Try again</button>
        </div>
      </div>
    );
  }
  return (
    <WaitingPage seconds={seconds} title="Please wait">
      {loadFailure ? 'JavaArena is starting or is very busy right now.' : 'This page ran into a problem and is being loaded again.'}
    </WaitingPage>
  );
}

/** Catches a broken or half-loaded page so nobody is left looking at a blank screen. */
export class CrashBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown) {
    console.error('JavaArena page failed:', error);
  }

  render() {
    return this.state.error ? <CrashPage error={this.state.error} /> : this.props.children;
  }
}
