'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload, CheckCircle2, MessageSquare } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';

interface AssignmentDetail {
  id: string;
  courseId: string;
  title: string;
  description: string;
  instructions: string;
  maxScore: number;
  dueAt: string;
  allowResubmission: boolean;
  rubric?: {
    title: string;
    criteria: Array<{ id: string; title: string; description: string; maxPoints: number }>;
  };
  submissions: Array<{
    id: string;
    submissionVersion: number;
    status: string;
    textContent?: string;
    fileName?: string;
    submittedAt?: string;
    grade?: { score: number; maxScore: number; scorePercent: number; letterGrade: string };
    feedbacks: Array<{ id: string; comment: string; author: { firstName: string; lastName: string } }>;
  }>;
}

export default function AssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [textContent, setTextContent] = useState('');
  const [uploadedFile, setUploadedFile] = useState<{ fileKey: string; fileName: string; fileSizeBytes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const { data: assignment, isLoading } = useQuery({
    queryKey: ['assignment', id],
    queryFn: () => apiFetch<AssignmentDetail>(`/assignments/${id}`),
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await apiFetch<{ fileKey: string; fileName: string; fileSizeBytes: number }>('/assignments/upload', {
        method: 'POST',
        body: form,
        isFormData: true,
      });
      setUploadedFile(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'File upload failed');
    }
  };

  const submitMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/assignments/${id}/submissions`, {
        method: 'POST',
        body: JSON.stringify({
          textContent: textContent || undefined,
          fileKey: uploadedFile?.fileKey,
          fileName: uploadedFile?.fileName,
          fileSizeBytes: uploadedFile?.fileSizeBytes,
          submitFinal: true,
        }),
      }),
    onSuccess: () => {
      setSuccess('Assignment submitted successfully!');
      setError(null);
      setTextContent('');
      setUploadedFile(null);
      queryClient.invalidateQueries({ queryKey: ['assignment', id] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Submission failed'),
  });

  if (isLoading) return <div className="mx-auto max-w-4xl p-8 text-slate-500">Loading assignment...</div>;
  if (!assignment) return <div className="mx-auto max-w-4xl p-8 text-red-600">Assignment not found.</div>;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 space-y-6">
      <Link href={`/courses/${assignment.courseId}/learn`} className="text-xs font-medium text-brand-700 hover:underline">
        ← Back to Course Player
      </Link>

      <div className="card-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">{assignment.title}</h1>
            <p className="mt-2 text-sm text-slate-600">{assignment.description}</p>
          </div>
          <div className="text-right text-xs text-slate-600">
            <div>Max Score: <strong>{assignment.maxScore}</strong></div>
            <div>Due: <strong>{new Date(assignment.dueAt).toLocaleDateString()}</strong></div>
          </div>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-700 border border-slate-200/80">
          <div className="font-semibold text-navy-900 mb-1">Submission Instructions</div>
          {assignment.instructions}
        </div>

        {assignment.rubric && (
          <div className="mt-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Grading Rubric: {assignment.rubric.title}
            </h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {assignment.rubric.criteria.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="font-semibold text-navy-900">{c.title}</div>
                  <p className="mt-1 text-slate-500">{c.description}</p>
                  <div className="mt-2 font-bold text-brand-700">{c.maxPoints} pts</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Submission Form */}
      <div className="card-surface p-6">
        <h2 className="text-lg font-bold text-navy-900">Submit Your Work</h2>
        {error && <div className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}
        {success && <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">{success}</div>}

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Written Submission (Markdown supported)</label>
            <textarea
              rows={6}
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder="Write your architecture specification or analysis here..."
              className="input-field mt-1"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Optional File Attachment (PDF, MD, TXT, PNG, ZIP ≤ 10MB)</label>
            <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600 hover:border-brand-500">
              <Upload className="h-4 w-4 text-brand-600" />
              <span>{uploadedFile ? `Uploaded: ${uploadedFile.fileName}` : 'Choose a file to upload to EduSphere storage'}</span>
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <button
            type="button"
            disabled={submitMutation.isPending || (!textContent.trim() && !uploadedFile)}
            onClick={() => submitMutation.mutate()}
            className="btn-primary"
          >
            <FileText className="h-4 w-4" />
            {submitMutation.isPending ? 'Submitting...' : 'Submit Assignment'}
          </button>
        </div>
      </div>

      {/* Submission History */}
      {assignment.submissions.length > 0 && (
        <div className="card-surface p-6">
          <h2 className="text-lg font-bold text-navy-900">Submission History &amp; Feedback</h2>
          <div className="mt-4 space-y-4">
            {assignment.submissions.map((sub) => (
              <div key={sub.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-navy-900">Version {sub.submissionVersion}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    {sub.status}
                  </span>
                </div>
                {sub.grade && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Grade: {sub.grade.score}/{sub.grade.maxScore} ({sub.grade.scorePercent}% · {sub.grade.letterGrade})
                  </div>
                )}
                {sub.feedbacks.map((fb) => (
                  <div key={fb.id} className="mt-3 rounded-lg bg-brand-50/50 p-3 text-xs text-slate-700">
                    <div className="font-semibold text-brand-900 flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" /> {fb.author.firstName} {fb.author.lastName}
                    </div>
                    <p className="mt-1">{fb.comment}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
