import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/lib/api';
import { isFaculty, useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, PageHeader, QueryState, Skeleton } from '@/components/ui';
import ResultPanel, { VerdictBadge, type ExecResult } from '@/components/ResultPanel';
import { CodeBlockView } from '@/components/RichText';

interface Detail extends ExecResult {
  id: number; code: string; kind: 'practice' | 'exam'; submitted_at: string;
  question: { id: number; title: string };
  student?: { id: number; full_name: string; usn: string | null };
}

export default function SubmissionDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const faculty = isFaculty(user);
  const query = useQuery({ queryKey: ['submission', id], queryFn: () => api.get<Detail>(`/api/submissions/${id}/`) });

  return (
    <Page>
      <QueryState query={query} skeleton={<div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-64 w-full" /></div>}>
        {(s) => (
          <>
            <PageHeader
              back={<Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate(-1)}>Back</Button>}
              title={<span className="flex flex-wrap items-center gap-3">{s.question.title}<VerdictBadge status={s.status} /></span>}
              description={<>
                Submitted {formatDate(s.submitted_at)}
                {s.student && <> by <Link className="font-medium text-accent-text hover:underline" to={`/faculty/students/${s.student.id}`}>{s.student.full_name}</Link>{s.student.usn ? ` (${s.student.usn})` : ''}</>}
              </>}
              actions={<>
                <Badge tone={s.kind === 'exam' ? 'info' : 'neutral'}>{s.kind === 'exam' ? 'Examination' : 'Practice'}</Badge>
                {!faculty && s.kind === 'practice' && <Link to={`/student/challenges/${s.question.id}`}><Button variant="primary" size="sm">Open problem</Button></Link>}
              </>} />
            <div className="grid gap-6 xl:grid-cols-2">
              <Card className="overflow-hidden">
                <CardHeader title="Test results" description={faculty ? 'Hidden test cases are visible to faculty only.' : 'Hidden test cases show only their verdict.'} />
                <ResultPanel result={s} />
              </Card>
              <Card className="overflow-hidden">
                <CardHeader title="Submitted code" description="Java" />
                <div className="p-4"><CodeBlockView code={s.code} className="max-h-[34rem]" /></div>
              </Card>
            </div>
          </>
        )}
      </QueryState>
    </Page>
  );
}
