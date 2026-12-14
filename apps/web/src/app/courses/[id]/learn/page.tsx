'use client';

import { use, useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch, API_BASE_URL, getAccessToken, ApiClientError } from '@/lib/api';
import { SafeMarkdown } from '@/components/SafeMarkdown';

interface PlayerLesson {
  id: string;
  title: string;
  durationMinutes: number;
  isLocked: boolean;
  status: string;
  playbackPositionSecs: number;
  contentMarkdown: string | null;
  video: { provider: string; isMock: boolean; videoId: string; durationSeconds: number } | null;
  resources: Array<{ id: string; title: string; fileKey: string; mimeType: string }>;
}

interface PlayerState {
  courseId: string;
  title: string;
  enrollment: { progressPercent: number; status: string } | null;
  topics: Array<{ id: string; title: string; lessons: PlayerLesson[] }>;
  assessments: Array<{ id: string; title: string; timeLimitMinutes: number }>;
  assignments: Array<{ id: string; title: string; dueAt: string }>;
}

export default function LessonPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiReply, setAiReply] = useState<{ answer: string; citations: Array<{ title: string }> } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: player, isLoading, error } = useQuery({
    queryKey: ['player', id],
    queryFn: () => apiFetch<PlayerState>(`/enrollments/${id}/player`),
  });

  const flatLessons = player?.topics.flatMap((t) => t.lessons) || [];

  useEffect(() => {
    if (!selectedLessonId && flatLessons.length > 0) {
      const firstUnlocked = flatLessons.find((l) => !l.isLocked && l.status !== 'COMPLETED') || flatLessons[0];
      setSelectedLessonId(firstUnlocked.id);
    }
  }, [flatLessons, selectedLessonId]);

  const currentIdx = flatLessons.findIndex((l) => l.id === selectedLessonId);
  const currentLesson = currentIdx >= 0 ? flatLessons[currentIdx] : flatLessons[0];

  const completeMutation = useMutation({
    mutationFn: (lessonId: string) =>
      apiFetch(`/enrollments/lessons/${lessonId}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED', playbackPositionSecs: 600, timeSpentSecs: 120 }),
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['player', id] });
    },
    onError: (err) => setActionError(err instanceof ApiClientError ? err.message : 'Unable to update lesson'),
  });

  const aiMutation = useMutation({
    mutationFn: (message: string) =>
      apiFetch<{ answer: string; citations: Array<{ title: string }> }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ courseId: id, lessonId: currentLesson?.id, taskType: 'COURSE_QA', message }),
      }),
    onSuccess: (res) => {
      setAiReply(res);
      setAiQuestion('');
    },
  });

  if (isLoading) return <div className="p-8 text-slate-500">Loading course player...</div>;
  if (error || !player) {
    return (
      <div className="mx-auto max-w-2xl p-10 text-center">
        <p className="text-red-600 font-semibold">
          {error instanceof ApiClientError ? error.message : 'You must be enrolled to access this course player.'}
        </p>
        <Link href={`/courses/${id}`} className="btn-primary mt-4">Return to Course Details</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/dashboard" className="text-xs font-medium text-brand-700 hover:underline">
            ← Back to Dashboard
          </Link>
          <h1 className="text-xl font-bold text-navy-900">{player.title}</h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs font-semibold text-slate-600">
            Course Progress: <span className="text-brand-700">{player.enrollment?.progressPercent ?? 0}%</span>
          </div>
          <div className="h-2 w-36 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-brand-600 transition-all"
              style={{ width: `${player.enrollment?.progressPercent ?? 0}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Sidebar: Topics, Lessons, Assessments, Assignments */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="card-surface p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Course Outline</h2>
            <div className="mt-3 space-y-4">
              {player.topics.map((topic) => (
                <div key={topic.id}>
                  <div className="text-xs font-semibold text-navy-900">{topic.title}</div>
                  <ul className="mt-2 space-y-1">
                    {topic.lessons.map((lesson) => {
                      const active = lesson.id === currentLesson?.id;
                      return (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            onClick={() => { setActionError(null); setSelectedLessonId(lesson.id); }}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                              active
                                ? 'bg-brand-50 font-semibold text-brand-800 border border-brand-200'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              {lesson.isLocked ? (
                                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                              ) : lesson.status === 'COMPLETED' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              ) : (
                                <Play className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                              )}
                              <span className="truncate">{lesson.title}</span>
                            </span>
                            <span className="ml-2 text-[10px] text-slate-400">{lesson.durationMinutes}m</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Evaluations</h3>
            {player.assessments.map((a) => (
              <Link
                key={a.id}
                href={`/assessments/${a.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs hover:border-brand-500"
              >
                <span className="flex items-center gap-2 font-medium text-navy-900">
                  <ShieldCheck className="h-4 w-4 text-brand-600" /> {a.title}
                </span>
                <span className="text-brand-700 font-semibold">Take →</span>
              </Link>
            ))}
            {player.assignments.map((a) => (
              <Link
                key={a.id}
                href={`/assignments/${a.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs hover:border-brand-500"
              >
                <span className="flex items-center gap-2 font-medium text-navy-900">
                  <FileText className="h-4 w-4 text-amber-600" /> {a.title}
                </span>
                <span className="text-brand-700 font-semibold">Open →</span>
              </Link>
            ))}
          </div>
        </aside>

        {/* Main Lesson Content */}
        <section className="lg:col-span-8 space-y-5">
          {currentLesson ? (
            <div className="card-surface p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
                    Lesson {currentIdx + 1} of {flatLessons.length}
                  </span>
                  <h2 className="mt-1 text-2xl font-bold text-navy-900">{currentLesson.title}</h2>
                </div>
                {currentLesson.status === 'COMPLETED' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" /> Completed
                  </span>
                )}
              </div>

              {actionError && (
                <div className="mt-4 rounded-lg bg-red-50 p-3 text-xs text-red-700">{actionError}</div>
              )}

              {currentLesson.isLocked ? (
                <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
                  <Lock className="mx-auto h-10 w-10 text-amber-600" />
                  <h3 className="mt-3 text-lg font-bold text-amber-900">Prerequisite Required</h3>
                  <p className="mt-1 text-sm text-amber-800">
                    Complete the prerequisite lesson(s) first. Sequential unlocking is enforced by the EduSphere backend.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mock Video Player */}
                  {currentLesson.video && (
                    <div className="mt-5 overflow-hidden rounded-xl bg-navy-950 p-6 text-white">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Video Stream · {currentLesson.video.provider} (Mock Adapter)</span>
                        <span>ID: {currentLesson.video.videoId}</span>
                      </div>
                      <div className="my-8 flex flex-col items-center justify-center text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg">
                          <Play className="h-6 w-6 ml-0.5" />
                        </div>
                        <p className="mt-3 text-sm font-medium">{currentLesson.title}</p>
                        <p className="text-xs text-slate-400">
                          Duration: {currentLesson.durationMinutes} min · Captions Enabled
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Lesson Markdown */}
                  <div className="mt-6 rounded-xl bg-slate-50 p-5 border border-slate-200/70">
                    <SafeMarkdown content={currentLesson.contentMarkdown || ''} />
                  </div>

                  {/* Downloadable Resources */}
                  {currentLesson.resources.length > 0 && (
                    <div className="mt-5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Downloadable Resources</h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {currentLesson.resources.map((res) => (
                          <button
                            key={res.id}
                            type="button"
                            onClick={async () => {
                              const token = getAccessToken();
                              const resp = await fetch(
                                `${API_BASE_URL}/assignments/files/download?key=${encodeURIComponent(res.fileKey)}`,
                                { headers: token ? { Authorization: `Bearer ${token}` } : {} }
                              );
                              const blob = await resp.blob();
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = res.title;
                              a.click();
                            }}
                            className="btn-secondary !py-1.5 !px-3 text-xs"
                          >
                            <Download className="h-3.5 w-3.5" /> {res.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions: Prev / Complete / Next */}
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                    <button
                      type="button"
                      disabled={currentIdx <= 0}
                      onClick={() => setSelectedLessonId(flatLessons[currentIdx - 1].id)}
                      className="btn-secondary"
                    >
                      <ChevronLeft className="h-4 w-4" /> Previous
                    </button>

                    <button
                      type="button"
                      disabled={completeMutation.isPending || currentLesson.status === 'COMPLETED'}
                      onClick={() => completeMutation.mutate(currentLesson.id)}
                      className="btn-primary"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {currentLesson.status === 'COMPLETED'
                        ? 'Lesson Completed'
                        : completeMutation.isPending
                          ? 'Saving...'
                          : 'Mark Lesson Complete'}
                    </button>

                    <button
                      type="button"
                      disabled={currentIdx >= flatLessons.length - 1}
                      onClick={() => setSelectedLessonId(flatLessons[currentIdx + 1].id)}
                      className="btn-secondary"
                    >
                      Next <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* Inline Contextual AI Assistant */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand-600" /> Contextual Lesson AI Assistant
              </h3>
              <Link href="/dashboard/ai" className="text-xs font-medium text-brand-700 hover:underline">
                Full AI Workspace →
              </Link>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ask a question about this lesson or request practice questions..."
                className="input-field flex-1"
              />
              <button
                type="button"
                disabled={aiMutation.isPending || aiQuestion.trim().length < 2}
                onClick={() => aiMutation.mutate(aiQuestion)}
                className="btn-primary"
              >
                {aiMutation.isPending ? 'Thinking...' : 'Ask AI'}
              </button>
            </div>
            {aiReply && (
              <div className="mt-4 rounded-lg border border-brand-200 bg-brand-50/40 p-4 text-sm text-slate-800">
                <SafeMarkdown content={aiReply.answer} />
                {aiReply.citations.length > 0 && (
                  <div className="mt-2 text-xs text-brand-800 font-medium">
                    Sources: {aiReply.citations.map((c) => c.title).join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
