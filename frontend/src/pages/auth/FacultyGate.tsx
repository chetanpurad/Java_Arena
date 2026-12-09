/**
 * Hidden faculty sign-in page: /portal/<key>.
 * The key is checked by the server. A wrong key shows the ordinary "Page not found" screen,
 * so the address gives nothing away, and the server also refuses faculty sign-in without it.
 */
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { Spinner } from '@/components/ui';
import Login from './Login';
import NotFound from '../shared/NotFound';

export default function FacultyGate() {
  const { key = '' } = useParams();
  const check = useQuery({
    queryKey: ['faculty-gate', key], retry: false, staleTime: Infinity,
    queryFn: () => api.get<{ ok: boolean }>('/api/auth/faculty-gate/', { key }),
  });
  if (check.isLoading) return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
  if (!check.data?.ok) return <NotFound />;
  return <Login portal="faculty" gate={key} />;
}
