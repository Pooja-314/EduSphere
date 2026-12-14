'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Award, Download, ShieldCheck } from 'lucide-react';
import { apiFetch, API_BASE_URL, getAccessToken, ApiClientError } from '@/lib/api';

interface CertificateItem {
  id: string;
  verificationCode: string;
  finalScore: number;
  issuedAt: string;
  course: { id: string; title: string; difficulty: string };
}

interface EnrollmentItem {
  courseId: string;
  progressPercent: number;
  course: { id: string; title: string };
}

export default function CertificatesPage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: certs = [] } = useQuery({
    queryKey: ['my-certificates'],
    queryFn: () => apiFetch<CertificateItem[]>('/certificates/me'),
  });

  const { data: enrollments = [] } = useQuery({
    queryKey: ['my-enrollments'],
    queryFn: () => apiFetch<EnrollmentItem[]>('/enrollments/me'),
  });

  const issueMutation = useMutation({
    mutationFn: (courseId: string) => apiFetch(`/certificates/issue/${courseId}`, { method: 'POST' }),
    onSuccess: () => {
      setError(null);
      setMessage('Certificate verified and issued by EduSphere backend!');
      queryClient.invalidateQueries({ queryKey: ['my-certificates'] });
    },
    onError: (err) => {
      setMessage(null);
      setError(err instanceof ApiClientError ? err.message : 'Not eligible for certificate yet');
    },
  });

  const downloadCert = async (certId: string, code: string) => {
    const token = getAccessToken();
    const res = await fetch(`${API_BASE_URL}/certificates/${certId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${code}.html`;
    a.click();
  };

  const issuedCourseIds = new Set(certs.map((c) => c.course.id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Certificates &amp; Credentials</h1>
        <p className="mt-1 text-sm text-slate-600">
          Certificates are issued strictly after backend verification of lesson completion and passing assessment scores.
        </p>
      </div>

      {message && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</div>}

      <div className="card-surface p-6">
        <h2 className="text-lg font-bold text-navy-900">Earned Certificates ({certs.length})</h2>
        {certs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Complete a course and pass all assessments to earn your first certificate.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {certs.map((cert) => (
              <div key={cert.id} className="rounded-xl border border-brand-200 bg-brand-50/30 p-5">
                <div className="flex items-center justify-between">
                  <Award className="h-6 w-6 text-brand-700" />
                  <span className="font-mono text-xs font-semibold text-brand-800">{cert.verificationCode}</span>
                </div>
                <h3 className="mt-3 font-bold text-navy-900">{cert.course.title}</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Final Score: <strong>{cert.finalScore}%</strong> · Issued {new Date(cert.issuedAt).toLocaleDateString()}
                </p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => downloadCert(cert.id, cert.verificationCode)}
                    className="btn-primary !py-1.5 !px-3 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                  <Link href="/verify" className="btn-secondary !py-1.5 !px-3 text-xs">
                    <ShieldCheck className="h-3.5 w-3.5" /> Public Verify
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card-surface p-6">
        <h2 className="text-base font-bold text-navy-900">Check Eligibility &amp; Claim Certificate</h2>
        <div className="mt-4 space-y-3">
          {enrollments
            .filter((e) => !issuedCourseIds.has(e.courseId))
            .map((e) => (
              <div key={e.courseId} className="flex items-center justify-between rounded-lg border border-slate-200 p-4">
                <div>
                  <div className="font-semibold text-navy-900 text-sm">{e.course.title}</div>
                  <div className="text-xs text-slate-500">Lesson Progress: {e.progressPercent}%</div>
                </div>
                <button
                  type="button"
                  onClick={() => issueMutation.mutate(e.courseId)}
                  disabled={issueMutation.isPending}
                  className="btn-secondary !py-1.5 text-xs"
                >
                  Request Server Verification
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
