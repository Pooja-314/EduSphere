'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CheckCircle2, Clock, CreditCard, FileText, Lock, PlayCircle, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface CourseDetail {
  id: string;
  title: string;
  shortDescription: string;
  description: string;
  difficulty: string;
  durationMinutes: number;
  priceCents: number;
  passingScorePercent: number;
  category: { name: string };
  instructors: Array<{ user: { firstName: string; lastName: string; bio?: string } }>;
  enrollment: { id: string; status: string; progressPercent: number } | null;
  topics: Array<{
    id: string;
    title: string;
    description?: string;
    lessons: Array<{
      id: string;
      title: string;
      durationMinutes: number;
      isPreview: boolean;
      prerequisites: Array<{ prerequisiteLessonId: string }>;
    }>;
  }>;
  assessments: Array<{ id: string; title: string; timeLimitMinutes: number; maxAttempts: number }>;
  assignments: Array<{ id: string; title: string; maxScore: number; dueAt: string }>;
}

export default function CourseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [sandboxHint, setSandboxHint] = useState<{
    signature: string;
    payload: { providerEventId: string; providerSessionId: string; eventType: 'payment.succeeded' };
  } | null>(null);

  const { data: course, isLoading } = useQuery({
    queryKey: ['course', id],
    queryFn: () => apiFetch<CourseDetail>(`/courses/${id}`),
  });

  const enrollMutation = useMutation({
    mutationFn: () => apiFetch(`/enrollments/${id}`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['course', id] });
      router.push(`/courses/${id}/learn`);
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Enrollment failed'),
  });

  const checkoutMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        sandboxCompleteHint: {
          signature: string;
          payload: { providerEventId: string; providerSessionId: string; eventType: 'payment.succeeded' };
        };
      }>('/integrations/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({ courseId: id, idempotencyKey: `checkout-${user?.id}-${id}-${Date.now()}` }),
      }),
    onSuccess: (res) => {
      setSandboxHint(res.sandboxCompleteHint);
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Checkout failed'),
  });

  const completeSandboxPayment = useMutation({
    mutationFn: async () => {
      if (!sandboxHint) return;
      await apiFetch('/integrations/payments/webhook', {
        method: 'POST',
        headers: { 'x-edusphere-signature': sandboxHint.signature },
        body: JSON.stringify(sandboxHint.payload),
        skipAuth: true,
      });
    },
    onSuccess: () => {
      setSandboxHint(null);
      queryClient.invalidateQueries({ queryKey: ['course', id] });
      router.push(`/courses/${id}/learn`);
    },
  });

  if (isLoading) return <div className="mx-auto max-w-5xl p-8 text-slate-500">Loading course details...</div>;
  if (!course) return <div className="mx-auto max-w-5xl p-8 text-red-600">Course not found.</div>;

  const isEnrolled = Boolean(course.enrollment && course.enrollment.status !== 'CANCELLED');

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                {course.category.name}
              </span>
              <span className="rounded bg-slate-200/70 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {course.difficulty}
              </span>
            </div>
            <h1 className="mt-3 text-3xl font-bold text-navy-900">{course.title}</h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">{course.description}</p>
          </div>

          {/* Syllabus */}
          <div className="card-surface p-6">
            <h2 className="text-lg font-bold text-navy-900">Course Curriculum</h2>
            <div className="mt-4 space-y-4">
              {course.topics.map((topic, idx) => (
                <div key={topic.id} className="rounded-lg border border-slate-200 p-4">
                  <h3 className="font-semibold text-navy-900">
                    {idx + 1}. {topic.title}
                  </h3>
                  {topic.description && <p className="mt-1 text-xs text-slate-500">{topic.description}</p>}
                  <ul className="mt-3 space-y-2">
                    {topic.lessons.map((lesson) => (
                      <li key={lesson.id} className="flex items-center justify-between text-sm text-slate-700">
                        <span className="flex items-center gap-2">
                          {lesson.prerequisites.length > 0 ? (
                            <Lock className="h-3.5 w-3.5 text-amber-600" />
                          ) : (
                            <PlayCircle className="h-3.5 w-3.5 text-brand-600" />
                          )}
                          {lesson.title}
                        </span>
                        <span className="text-xs text-slate-400">{lesson.durationMinutes} min</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Assessments & Assignments */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card-surface p-5">
              <h3 className="font-semibold text-navy-900 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand-700" /> Assessments ({course.assessments.length})
              </h3>
              <ul className="mt-3 space-y-2 text-sm">
                {course.assessments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between">
                    <span className="text-slate-700">{a.title}</span>
                    {isEnrolled && (
                      <Link href={`/assessments/${a.id}`} className="text-xs font-semibold text-brand-700 hover:underline">
                        Open →
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card-surface p-5">
              <h3 className="font-semibold text-navy-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-brand-700" /> Assignments ({course.assignments.length})
              </h3>
              <ul className="mt-3 space-y-2 text-sm">
                {course.assignments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between">
                    <span className="text-slate-700">{a.title}</span>
                    {isEnrolled && (
                      <Link href={`/assignments/${a.id}`} className="text-xs font-semibold text-brand-700 hover:underline">
                        Submit →
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Enrollment Sidebar */}
        <div className="space-y-4">
          <div className="card-surface p-6 sticky top-24">
            <div className="text-3xl font-extrabold text-navy-900">
              {course.priceCents > 0 ? `$${(course.priceCents / 100).toFixed(2)}` : 'Free'}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {course.priceCents > 0 ? 'Sandbox payment mode — no real charges' : 'Immediate open enrollment'}
            </p>

            {error && <div className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

            <div className="mt-5 space-y-3">
              {isEnrolled ? (
                <>
                  <div className="rounded-lg bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" /> Enrolled · Progress: {course.enrollment?.progressPercent}%
                  </div>
                  <Link href={`/courses/${course.id}/learn`} className="btn-primary w-full">
                    <PlayCircle className="h-4 w-4" /> Continue Learning
                  </Link>
                </>
              ) : !user ? (
                <Link href="/login" className="btn-primary w-full">Sign In to Enroll</Link>
              ) : course.priceCents > 0 ? (
                <>
                  {!sandboxHint ? (
                    <button
                      onClick={() => checkoutMutation.mutate()}
                      disabled={checkoutMutation.isPending}
                      className="btn-primary w-full"
                    >
                      <CreditCard className="h-4 w-4" />
                      {checkoutMutation.isPending ? 'Creating Sandbox Session...' : 'Start Sandbox Checkout'}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
                      <p className="text-xs font-semibold text-amber-900">
                        Sandbox Payment Session Ready (HMAC-SHA256 verified webhook)
                      </p>
                      <button
                        onClick={() => completeSandboxPayment.mutate()}
                        disabled={completeSandboxPayment.isPending}
                        className="btn-primary w-full text-xs"
                      >
                        {completeSandboxPayment.isPending ? 'Confirming...' : 'Complete Sandbox Payment & Enroll'}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <button
                  onClick={() => enrollMutation.mutate()}
                  disabled={enrollMutation.isPending}
                  className="btn-primary w-full"
                >
                  <BookOpen className="h-4 w-4" />
                  {enrollMutation.isPending ? 'Enrolling...' : 'Enroll Now (Free)'}
                </button>
              )}
            </div>

            <dl className="mt-6 space-y-2.5 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <div className="flex justify-between">
                <dt className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Estimated Duration</dt>
                <dd className="font-semibold text-slate-900">{Math.round(course.durationMinutes / 60)} hours</dd>
              </div>
              <div className="flex justify-between">
                <dt>Passing Threshold</dt>
                <dd className="font-semibold text-slate-900">{course.passingScorePercent}%</dd>
              </div>
              <div className="flex justify-between">
                <dt>Certificate</dt>
                <dd className="font-semibold text-emerald-700">Server-Verified</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
