/**
 * Whether the server can be reached right now. The API client reports every request here; when
 * one fails because the site is starting, restarting or unreachable, the waiting page
 * (components/ServerWaiting.tsx) takes over until the server answers again.
 */
type Listener = () => void;

let unreachable = false;
const listeners = new Set<Listener>();

const emit = () => listeners.forEach((l) => l());

export const serverStatus = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  unreachable: () => unreachable,
  reportUnreachable() {
    if (!unreachable) { unreachable = true; emit(); }
  },
  reportReachable() {
    if (unreachable) { unreachable = false; emit(); }
  },
};

/**
 * True when a response means "the site itself is not available" (as opposed to an ordinary error
 * the page should show). Our own API always answers in JSON, so a gateway page from the hosting
 * platform - "service unavailable", "bad gateway" - is recognised by not being JSON.
 */
export function isOutage(status: number, isJson: boolean) {
  return status === 0 || ((status === 502 || status === 503 || status === 504) && !isJson);
}

/** Ask the server directly whether it is up. Never throws. */
export async function pingServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/health/', { credentials: 'same-origin', cache: 'no-store' });
    return res.ok && !!res.headers.get('content-type')?.includes('application/json');
  } catch {
    return false;
  }
}
