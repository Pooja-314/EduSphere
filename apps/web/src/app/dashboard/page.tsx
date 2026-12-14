'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Award, BookOpen, Calendar, CheckCircle2, Flame, PlayCircle, Sparkles, TrendingUp } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface LearnerDashboardData {
  user: { firstName: string; lastName: string; learningStreak: number };
  overallProgress: number;
  enrolledCount: number;
  completedCount: number;
  certificatesCount: number;
  enrollments: Array<{
    id: string;
    courseId: string;
    status: string;
    progressPercent: number;
    course: { id: string; title: string; difficulty: string; category: { name: string } };
  }>;
  upcomingAssessments: Array<{ id: string; title: string; courseTitle: string; dueAt?: string }>;
  upcomingAssignments: Array<{ id: string; title: string; courseTitle: string; dueAt: string }>;
  recentGrades: Array<{ id: string; sourceType: string; scorePercent: number; letterGrade: string; gradedAt: string }>;
  activities: Array<{ id: string; activityType: string; summary: string; createdAt: string }>;
  recommendedCourses: Array<{ id: string; title: string; shortDescription: string; difficulty: string }>;
}

export default function LearnerDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['learner-dashboard'],
    queryFn: () => apiFetch<LearnerDashboardData>('/analytics/learner/dashboard'),
  });

  if (isLoading || !data) {
    return <div className="card-surface p-8 text-sm text-slate-500">Loading your learning dashboard...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-navy-900 p-6 text-white shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Welcome back, {data.user.firstName}!</h1>
          <p className="mt-1 text-sm text-slate-300">
            Track your active courses, upcoming evaluations, verified certificates, and AI study plans.
          </p>
        </div>
        <Link href="/dashboard/ai" className="btn-primary !bg-brand-600 hover:!bg-brand-500">
          <Sparkles className="h-4 w-4" /> Open AI Learning Assistant
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Overall Progress', value: `${data.overallProgress}%`, icon: TrendingUp, color: 'text-brand-700 bg-brand-50' },
          { label: 'Learning Streak', value: `${data.user.learningStreak} days`, icon: Flame, color: 'text-amber-700 bg-amber-50' },
          { label: 'Enrolled Courses', value: `${data.enrolledCount} (${data.completedCount} done)`, icon: BookOpen, color: 'text-indigo-700 bg-indigo-50' },
          { label: 'Certificates', value: String(data.certificatesCount), icon: Award, color: 'text-emerald-700 bg-emerald-50' },
        ].map((kpi) => (
          <div key={kpi.label} className="card-surface p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{kpi.label}</span>
              <div className={`rounded-lg p-2 ${kpi.color}`}>
                <kpi.icon className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-navy-900">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Enrolled Courses / Continue Learning */}
      <div className="card-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-navy-900">Continue Learning</h2>
          <Link href="/courses" className="text-xs font-semibold text-brand-700 hover:underline">
            Explore More Courses →
          </Link>
        </div>
        {data.enrollments.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">You have not enrolled in any courses yet. Browse the catalog to get started.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {data.enrollments.map((enr) => (
              <div key={enr.id} className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-brand-700">{enr.course.category.name}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{enr.status}</span>
                  </div>
                  <h3 className="mt-2 font-bold text-navy-900">{enr.course.title}</h3>
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-slate-500 mb-1">
                      <span>Progress</span>
                      <span className="font-semibold text-slate-800">{enr.progressPercent}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-brand-600" style={{ width: `${enr.progressPercent}%` }} />
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <Link href={`/courses/${enr.courseId}/learn`} className="btn-primary !py-1.5 !px-3 text-xs flex-1">
                    <PlayCircle className="h-3.5 w-3.5" /> {enr.progressPercent > 0 ? 'Continue' : 'Start Course'}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Deadlines & Recent Grades */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-brand-700" /> Upcoming Assessments &amp; Assignments
          </h2>
          <div className="mt-4 space-y-2.5 text-sm">
            {data.upcomingAssessments.map((a) => (
              <Link
                key={a.id}
                href={`/assessments/${a.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 p-3 hover:border-brand-400"
              >
                <div>
                  <div className="font-semibold text-navy-900">{a.title}</div>
                  <div className="text-xs text-slate-500">Quiz · {a.courseTitle}</div>
                </div>
                <span className="text-xs font-semibold text-brand-700">Take →</span>
              </Link>
            ))}
            {data.upcomingAssignments.map((a) => (
              <Link
                key={a.id}
                href={`/assignments/${a.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 p-3 hover:border-brand-400"
              >
                <div>
                  <div className="font-semibold text-navy-900">{a.title}</div>
                  <div className="text-xs text-slate-500">
                    Assignment · Due {new Date(a.dueAt).toLocaleDateString()}
                  </div>
                </div>
                <span className="text-xs font-semibold text-brand-700">Open →</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Recent Grades &amp; Activity
          </h2>
          <div className="mt-4 space-y-2.5 text-sm">
            {data.recentGrades.slice(0, 4).map((g) => (
              <div key={g.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5">
                <span className="text-xs font-medium text-slate-600">{g.sourceType}</span>
                <span className="font-bold text-navy-900">
                  {g.scorePercent}% ({g.letterGrade})
                </span>
              </div>
            ))}
            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-semibold uppercase text-slate-400 mb-2">Recent Activity</div>
              {data.activities.slice(0, 4).map((act) => (
                <div key={act.id} className="py-1 text-xs text-slate-600">
                  • {act.summary}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recommended Courses */}
      {data.recommendedCourses.length > 0 && (
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900">Recommended Next Courses</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {data.recommendedCourses.map((c) => (
              <Link
                key={c.id}
                href={`/courses/${c.id}`}
                className="rounded-xl border border-slate-200 p-4 hover:border-brand-500 transition-colors"
              >
                <span className="text-[11px] font-semibold text-brand-700">{c.difficulty}</span>
                <h3 className="mt-1 font-bold text-navy-900 text-sm">{c.title}</h3>
                <p className="mt-1 text-xs text-slate-500 line-clamp-2">{c.shortDescription}</p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
