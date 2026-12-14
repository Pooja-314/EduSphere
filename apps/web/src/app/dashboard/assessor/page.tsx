'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';

interface QueueSubmission {
  id: string;
  status: string;
  submissionVersion: number;
  textContent?: string;
  fileName?: string;
  submittedAt?: string;
  user: { firstName: string; lastName: string; email: string };
  assignment: {
    title: string;
    maxScore: number;
    course: { title: string };
    rubric?: { criteria: Array<{ id: string; title: string; maxPoints: number }> };
  };
  grade?: { score: number; maxScore: number; scorePercent: number; letterGrade: string };
}

export default function AssessorDashboardPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [criterionScores, setCriterionScores] = useState<Record<string, number>>({});
  const [feedbackComment, setFeedbackComment] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: queue = [], isLoading } = useQuery({
    queryKey: ['grading-queue'],
    queryFn: () => apiFetch<QueueSubmission[]>('/assignments/queue'),
  });

  const selected = queue.find((s) => s.id === selectedId) || queue[0];

  const gradeMutation = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error('No submission selected');
      const criteria = selected.assignment.rubric?.criteria || [];
      const rubricScores = criteria.map((c) => ({
        criterionId: c.id,
        score: criterionScores[c.id] ?? Math.round(c.maxPoints * 0.85),
      }));
      return apiFetch(`/assignments/submissions/${selected.id}/grade`, {
        method: 'POST',
        body: JSON.stringify({
          rubricScores: rubricScores.length ? rubricScores : undefined,
          manualScore: rubricScores.length ? undefined : 85,
          feedbackComment: feedbackComment || 'Strong submission meeting rubric criteria.',
          status: 'GRADED',
          isReevaluation: selected.status === 'GRADED',
        }),
      });
    },
    onSuccess: () => {
      setMessage('Submission graded and learner notified!');
      setError(null);
      setFeedbackComment('');
      queryClient.invalidateQueries({ queryKey: ['grading-queue'] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Grading failed'),
  });

  if (isLoading) return <div className="card-surface p-8 text-sm text-slate-500">Loading grading queue...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Assessor Grading Workbench</h1>
        <p className="mt-1 text-sm text-slate-600">
          Evaluate assigned learner submissions using structured rubrics, record feedback, and perform re-evaluations.
        </p>
      </div>

      {message && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-2.5">
          {queue.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSelectedId(sub.id)}
              className={`w-full rounded-xl border p-4 text-left transition-colors ${
                selected?.id === sub.id ? 'border-brand-600 bg-brand-50/40' : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-navy-900">
                  {sub.user.firstName} {sub.user.lastName}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    sub.status === 'GRADED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {sub.status}
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-700">{sub.assignment.title}</div>
              <div className="mt-1 text-[11px] text-slate-500">{sub.assignment.course.title}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7">
          {selected ? (
            <div className="card-surface p-6 space-y-5">
              <div>
                <div className="text-xs font-semibold uppercase text-brand-700">{selected.assignment.course.title}</div>
                <h2 className="text-lg font-bold text-navy-900">{selected.assignment.title}</h2>
                <p className="text-xs text-slate-500">
                  Learner: {selected.user.firstName} {selected.user.lastName} ({selected.user.email}) · Version {selected.submissionVersion}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-800 whitespace-pre-wrap border border-slate-200">
                {selected.textContent || 'File-only submission'}
              </div>

              {selected.assignment.rubric && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Rubric Scoring</h3>
                  {selected.assignment.rubric.criteria.map((c) => {
                    const val = criterionScores[c.id] ?? Math.round(c.maxPoints * 0.85);
                    return (
                      <div key={c.id} className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-3">
                        <div className="text-xs font-semibold text-navy-900">{c.title}</div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={c.maxPoints}
                            value={val}
                            onChange={(e) => setCriterionScores((prev) => ({ ...prev, [c.id]: Number(e.target.value) }))}
                            className="input-field !w-20 !py-1 text-right"
                          />
                          <span className="text-xs text-slate-500">/ {c.maxPoints}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">Assessor Feedback</label>
                <textarea
                  rows={3}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Provide constructive, rubric-aligned feedback..."
                  className="input-field mt-1"
                />
              </div>

              <button
                type="button"
                disabled={gradeMutation.isPending}
                onClick={() => gradeMutation.mutate()}
                className="btn-primary"
              >
                {selected.status === 'GRADED' ? <ClipboardCheck className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                {gradeMutation.isPending ? 'Saving Grade...' : selected.status === 'GRADED' ? 'Submit Re-evaluation' : 'Submit Grade & Feedback'}
              </button>
            </div>
          ) : (
            <div className="card-surface p-8 text-center text-sm text-slate-500">No submissions in your grading queue.</div>
          )}
        </div>
      </div>
    </div>
  );
}
