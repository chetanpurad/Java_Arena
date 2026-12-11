/**
 * Programs run a few at a time on the server; the rest wait in a queue. Each run / submit sends a
 * ticket, and while it is in flight the browser asks where that ticket stands so the student sees
 * "3 programs ahead of you" instead of a page that looks frozen.
 */
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

interface QueueStatus { waiting: number; running: number; ahead: number | null; estimated_wait_seconds: number | null }

export function useRunQueue() {
  const [ticket, setTicket] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const status = useQuery({
    queryKey: ['run-queue', ticket], enabled: !!ticket, refetchInterval: 2000, retry: false, gcTime: 0,
    queryFn: () => api.get<QueueStatus>('/api/submissions/queue/', { ticket: ticket! }),
  });

  /** Call when a run starts; put the returned ticket in the request body. */
  const begin = () => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    current.current = id;
    setTicket(id);
    return id;
  };
  /** Call when the run has finished (success or failure). */
  const end = (id?: string) => {
    if (id && current.current !== id) return;
    current.current = null;
    setTicket(null);
  };

  /** Message for the "running" state: the queue position while waiting, otherwise `working`. */
  const label = (working: string) => {
    const s = ticket ? status.data : undefined;
    if (!s || s.ahead === null || s.ahead <= 0) return working;
    const eta = s.estimated_wait_seconds;
    const wait = eta ? ` About ${eta < 60 ? `${Math.max(5, Math.round(eta / 5) * 5)} seconds` : `${Math.round(eta / 60)} min`} to go.` : '';
    return `In the queue: ${s.ahead} program${s.ahead === 1 ? '' : 's'} ahead of yours.${wait} Please wait, do not press Run again.`;
  };

  return { begin, end, label };
}
