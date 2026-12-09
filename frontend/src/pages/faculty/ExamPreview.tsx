import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Eye, FileQuestion, ListChecks, Pencil, Send, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatDuration, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, QueryState, Skeleton } from '@/components/ui';
import { Prose } from '@/components/RichText';
import {
  audienceLabel, keys, KindBadge, McqStudentView, ProblemStudentView, TypeBadge, type ExamBrief, type ExamDetail, type StudentProblemView,
} from './assess/shared';

interface PreviewQuestion {
  id: number; marks: string; type: 'mcq' | 'coding';
  mcq?: { id: number; statement: string; code_snippet: string; allow_multiple: boolean; options: { id: number; text: string }[] };
  coding?: StudentProblemView & { title: string; difficulty: string };
}
interface Preview extends ExamBrief { questions: PreviewQuestion[] }

function Fact({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-subtle text-dim"><Icon className="h-4 w-4" /></span>
      <span><span className="block text-xs text-faint">{label}</span><span className="tabular block text-sm font-medium">{value}</span></span>
    </div>
  );
}

export default function ExamPreview() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.examPreview(id), queryFn: () => api.get<Preview>(`/api/exams/faculty/${id}/preview/`) });

  const publish = useMutation({
    mutationFn: () => api.post<ExamDetail>(`/api/exams/faculty/${id}/publish/`, { publish: true }),
    onSuccess: () => {
      toast.success('Examination published');
      qc.invalidateQueries({ queryKey: keys.exams });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Page>
      <QueryState query={query} skeleton={<div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-32 w-full" /><Skeleton className="h-64 w-full" /></div>}>
        {(exam) => (
          <>
            <PageHeader
              back={<Link to={`/faculty/exams/${id}`}><Button variant="ghost" size="sm" icon={ArrowLeft}>Back to editor</Button></Link>}
              title={<span className="flex flex-wrap items-center gap-3">{exam.title}<KindBadge kind={exam.kind} /></span>}
              description={`${audienceLabel(exam)} - ${formatDate(exam.start_at)} to ${formatDate(exam.end_at)}`}
              actions={<>
                <Link to={`/faculty/exams/${id}`}><Button icon={Pencil}>Edit</Button></Link>
                {exam.phase === 'draft' && <Button variant="primary" icon={Send} loading={publish.isPending} onClick={() => publish.mutate()}>Publish</Button>}
              </>} />

            <Alert tone="info" title="Preview mode" className="mb-6">
              <span className="inline-flex items-center gap-1.5"><Eye className="h-3.5 w-3.5" />This is exactly what students will see. Correct answers, explanations, hidden test cases and driver code are never included.</span>
            </Alert>

            <Card className="mb-6 p-5">
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                <Fact icon={Clock} label="Duration" value={formatDuration(exam.duration_minutes)} />
                <Fact icon={Trophy} label="Total marks" value={`${num(exam.total_marks)} (pass: ${num(exam.passing_marks)})`} />
                <Fact icon={ListChecks} label="Questions" value={exam.pool_count > exam.question_count ? `${exam.question_count} of ${exam.pool_count} (random)` : String(exam.question_count)} />
                <Fact icon={FileQuestion} label="Attempts allowed" value={String(exam.max_attempts)} />
              </div>
              {Number(exam.negative_marks) > 0 && <p className="mt-4 text-xs text-dim">Negative marking: {num(exam.negative_marks)} marks are deducted for each wrong MCQ answer.</p>}
              <div className="mt-5 border-t pt-4">
                <div className="mb-2 text-2xs font-semibold uppercase tracking-wider text-faint">Instructions</div>
                {exam.instructions.trim() ? <Prose text={exam.instructions} /> : <p className="text-sm text-faint">No instructions have been written for this examination.</p>}
              </div>
            </Card>

            {exam.pool_count > exam.question_count && (
              <Alert tone="info" title="Question pool" className="mb-6">
                All {exam.pool_count} selected questions are listed below. Each student is shown a random {exam.question_count} of them
                {exam.mcq_pick > 0 && exam.coding_pick > 0 ? ` (${exam.mcq_pick} MCQ and ${exam.coding_pick} coding)` : ''}, so different students get different questions.
              </Alert>
            )}
            {exam.questions.length === 0 ? (
              <Card><EmptyState icon={ListChecks} title="This examination has no questions yet" description="Add questions in the editor before publishing."
                action={<Link to={`/faculty/exams/${id}`}><Button variant="primary">Add questions</Button></Link>} /></Card>
            ) : (
              <div className="space-y-5">
                {exam.questions.map((q, i) => (
                  <Card key={q.id} className="overflow-hidden">
                    <div className="flex flex-wrap items-center gap-2 border-b bg-subtle/50 px-5 py-3">
                      <span className="text-sm font-semibold">Question {i + 1}</span>
                      <TypeBadge type={q.type} />
                      {q.coding && <span className="truncate text-sm text-dim">{q.coding.title}</span>}
                      <Badge className="ml-auto">{num(q.marks)} mark{Number(q.marks) === 1 ? '' : 's'}</Badge>
                    </div>
                    <div className="p-5">
                      {q.mcq && <McqStudentView statement={q.mcq.statement} codeSnippet={q.mcq.code_snippet} allowMultiple={q.mcq.allow_multiple} options={q.mcq.options} />}
                      {q.coding && <ProblemStudentView problem={q.coding} />}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
      </QueryState>
    </Page>
  );
}
