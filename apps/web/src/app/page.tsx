import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Layers,
  Lock,
  Sparkles,
  Users,
} from 'lucide-react';

export default function LandingPage() {
  return (
    <div className="bg-slate-50">
      {/* Hero */}
      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(20,184,166,0.18),_transparent_55%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-3.5 py-1 text-xs font-semibold text-brand-200">
              <Sparkles className="h-3.5 w-3.5" /> Grounded RAG Learning Assistant &amp; Verified Credentials
            </div>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Enterprise Learning,{' '}
              <span className="text-brand-400">Engineered for Mastery.</span>
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-300">
              EduSphere unifies structured course authoring, sequential prerequisite enforcement,
              deterministic assessments, rubric-based grading, explainable learning analytics, and
              role-authorized AI assistance in one cohesive platform.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/courses" className="btn-primary !px-6 !py-3 text-base">
                Explore Course Catalog <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-800/70 px-6 py-3 text-base font-semibold text-white hover:bg-slate-800 transition-colors"
              >
                Launch Role Demo
              </Link>
            </div>
          </div>

          <div className="mt-14 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'User Roles', value: '5 RBAC Portals' },
              { label: 'Retrieval Engine', value: 'PostgreSQL pgvector' },
              { label: 'Analytics Engine', value: 'FastAPI + Explainable Rules' },
              { label: 'Credentials', value: 'Server-Verified Certs' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-700/80 bg-slate-800/50 p-4">
                <div className="text-xs font-medium uppercase tracking-wider text-slate-400">{stat.label}</div>
                <div className="mt-1 text-lg font-bold text-white">{stat.value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform Capabilities */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-3xl font-bold tracking-tight text-navy-900">Built for Every Role in Your Organization</h2>
          <p className="mt-3 text-slate-600">
            Clear service boundaries, server-enforced business rules, and dedicated experiences for Learners,
            Instructors, Course Authors, Assessors, and Administrators.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: BookOpen,
              title: 'Structured Course Player',
              desc: 'Sequential topic hierarchies, prerequisite enforcement, video playback tracking, and downloadable resources.',
            },
            {
              icon: CheckCircle2,
              title: 'Assessments & Rubric Grading',
              desc: 'Timed MCQ, multi-select, and true/false exams with attempt limits plus rubric-scored project submissions.',
            },
            {
              icon: Sparkles,
              title: 'Grounded AI & Learning Plan Agent',
              desc: 'Tenant-scoped RAG answers with source citations and a bounded, human-approved personalized study plan workflow.',
            },
            {
              icon: BarChart3,
              title: 'Explainable Learning Analytics',
              desc: 'FastAPI cohort metrics and transparent, threshold-based at-risk learner detection without black-box claims.',
            },
            {
              icon: Award,
              title: 'Verifiable Certificates',
              desc: 'Backend-validated eligibility checks with unique verification IDs and instant public credential verification.',
            },
            {
              icon: Lock,
              title: 'Enterprise Security & Governance',
              desc: 'JWT refresh token rotation, RBAC + resource-level authorization, audit logs, and prompt-injection defenses.',
            },
          ].map((item) => (
            <div key={item.title} className="card-surface p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <item.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-navy-900">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Enrollment & Pricing Tiers */}
      <section className="border-t border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl font-bold tracking-tight text-navy-900">Flexible Enrollment Options</h2>
            <p className="mt-2 text-slate-600">
              Free open-access courses and sandbox-verified paid specialization tracks.
            </p>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                name: 'Open Learner',
                price: '$0',
                period: 'Free forever',
                features: ['Access all free published courses', 'Automatic quiz grading & progress tracking', 'Grounded AI course assistant', 'Verified completion certificates'],
                cta: 'Create Free Account',
                href: '/register',
                featured: false,
              },
              {
                name: 'Professional Tracks',
                price: '$49',
                period: 'per specialized course (Sandbox)',
                features: ['Paid enterprise architecture tracks', 'Rubric-evaluated capstone projects', 'Personalized Learning Plan Agent', 'Priority assessor re-evaluation'],
                cta: 'Browse Courses',
                href: '/courses',
                featured: true,
              },
              {
                name: 'Enterprise Campus',
                price: 'Custom',
                period: 'Organization deployment',
                features: ['All 5 RBAC portals & audit logs', 'Dedicated PostgreSQL + pgvector', 'Configurable OpenAI-compatible LLM', 'Docker & CI/CD governance'],
                cta: 'Sign In as Admin Demo',
                href: '/login',
                featured: false,
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className={`rounded-2xl p-6 flex flex-col justify-between ${
                  tier.featured
                    ? 'border-2 border-brand-600 bg-brand-50/30 shadow-md'
                    : 'card-surface'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-navy-900">{tier.name}</h3>
                    {tier.featured && (
                      <span className="rounded-full bg-brand-700 px-2.5 py-0.5 text-xs font-semibold text-white">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold text-navy-900">{tier.price}</span>
                    <span className="text-xs text-slate-500">{tier.period}</span>
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-600">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href={tier.href}
                  className={`mt-8 w-full ${tier.featured ? 'btn-primary' : 'btn-secondary'}`}
                >
                  {tier.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-brand-700" />
            <span className="font-semibold text-slate-700">EduSphere LMS</span>
            <span>— Enterprise AI-Powered Learning Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/courses" className="hover:text-slate-900">Catalog</Link>
            <Link href="/verify" className="hover:text-slate-900">Verify Certificate</Link>
            <Link href="/login" className="hover:text-slate-900">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
