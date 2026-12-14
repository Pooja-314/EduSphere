'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@edusphere/validation';
import { z } from 'zod';
import { Lock, Mail, Sparkles } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiClientError } from '@/lib/api';

type LoginForm = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  { label: 'Learner (Maya)', email: 'learner@edusphere.edu', pass: 'Learner123!', route: '/dashboard' },
  { label: 'Instructor (Dr. Chen)', email: 'instructor@edusphere.edu', pass: 'Instructor123!', route: '/dashboard/instructor' },
  { label: 'Course Author (Clara)', email: 'author@edusphere.edu', pass: 'Author123!', route: '/dashboard/author' },
  { label: 'Assessor (David)', email: 'assessor@edusphere.edu', pass: 'Assessor123!', route: '/dashboard/assessor' },
  { label: 'Administrator (Elena)', email: 'admin@edusphere.edu', pass: 'Admin123!', route: '/dashboard/admin' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginForm) => {
    setError(null);
    try {
      const user = await login(values.email, values.password);
      if (user.role === 'ADMINISTRATOR') router.push('/dashboard/admin');
      else if (user.role === 'INSTRUCTOR') router.push('/dashboard/instructor');
      else if (user.role === 'COURSE_AUTHOR') router.push('/dashboard/author');
      else if (user.role === 'ASSESSOR') router.push('/dashboard/assessor');
      else router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to sign in. Please check your credentials.');
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl items-center justify-center px-4 py-12">
      <div className="grid w-full gap-8 md:grid-cols-2">
        <div className="card-surface p-8">
          <h1 className="text-2xl font-bold text-navy-900">Sign in to EduSphere</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Access your role workspace, courses, assessments, and AI learning assistant.
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email Address</label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  placeholder="learner@edusphere.edu"
                  className="input-field !pl-9"
                  {...register('email')}
                />
              </div>
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-slate-700">Password</label>
                <Link href="/forgot-password" className="text-xs font-medium text-brand-700 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  className="input-field !pl-9"
                  {...register('password')}
                />
              </div>
              {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
            </div>

            <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            New to EduSphere?{' '}
            <Link href="/register" className="font-semibold text-brand-700 hover:underline">
              Create a learner account
            </Link>
          </p>
        </div>

        <div className="card-surface bg-navy-900 p-8 text-white border-navy-800">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/20 px-3 py-1 text-xs font-semibold text-brand-200">
            <Sparkles className="h-3.5 w-3.5" /> Seeded Synthetic Demo Accounts
          </div>
          <h2 className="mt-4 text-xl font-bold">Quick-Fill Role Portal</h2>
          <p className="mt-1.5 text-sm text-slate-300">
            Select any synthetic account below to populate the form and test server-enforced RBAC across all five roles.
          </p>
          <div className="mt-5 space-y-2.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setValue('email', acc.email);
                  setValue('password', acc.pass);
                }}
                className="flex w-full items-center justify-between rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2.5 text-left text-sm hover:border-brand-500 hover:bg-slate-800 transition-colors"
              >
                <div>
                  <div className="font-semibold text-white">{acc.label}</div>
                  <div className="text-xs text-slate-400">{acc.email}</div>
                </div>
                <span className="rounded bg-brand-700/80 px-2 py-0.5 text-[11px] font-medium text-white">Fill</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
