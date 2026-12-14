'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Clock, Search, Star, Users, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  difficulty: string;
  status: string;
  durationMinutes: number;
  priceCents: number;
  ratingAverage: number;
  ratingCount: number;
  isEnrolled: boolean;
  category: { id: string; name: string; slug: string };
  instructors: Array<{ user: { firstName: string; lastName: string } }>;
  _count: { enrollments: number; topics: number; assessments: number };
}

interface Category {
  id: string;
  name: string;
  slug: string;
}

export default function CoursesCatalogPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [difficulty, setDifficulty] = useState('');

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<Category[]>('/courses/categories', { skipAuth: true }),
  });

  const { data: courses = [], isLoading } = useQuery({
    queryKey: ['courses', search, category, difficulty],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (category) qs.set('category', category);
      if (difficulty) qs.set('difficulty', difficulty);
      return apiFetch<CourseItem[]>(`/courses?${qs.toString()}`);
    },
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-navy-900">Course Catalog</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Discover structured, assessment-backed courses across AI engineering, distributed systems, and full-stack development.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-6 card-surface p-4 grid gap-3 md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses by title or topic..."
            className="input-field !pl-9"
            aria-label="Search courses"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="input-field"
          aria-label="Filter by category"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>{c.name}</option>
          ))}
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="input-field"
          aria-label="Filter by difficulty"
        >
          <option value="">All Difficulty Levels</option>
          <option value="BEGINNER">Beginner</option>
          <option value="INTERMEDIATE">Intermediate</option>
          <option value="ADVANCED">Advanced</option>
        </select>
      </div>

      {/* Course Grid */}
      {isLoading ? (
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card-surface h-72 animate-pulse bg-slate-100" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="mt-8 card-surface p-12 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-3 text-base font-semibold text-slate-800">No courses match your filters</p>
          <button
            onClick={() => { setSearch(''); setCategory(''); setDifficulty(''); }}
            className="btn-secondary mt-4"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <div key={course.id} className="card-surface flex flex-col justify-between overflow-hidden hover:shadow-md transition-shadow">
              <div className="p-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                    {course.category.name}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    {course.difficulty}
                  </span>
                </div>

                <h2 className="mt-3 text-lg font-bold text-navy-900 line-clamp-2">{course.title}</h2>
                <p className="mt-2 text-sm text-slate-600 line-clamp-3">{course.shortDescription}</p>

                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {Math.round(course.durationMinutes / 60)}h
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" /> {course.ratingAverage} ({course.ratingCount})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" /> {course._count.enrollments} enrolled
                  </span>
                </div>

                {course.instructors[0] && (
                  <p className="mt-3 text-xs text-slate-500">
                    Instructor: <span className="font-medium text-slate-700">{course.instructors[0].user.firstName} {course.instructors[0].user.lastName}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-6 py-4">
                <div className="text-base font-bold text-navy-900">
                  {course.priceCents > 0 ? `$${(course.priceCents / 100).toFixed(2)}` : 'Free'}
                </div>
                <div className="flex items-center gap-2">
                  {course.isEnrolled && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Enrolled
                    </span>
                  )}
                  <Link href={`/courses/${course.id}`} className="btn-primary !py-1.5 !px-3.5 text-xs">
                    {course.isEnrolled ? 'Open Course' : 'View Details'}
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
