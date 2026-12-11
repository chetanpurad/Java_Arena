import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { Spinner } from './components/ui';
import { GuestOnly, RequireRole } from './lib/auth';

// Auth
import Landing from './pages/auth/Landing';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import { ForgotPassword, ResetPassword } from './pages/auth/Password';
import AcceptInvite from './pages/auth/AcceptInvite';
import FacultyGate from './pages/auth/FacultyGate';
import NotFound from './pages/shared/NotFound';

// Shared
const Profile = lazy(() => import('./pages/shared/Profile'));
const Settings = lazy(() => import('./pages/shared/Settings'));
const SubmissionDetail = lazy(() => import('./pages/shared/SubmissionDetail'));

// Faculty
const FDashboard = lazy(() => import('./pages/faculty/Dashboard'));
const FStudents = lazy(() => import('./pages/faculty/Students'));
const FStudentDetail = lazy(() => import('./pages/faculty/StudentDetail'));
const FQuestionBank = lazy(() => import('./pages/faculty/QuestionBank'));
const FMcqEditor = lazy(() => import('./pages/faculty/McqEditor'));
const FProblems = lazy(() => import('./pages/faculty/Problems'));
const FProblemEditor = lazy(() => import('./pages/faculty/ProblemEditor'));
const FTopicProgress = lazy(() => import('./pages/faculty/TopicProgress'));
const FExams = lazy(() => import('./pages/faculty/Exams'));
const FExamEditor = lazy(() => import('./pages/faculty/ExamEditor'));
const FExamPreview = lazy(() => import('./pages/faculty/ExamPreview'));
const FResults = lazy(() => import('./pages/faculty/Results'));
const FExamResults = lazy(() => import('./pages/faculty/ExamResults'));
const FAttemptDetail = lazy(() => import('./pages/faculty/AttemptDetail'));
const FTeam = lazy(() => import('./pages/faculty/Team'));

// Student
const SDashboard = lazy(() => import('./pages/student/Dashboard'));
const SPractice = lazy(() => import('./pages/student/Practice'));
const SChallenges = lazy(() => import('./pages/student/Challenges'));
const SWorkspace = lazy(() => import('./pages/student/Workspace'));
const SExams = lazy(() => import('./pages/student/Exams'));
const SExamAttempt = lazy(() => import('./pages/student/ExamAttempt'));
const SSubmissions = lazy(() => import('./pages/student/Submissions'));
const SResults = lazy(() => import('./pages/student/Results'));
const SResultDetail = lazy(() => import('./pages/student/ResultDetail'));

const Fallback = () => <div className="grid h-full min-h-[50vh] place-items-center"><Spinner className="h-5 w-5" /></div>;

export default function App() {
  return (
    <Suspense fallback={<Fallback />}>
      <Routes>
        <Route path="/" element={<Landing />} />

        <Route element={<GuestOnly />}>
          <Route path="/login" element={<Login portal="student" />} />
          <Route path="/register" element={<Register />} />
          {/* Faculty sign in at a hidden address; the old public one no longer exists. */}
          <Route path="/portal/:key" element={<FacultyGate />} />
          <Route path="/faculty/login" element={<NotFound />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/faculty/accept-invite" element={<AcceptInvite />} />
        </Route>

        <Route element={<RequireRole area="faculty" />}>
          <Route path="/faculty" element={<AppShell area="faculty" />}>
            <Route index element={<FDashboard />} />
            <Route path="students" element={<FStudents />} />
            <Route path="students/:id" element={<FStudentDetail />} />
            {/* Removed sections: send old links to the dashboard. */}
            {['curriculum', 'topics/*', 'lessons/*', 'materials', 'analytics'].map((p) => <Route key={p} path={p} element={<Navigate to="/faculty" replace />} />)}
            <Route path="question-bank" element={<FQuestionBank />} />
            <Route path="question-bank/new" element={<FMcqEditor />} />
            <Route path="question-bank/:id" element={<FMcqEditor />} />
            <Route path="problems" element={<FProblems />} />
            <Route path="problems/new" element={<FProblemEditor />} />
            <Route path="problems/:id" element={<FProblemEditor />} />
            <Route path="topic-progress" element={<FTopicProgress />} />
            <Route path="exams" element={<FExams />} />
            <Route path="exams/new" element={<FExamEditor />} />
            <Route path="exams/:id" element={<FExamEditor />} />
            <Route path="exams/:id/preview" element={<FExamPreview />} />
            <Route path="results" element={<FResults />} />
            <Route path="results/exams/:id" element={<FExamResults />} />
            <Route path="results/attempts/:id" element={<FAttemptDetail />} />
            <Route path="submissions/:id" element={<SubmissionDetail />} />
            <Route path="team" element={<FTeam />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound inShell />} />
          </Route>
        </Route>

        <Route element={<RequireRole area="student" />}>
          {/* Distraction-free examination screen: no app navigation. */}
          <Route path="/student/exams/attempt/:attemptId" element={<SExamAttempt />} />
          <Route path="/student" element={<AppShell area="student" />}>
            <Route index element={<SDashboard />} />
            <Route path="learn/*" element={<Navigate to="/student" replace />} />
            <Route path="practice" element={<SPractice />} />
            <Route path="challenges" element={<SChallenges />} />
            <Route path="challenges/:id" element={<SWorkspace />} />
            <Route path="exams" element={<SExams />} />
            <Route path="submissions" element={<SSubmissions />} />
            <Route path="submissions/:id" element={<SubmissionDetail />} />
            <Route path="results" element={<SResults />} />
            <Route path="results/:attemptId" element={<SResultDetail />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound inShell />} />
          </Route>
        </Route>

        <Route path="/student/login" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
