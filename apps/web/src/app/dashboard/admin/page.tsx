'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Activity, Award, DollarSign, Shield, Sparkles, Users } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { apiFetch } from '@/lib/api';

interface AdminDashboardData {
  overview: {
    totalUsers: number;
    totalCourses: number;
    publishedCourses: number;
    totalEnrollments: number;
    completionRate: number;
    certificatesCount: number;
    sandboxRevenueUsd: number;
    atRiskCount: number;
  };
  usersByRole: Array<{ role: string; count: number }>;
  recentAuditLogs: Array<{ id: string; action: string; resourceType: string; createdAt: string; actor?: { email: string } }>;
  aiObservability: {
    enabled: boolean;
    provider: string;
    totalRequests: number;
    totalTokens: number;
    estimatedCostUsd: number;
    avgLatencyMs: number;
    costAlertThresholdUsd: number;
  };
  systemHealth: {
    api: string;
    database: string;
    fastApiAnalytics: string;
    queues: { redisConnected: boolean };
  };
}

interface AdminUserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  role: { name: string };
}

export default function AdminDashboardPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiFetch<AdminDashboardData>('/analytics/admin/dashboard'),
  });

  const { data: users = [] } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<AdminUserRow[]>('/analytics/admin/users'),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ userId, roleName, isActive }: { userId: string; roleName?: string; isActive?: boolean }) =>
      apiFetch(`/analytics/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleName, isActive }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
  });

  if (isLoading || !data) {
    return <div className="card-surface p-8 text-sm text-slate-500">Loading administrator control center...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Administrator Control Center</h1>
        <p className="mt-1 text-sm text-slate-600">
          Platform governance, user &amp; role management, sandbox revenue, AI observability, audit trails, and system health.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Users', value: data.overview.totalUsers, icon: Users },
          { label: 'Completion Rate', value: `${data.overview.completionRate}%`, icon: Activity },
          { label: 'Sandbox Revenue', value: `$${data.overview.sandboxRevenueUsd}`, icon: DollarSign },
          { label: 'Certificates Issued', value: data.overview.certificatesCount, icon: Award },
        ].map((k) => (
          <div key={k.label} className="card-surface p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>{k.label}</span>
              <k.icon className="h-4 w-4 text-brand-700" />
            </div>
            <div className="mt-2 text-2xl font-bold text-navy-900">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Role Distribution & AI Observability */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900">Users by Role</h2>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.usersByRole}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="role" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand-600" /> AI Observability &amp; System Health
          </h2>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-slate-500">AI Feature Flag</dt>
              <dd className="mt-1 font-bold text-emerald-700">{data.aiObservability.enabled ? 'ENABLED' : 'DISABLED'}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-slate-500">AI Provider</dt>
              <dd className="mt-1 font-bold text-navy-900">{data.aiObservability.provider}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-slate-500">AI Requests / Tokens</dt>
              <dd className="mt-1 font-bold text-navy-900">{data.aiObservability.totalRequests} / {data.aiObservability.totalTokens}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-slate-500">Avg Latency / Cost</dt>
              <dd className="mt-1 font-bold text-navy-900">{data.aiObservability.avgLatencyMs}ms · ${data.aiObservability.estimatedCostUsd}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 text-xs">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">API: {data.systemHealth.api}</span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">PostgreSQL: {data.systemHealth.database}</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
              FastAPI: {data.systemHealth.fastApiAnalytics}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
              Redis/BullMQ: {data.systemHealth.queues.redisConnected ? 'connected' : 'degraded'}
            </span>
          </div>
        </div>
      </div>

      {/* User & Role Management */}
      <div className="card-surface p-6 overflow-x-auto">
        <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
          <Shield className="h-4 w-4 text-brand-700" /> User &amp; Role Management
        </h2>
        <table className="mt-4 w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-4">User</th>
              <th className="py-2 pr-4">Email</th>
              <th className="py-2 pr-4">Role</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 pr-4 font-semibold text-navy-900">{u.firstName} {u.lastName}</td>
                <td className="py-2.5 pr-4 text-slate-600">{u.email}</td>
                <td className="py-2.5 pr-4">
                  <select
                    value={u.role.name}
                    onChange={(e) => updateUserMutation.mutate({ userId: u.id, roleName: e.target.value })}
                    className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                    aria-label={`Role for ${u.email}`}
                  >
                    <option value="LEARNER">LEARNER</option>
                    <option value="INSTRUCTOR">INSTRUCTOR</option>
                    <option value="COURSE_AUTHOR">COURSE_AUTHOR</option>
                    <option value="ASSESSOR">ASSESSOR</option>
                    <option value="ADMINISTRATOR">ADMINISTRATOR</option>
                  </select>
                </td>
                <td className="py-2.5">
                  <button
                    type="button"
                    onClick={() => updateUserMutation.mutate({ userId: u.id, isActive: !u.isActive })}
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {u.isActive ? 'Active' : 'Suspended'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Audit Logs */}
      <div className="card-surface p-6">
        <h2 className="text-base font-bold text-navy-900">Recent Audit Logs</h2>
        <div className="mt-3 space-y-2 text-xs">
          {data.recentAuditLogs.slice(0, 10).map((log) => (
            <div key={log.id} className="flex flex-wrap items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>
                <strong className="text-navy-900">{log.action}</strong> on{' '}
                <span className="font-mono text-brand-700">{log.resourceType}</span>
                {log.actor?.email ? ` by ${log.actor.email}` : ''}
              </span>
              <span className="text-slate-400">{new Date(log.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
