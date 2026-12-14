'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';

interface AssessmentDetail {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  timeLimitMinutes: number;
  maxAttempts: number;
  passingScorePercent: number;
  attemptsRemaining: number;
  attempts: Array<{ id: string; attemptNumber: number; status: string; scorePercent: number | null; passed: boolean | null }>;
  questions: Array<{
    id: string;
    prompt: string;
    type: 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE';
    points: number;
    options: Array<{ id: string; text: string }>;
  }>;
}

export default function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<{
    attempt: { score: number; maxScore: number; scorePercent: number; passed: boolean };
    results: Array<{ questionId: string; prompt: string; isCorrect: boolean; pointsAwarded: number; maxPoints: number; explanation: string | null }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: assessment, isLoading } = useQuery({
    queryKey: ['assessment', id],
    queryFn: () => apiFetch<AssessmentDetail>(`/assessments/${id}`),
  });

  const startMutation = useMutation({
    mutationFn: () => apiFetch<{ id: string }>(`/assessments/${id}/attempts`, { method: 'POST' }),
    onSuccess: (attempt) => {
      setError(null);
      setResult(null);
      setActiveAttemptId(attempt.id);
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Unable to start attempt'),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      apiFetch<typeof result>(`/assessments/attempts/${activeAttemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: Object.entries(answers).map(([questionId, selectedOptionIds]) => ({
            questionId,
            selectedOptionIds,
          })),
        }),
      }),
    onSuccess: (res) => {
      setResult(res);
      setActiveAttemptId(null);
      queryClient.invalidateQueries({ queryKey: ['assessment', id] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Submission failed'),
  });

  if (isLoading) return <div className="mx-auto max-w-4xl p-8 text-slate-500">Loading assessment...</div>;
  if (!assessment) return <div className="mx-auto max-w-4xl p-8 text-red-600">Assessment unavailable.</div>;

  const toggleOption = (questionId: string, optionId: string, type: string) => {
    setAnswers((prev) => {
      const current = prev[questionId] || [];
      if (type === 'MULTI_SELECT') {
        return {
          ...prev,
          [questionId]: current.includes(optionId) ? current.filter((x) => x !== optionId) : [...current, optionId],
        };
      }
      return { ...prev, [questionId]: [optionId] };
    });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <Link href={`/courses/${assessment.courseId}/learn`} className="text-xs font-medium text-brand-700 hover:underline">
        ← Back to Course Player
      </Link>

      <div className="mt-3 card-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">{assessment.title}</h1>
            {assessment.description && <p className="mt-1 text-sm text-slate-600">{assessment.description}</p>}
          </div>
          <div className="flex gap-3 text-xs text-slate-600">
            <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> {assessment.timeLimitMinutes} min
            </span>
            <span className="rounded-lg bg-brand-50 px-3 py-1.5 font-semibold text-brand-800">
              Attempts Left: {assessment.attemptsRemaining}/{assessment.maxAttempts}
            </span>
          </div>
        </div>

        {error && <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {!activeAttemptId && !result && (
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
            <div className="text-sm text-slate-600">
              Passing Score: <strong>{assessment.passingScorePercent}%</strong> · Questions: <strong>{assessment.questions.length}</strong>
            </div>
            <button
              type="button"
              disabled={startMutation.isPending || assessment.attemptsRemaining <= 0}
              onClick={() => startMutation.mutate()}
              className="btn-primary"
            >
              <ShieldCheck className="h-4 w-4" />
              {assessment.attemptsRemaining <= 0 ? 'Attempt Limit Reached' : startMutation.isPending ? 'Starting...' : 'Start Timed Attempt'}
            </button>
          </div>
        )}

        {activeAttemptId && (
          <div className="mt-6 space-y-6 border-t border-slate-100 pt-6">
            {assessment.questions.map((q, idx) => (
              <div key={q.id} className="rounded-xl border border-slate-200 p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-brand-700">
                    Question {idx + 1} · {q.type.replace('_', ' ')}
                  </span>
                  <span className="text-xs text-slate-500">{q.points} pts</span>
                </div>
                <p className="mt-2 font-semibold text-navy-900">{q.prompt}</p>
                <div className="mt-3 space-y-2">
                  {q.options.map((opt) => {
                    const checked = (answers[q.id] || []).includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${
                          checked ? 'border-brand-600 bg-brand-50/50' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type={q.type === 'MULTI_SELECT' ? 'checkbox' : 'radio'}
                          name={q.id}
                          checked={checked}
                          onChange={() => toggleOption(q.id, opt.id, q.type)}
                          className="h-4 w-4 text-brand-600"
                        />
                        <span>{opt.text}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={submitMutation.isPending}
                onClick={() => submitMutation.mutate()}
                className="btn-primary !px-6"
              >
                {submitMutation.isPending ? 'Grading...' : 'Submit Assessment for Grading'}
              </button>
            </div>
          </div>
        )}

        {result && (
          <div className="mt-6 space-y-4 border-t border-slate-100 pt-6">
            <div
              className={`rounded-xl p-5 ${
                result.attempt.passed ? 'bg-emerald-50 border border-emerald-200' : 'bg-amber-50 border border-amber-200'
              }`}
            >
              <div className="text-lg font-bold text-navy-900">
                Score: {result.attempt.score}/{result.attempt.maxScore} ({result.attempt.scorePercent}%) —{' '}
                {result.attempt.passed ? 'PASSED' : 'NOT PASSED'}
              </div>
            </div>
            {result.results.map((r, i) => (
              <div key={r.questionId} className="rounded-lg border border-slate-200 p-4 text-sm">
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-2">
                    {r.isCorrect ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-500" />}
                    Q{i + 1}: {r.prompt}
                  </span>
                  <span>{r.pointsAwarded}/{r.maxPoints} pts</span>
                </div>
                {r.explanation && <p className="mt-2 text-xs text-slate-600">{r.explanation}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Previous Attempts */}
      {assessment.attempts.length > 0 && (
        <div className="mt-6 card-surface p-6">
          <h2 className="text-sm font-bold text-navy-900">Attempt History</h2>
          <div className="mt-3 space-y-2 text-sm">
            {assessment.attempts.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-2.5">
                <span>Attempt #{a.attemptNumber}</span>
                <span className="font-semibold">
                  {a.scorePercent !== null ? `${a.scorePercent}% (${a.passed ? 'Passed' : 'Failed'})` : a.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
