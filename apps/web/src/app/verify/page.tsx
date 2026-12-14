'use client';

import { useState } from 'react';
import { Award, CheckCircle2, Search, ShieldAlert } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';

interface VerifiedCert {
  valid: boolean;
  verificationCode: string;
  learnerName: string;
  courseTitle: string;
  difficulty: string;
  finalScore: number;
  issuedAt: string;
}

export default function VerifyCertificatePage() {
  const [code, setCode] = useState('EDUSPHERE-CERT-2026-FS001');
  const [result, setResult] = useState<VerifiedCert | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const data = await apiFetch<VerifiedCert>(`/certificates/verify/${encodeURIComponent(code.trim())}`, {
        skipAuth: true,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Award className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-3xl font-bold text-navy-900">Verify an EduSphere Certificate</h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter a certificate verification ID to validate authenticity directly against the EduSphere registry.
        </p>
      </div>

      <form onSubmit={handleVerify} className="mt-8 flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="EDUSPHERE-CERT-2026-FS001"
          className="input-field flex-1"
          aria-label="Certificate Verification Code"
        />
        <button type="submit" disabled={loading} className="btn-primary">
          <Search className="h-4 w-4" /> {loading ? 'Verifying...' : 'Verify'}
        </button>
      </form>

      {error && (
        <div className="mt-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="mt-6 card-surface border-emerald-200 bg-emerald-50/40 p-6">
          <div className="flex items-center gap-2 text-emerald-700 font-semibold">
            <CheckCircle2 className="h-5 w-5" /> Authentic Verified Credential
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-slate-500">Recipient</dt>
              <dd className="font-semibold text-navy-900">{result.learnerName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Verification Code</dt>
              <dd className="font-mono font-semibold text-brand-700">{result.verificationCode}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Course Completed</dt>
              <dd className="font-semibold text-navy-900">{result.courseTitle}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Final Score</dt>
              <dd className="font-semibold text-navy-900">{result.finalScore}%</dd>
            </div>
            <div>
              <dt className="text-slate-500">Issued Date</dt>
              <dd className="font-semibold text-navy-900">{new Date(result.issuedAt).toLocaleDateString()}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Difficulty</dt>
              <dd className="font-semibold text-navy-900">{result.difficulty}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
