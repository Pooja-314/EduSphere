'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PlusCircle, Sparkles, CheckCircle2 } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';

interface Category {
  id: string;
  name: string;
}

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  status: string;
  difficulty: string;
  currentVersion: number;
}

export default function CourseAuthorStudioPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [difficulty, setDifficulty] = useState<'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>('INTERMEDIATE');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<Category[]>('/courses/categories', { skipAuth: true }),
  });

  const { data: courses = [] } = useQuery({
    queryKey: ['author-courses'],
    queryFn: () => apiFetch<CourseItem[]>('/courses?limit=50'),
  });

  const createCourseMutation = useMutation({
    mutationFn: () =>
      apiFetch('/courses', {
        method: 'POST',
        body: JSON.stringify({
          title,
          slug: slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          shortDescription,
          description,
          categoryId: categoryId || categories[0]?.id,
          difficulty,
          durationMinutes: 180,
          priceCents: 0,
          passingScorePercent: 70,
        }),
      }),
    onSuccess: () => {
      setMessage('Course draft created with version 1 snapshot!');
      setError(null);
      setTitle('');
      setSlug('');
      setShortDescription('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['author-courses'] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Failed to create course'),
  });

  const publishMutation = useMutation({
    mutationFn: ({ courseId, status }: { courseId: string; status: 'PUBLISHED' | 'ARCHIVED' | 'DRAFT' }) =>
      apiFetch(`/courses/${courseId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, changeSummary: `Transitioned course to ${status}` }),
      }),
    onSuccess: () => {
      setMessage('Course status updated and new version recorded.');
      queryClient.invalidateQueries({ queryKey: ['author-courses'] });
    },
  });

  const aiDraftMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ answer: string }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          taskType: 'DRAFT_COURSE_DESCRIPTION',
          message: title || 'Cloud Native Microservices and Event-Driven Systems',
        }),
      }),
    onSuccess: (res) => {
      setDescription(res.answer);
      if (!shortDescription) {
        setShortDescription(res.answer.slice(0, 160));
      }
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Course Author Studio</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create versioned courses, draft descriptions with AI assistance, and manage Draft / Published / Archived lifecycle states.
        </p>
      </div>

      {message && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {/* Create Course Builder */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-navy-900">Create New Course</h2>
          <button
            type="button"
            onClick={() => aiDraftMutation.mutate()}
            disabled={aiDraftMutation.isPending}
            className="btn-secondary !py-1.5 !px-3 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand-600" />
            {aiDraftMutation.isPending ? 'Drafting...' : 'AI Draft Description'}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Course Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="input-field mt-1" placeholder="e.g., Production Kubernetes & Observability" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">URL Slug (lowercase-hyphen)</label>
            <input value={slug} onChange={(e) => setSlug(e.target.value)} className="input-field mt-1" placeholder="production-kubernetes-observability" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Category</label>
            <select value={categoryId || categories[0]?.id || ''} onChange={(e) => setCategoryId(e.target.value)} className="input-field mt-1">
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Difficulty</label>
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED')} className="input-field mt-1">
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Short Summary</label>
          <input value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} className="input-field mt-1" placeholder="Concise overview displayed in the course catalog" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Full Syllabus Description</label>
          <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="input-field mt-1" placeholder="Detailed learning outcomes and prerequisites..." />
        </div>

        <button
          type="button"
          disabled={createCourseMutation.isPending || title.length < 3 || description.length < 20}
          onClick={() => createCourseMutation.mutate()}
          className="btn-primary"
        >
          <PlusCircle className="h-4 w-4" /> {createCourseMutation.isPending ? 'Creating...' : 'Create Course Draft'}
        </button>
      </div>

      {/* Existing Courses & Publishing Governance */}
      <div className="card-surface p-6">
        <h2 className="text-lg font-bold text-navy-900">Managed Courses &amp; Version Control</h2>
        <div className="mt-4 space-y-3">
          {courses.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div>
                <div className="font-bold text-navy-900 text-sm">{c.title}</div>
                <div className="text-xs text-slate-500">
                  Status: <strong>{c.status}</strong> · v{c.currentVersion} · {c.difficulty}
                </div>
              </div>
              <div className="flex gap-2">
                {c.status !== 'PUBLISHED' && (
                  <button
                    type="button"
                    onClick={() => publishMutation.mutate({ courseId: c.id, status: 'PUBLISHED' })}
                    className="btn-primary !py-1.5 !px-3 text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Publish
                  </button>
                )}
                {c.status === 'PUBLISHED' && (
                  <button
                    type="button"
                    onClick={() => publishMutation.mutate({ courseId: c.id, status: 'ARCHIVED' })}
                    className="btn-secondary !py-1.5 !px-3 text-xs"
                  >
                    Archive
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
