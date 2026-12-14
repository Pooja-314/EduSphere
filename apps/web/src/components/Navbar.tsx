'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { GraduationCap, BookOpen, ShieldCheck, Sparkles, LogOut, LayoutDashboard } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export function Navbar() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  const getDashboardHref = () => {
    if (!user) return '/login';
    switch (user.role) {
      case 'ADMINISTRATOR':
        return '/dashboard/admin';
      case 'INSTRUCTOR':
        return '/dashboard/instructor';
      case 'COURSE_AUTHOR':
        return '/dashboard/author';
      case 'ASSESSOR':
        return '/dashboard/assessor';
      default:
        return '/dashboard';
    }
  };

  const navLinkClass = (href: string) =>
    `text-sm font-medium transition-colors ${
      pathname === href ? 'text-brand-700' : 'text-slate-600 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-brand-400 shadow-sm">
              <GraduationCap className="h-5 w-5 text-brand-500" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-navy-900">EduSphere</span>
              <span className="ml-1.5 hidden rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-700 sm:inline-block">
                Enterprise LMS
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6" aria-label="Primary Navigation">
            <Link href="/courses" className={navLinkClass('/courses')}>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4" /> Catalog
              </span>
            </Link>
            <Link href="/verify" className={navLinkClass('/verify')}>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Verify Certificate
              </span>
            </Link>
            {user && (
              <>
                <Link href={getDashboardHref()} className={navLinkClass(getDashboardHref())}>
                  <span className="inline-flex items-center gap-1.5">
                    <LayoutDashboard className="h-4 w-4" /> Workspace
                  </span>
                </Link>
                <Link href="/dashboard/ai" className={navLinkClass('/dashboard/ai')}>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-brand-600" /> AI Assistant
                  </span>
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-sm font-semibold text-slate-800">
                  {user.firstName} {user.lastName}
                </span>
                <span className="text-[11px] font-medium text-brand-700">{user.role.replace('_', ' ')}</span>
              </div>
              <button
                onClick={handleLogout}
                className="btn-secondary !px-3 !py-1.5 text-xs"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-secondary !py-2">
                Sign In
              </Link>
              <Link href="/register" className="btn-primary !py-2">
                Get Started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
