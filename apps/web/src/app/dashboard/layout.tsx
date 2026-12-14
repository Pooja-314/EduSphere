'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  PenTool,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return <div className="mx-auto max-w-7xl p-10 text-sm text-slate-500">Loading EduSphere workspace...</div>;
  }

  const links = [
    { href: '/dashboard', label: 'Learner Overview', icon: LayoutDashboard, roles: ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR'] },
    { href: '/dashboard/certificates', label: 'Certificates', icon: Award, roles: ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR'] },
    { href: '/dashboard/ai', label: 'AI Assistant & Agent', icon: Sparkles, roles: ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR'] },
    { href: '/dashboard/instructor', label: 'Instructor Analytics', icon: BarChart3, roles: ['INSTRUCTOR', 'COURSE_AUTHOR', 'ADMINISTRATOR'] },
    { href: '/dashboard/author', label: 'Course Author Studio', icon: PenTool, roles: ['COURSE_AUTHOR', 'INSTRUCTOR', 'ADMINISTRATOR'] },
    { href: '/dashboard/assessor', label: 'Assessor Grading Queue', icon: ClipboardCheck, roles: ['ASSESSOR', 'INSTRUCTOR', 'ADMINISTRATOR'] },
    { href: '/dashboard/admin', label: 'Admin Control Center', icon: Shield, roles: ['ADMINISTRATOR'] },
  ].filter((item) => item.roles.includes(user.role));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="card-surface p-4 sticky top-24">
            <div className="mb-4 border-b border-slate-100 pb-3">
              <div className="text-sm font-bold text-navy-900">
                {user.firstName} {user.lastName}
              </div>
              <div className="text-xs font-medium text-brand-700">{user.role.replace('_', ' ')}</div>
            </div>
            <nav className="space-y-1" aria-label="Workspace Navigation">
              {links.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-brand-50 text-brand-800 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900'
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <Link
                href="/courses"
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-navy-900"
              >
                <BookOpen className="h-4 w-4" />
                <span>Browse Catalog</span>
              </Link>
            </nav>
          </div>
        </aside>

        <div className="lg:col-span-9">{children}</div>
      </div>
    </div>
  );
}
