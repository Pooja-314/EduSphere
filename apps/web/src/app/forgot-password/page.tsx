'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<{ message: string; devResetToken?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string; devResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuth: true,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center px-4 py-12">
      <div className="card-surface w-full p-8">
        <h1 className="text-2xl font-bold text-navy-900">Reset Your Password</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Enter your email address and we will issue a secure password reset token.
        </p>

        {error && <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {result && (
          <div className="mt-4 rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900">
            <p>{result.message}</p>
            {result.devResetToken && (
              <div className="mt-2">
                <p className="text-xs font-semibold">Development Sandbox Token:</p>
                <code className="mt-1 block break-all rounded bg-white p-2 text-xs">{result.devResetToken}</code>
                <Link
                  href={`/reset-password?token=${result.devResetToken}`}
                  className="mt-2 inline-block font-semibold text-brand-700 underline"
                >
                  Continue to Reset Password →
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email Address</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field mt-1"
              placeholder="learner@edusphere.edu"
            />
          </div>
          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? 'Sending...' : 'Request Reset Link'}
          </button>
        </form>
      </div>
    </div>
  );
}
