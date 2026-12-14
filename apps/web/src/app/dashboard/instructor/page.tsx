'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, ClipboardList, Users } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { apiFetch } from '@/lib/api';

interface InstructorDashboardData {
  totalCourses: number;
  totalEnrollments: number;
  pendingGradingCount: number;
  atRiskCount: number;
  courseStats: Array<{
    id: string;
    title: string;
    status: string;
    category: string;
    enrolledCount: number;
    completionRate: number;
    avgProgress: number;
    avgGrade: number;
  }>;
  atRiskLearners: Array<{
    userId: string;
    learnerName: string;
    email: string;
    courseTitle: string;
    progressPercent: number;
    riskLevel: string;
    reasons: string[];
    methodology: string;
  }>;
}

export default function InstructorDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['instructor-dashboard'],
    queryFn: () => apiFetch<InstructorDashboardData>('/analytics/instructor/dashboard'),
  });

  if (isLoading || !data) {
    return <div className="card-surface p-8 text-sm text-slate-500">Loading instructor analytics...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Instructor Analytics &amp; Cohort Monitor</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track course enrollments, completion rates, pending grading, and explainable at-risk indicators.
          </p>
        </div>
        <Link href="/dashboard/author" className="btn-primary">
          Open Course Builder
        </Link>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Managed Courses', value: data.totalCourses, icon: BookOpen, tone: 'bg-brand-50 text-brand-700' },
          { label: 'Total Enrollments', value: data.totalEnrollments, icon: Users, tone: 'bg-indigo-50 text-indigo-700' },
          { label: 'Pending Grading', value: data.pendingGradingCount, icon: ClipboardList, tone: 'bg-amber-50 text-amber-700' },
          { label: 'At-Risk Learners', value: data.atRiskCount, icon: AlertTriangle, tone: 'bg-red-50 text-red-700' },
        ].map((k) => (
          <div key={k.label} className="card-surface p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">{k.label}</span>
              <div className={`rounded-lg p-2 ${k.tone}`}><k.icon className="h-4 w-4" /></div>
            </div>
            <div className="mt-3 text-2xl font-bold text-navy-900">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Recharts Completion & Progress Chart */}
      <div className="card-surface p-6">
        <h2 className="text-base font-bold text-navy-900">Course Progress vs. Completion Rate (%)</h2>
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.courseStats.map((c) => ({ name: c.title.slice(0, 20), Progress: c.avgProgress, Completion: c.completionRate }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="Progress" fill="#0f766e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Completion" fill="#1e293b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* At-Risk Learners */}
      <div className="card-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-navy-900">At-Risk Learners (Explainable Threshold Rules)</h2>
          <span className="text-[11px] font-medium text-slate-500">Rule-based indicators · Not ML predictions</span>
        </div>
        {data.atRiskLearners.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No learners currently meet at-risk thresholds.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {data.atRiskLearners.map((item) => (
              <div key={`${item.userId}-${item.courseTitle}`} className="rounded-xl border border-red-200/80 bg-red-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-navy-900">{item.learnerName}</span>{' '}
                    <span className="text-xs text-slate-500">({item.email})</span>
                    <div className="text-xs text-slate-600">Course: {item.courseTitle} · Progress: {item.progressPercent}%</div>
                  </div>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                    {item.riskLevel} RISK
                  </span>
                </div>
                <ul className="mt-2 list-disc pl-5 text-xs text-red-900 space-y-0.5">
                  {item.reasons.map((r) => <li key={r}>{r}</li>)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
