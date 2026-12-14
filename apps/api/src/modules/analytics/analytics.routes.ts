import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, requireRoles } from '../../middleware/auth';
import { sendSuccess, AppError } from '../../utils/errors';
import { AT_RISK_THRESHOLDS } from '@edusphere/shared-config';
import { getQueueMetrics } from '../../jobs/queues';

export const analyticsRouter = Router();

// Helper to compute transparent rule-based at-risk indicators
async function computeAtRiskLearners(courseIds?: string[]) {
  const enrollments = await prisma.enrollment.findMany({
    where: {
      status: 'ACTIVE',
      ...(courseIds ? { courseId: { in: courseIds } } : {}),
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true, lastActiveAt: true } },
      course: { select: { id: true, title: true } },
    },
  });

  const now = Date.now();
  const atRisk = [];

  for (const enr of enrollments) {
    const reasons: string[] = [];
    const daysEnrolled = Math.max(1, Math.floor((now - enr.enrolledAt.getTime()) / (1000 * 60 * 60 * 24)));
    const lastActive = enr.user.lastActiveAt || enr.lastAccessedAt;
    const inactiveDays = Math.floor((now - lastActive.getTime()) / (1000 * 60 * 60 * 24));

    if (inactiveDays >= AT_RISK_THRESHOLDS.MAX_INACTIVE_DAYS) {
      reasons.push(`Inactive for ${inactiveDays} days (threshold: ${AT_RISK_THRESHOLDS.MAX_INACTIVE_DAYS}d)`);
    }
    if (daysEnrolled >= 14 && enr.progressPercent < AT_RISK_THRESHOLDS.MIN_PROGRESS_RATIO * 100) {
      reasons.push(`Low progress (${enr.progressPercent}% after ${daysEnrolled} days enrolled)`);
    }

    const failedAttempts = await prisma.assessmentAttempt.count({
      where: { userId: enr.userId, assessment: { courseId: enr.courseId }, passed: false },
    });
    if (failedAttempts >= AT_RISK_THRESHOLDS.REPEATED_FAILURE_COUNT) {
      reasons.push(`${failedAttempts} failed assessment attempts (threshold: ${AT_RISK_THRESHOLDS.REPEATED_FAILURE_COUNT})`);
    }

    if (reasons.length > 0) {
      atRisk.push({
        userId: enr.userId,
        learnerName: `${enr.user.firstName} ${enr.user.lastName}`,
        email: enr.user.email,
        courseId: enr.courseId,
        courseTitle: enr.course.title,
        progressPercent: enr.progressPercent,
        inactiveDays,
        failedAttempts,
        riskLevel: reasons.length >= 2 ? 'HIGH' : 'MEDIUM',
        reasons,
        methodology: 'Transparent rule-based heuristic (not ML)',
      });
    }
  }

  return atRisk;
}

// Learner Dashboard
analyticsRouter.get('/learner/dashboard', authenticate, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const [user, enrollments, grades, certificates, activities, notifications, recommendedCourses] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, firstName: true, lastName: true, learningStreak: true } }),
      prisma.enrollment.findMany({
        where: { userId, status: { not: 'CANCELLED' } },
        orderBy: { lastAccessedAt: 'desc' },
        include: {
          course: {
            include: {
              category: true,
              assessments: { where: { status: 'PUBLISHED' }, select: { id: true, title: true, dueAt: true } },
              assignments: { select: { id: true, title: true, dueAt: true } },
            },
          },
        },
      }),
      prisma.grade.findMany({
        where: { userId },
        orderBy: { gradedAt: 'desc' },
        take: 10,
      }),
      prisma.certificate.findMany({
        where: { userId },
        include: { course: { select: { title: true, slug: true } } },
      }),
      prisma.learningActivity.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.course.findMany({
        where: {
          status: 'PUBLISHED',
          enrollments: { none: { userId } },
        },
        take: 3,
        include: { category: true },
      }),
    ]);

    const overallProgress =
      enrollments.length > 0
        ? Number((enrollments.reduce((acc, e) => acc + e.progressPercent, 0) / enrollments.length).toFixed(1))
        : 0;

    const upcomingAssessments = enrollments.flatMap((e) =>
      e.course.assessments.map((a) => ({ ...a, courseId: e.courseId, courseTitle: e.course.title }))
    );
    const upcomingAssignments = enrollments.flatMap((e) =>
      e.course.assignments.map((a) => ({ ...a, courseId: e.courseId, courseTitle: e.course.title }))
    );

    return sendSuccess(res, {
      user,
      overallProgress,
      enrolledCount: enrollments.length,
      completedCount: enrollments.filter((e) => e.status === 'COMPLETED').length,
      certificatesCount: certificates.length,
      enrollments,
      upcomingAssessments,
      upcomingAssignments,
      recentGrades: grades,
      certificates,
      activities,
      notifications,
      recommendedCourses,
    });
  } catch (err) {
    return next(err);
  }
});

// Instructor Dashboard
analyticsRouter.get('/instructor/dashboard', authenticate, requireRoles('INSTRUCTOR', 'COURSE_AUTHOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const isAdmin = req.user!.role === 'ADMINISTRATOR';

    const courses = await prisma.course.findMany({
      where: isAdmin ? undefined : { instructors: { some: { userId } } },
      include: {
        category: true,
        enrollments: { select: { id: true, progressPercent: true, status: true } },
        _count: { select: { topics: true, assessments: true, assignments: true } },
      },
    });

    const courseIds = courses.map((c) => c.id);
    const [pendingSubmissions, atRiskLearners, grades] = await Promise.all([
      prisma.assignmentSubmission.count({
        where: { assignment: { courseId: { in: courseIds } }, status: 'SUBMITTED' },
      }),
      computeAtRiskLearners(courseIds),
      prisma.grade.findMany({
        where: { courseId: { in: courseIds } },
        select: { courseId: true, scorePercent: true },
      }),
    ]);

    const courseStats = courses.map((c) => {
      const enrCount = c.enrollments.length;
      const completed = c.enrollments.filter((e) => e.status === 'COMPLETED').length;
      const avgProgress = enrCount > 0 ? Number((c.enrollments.reduce((s, e) => s + e.progressPercent, 0) / enrCount).toFixed(1)) : 0;
      const cGrades = grades.filter((g) => g.courseId === c.id);
      const avgGrade = cGrades.length > 0 ? Number((cGrades.reduce((s, g) => s + g.scorePercent, 0) / cGrades.length).toFixed(1)) : 0;

      return {
        id: c.id,
        title: c.title,
        slug: c.slug,
        status: c.status,
        difficulty: c.difficulty,
        category: c.category.name,
        enrolledCount: enrCount,
        completedCount: completed,
        completionRate: enrCount > 0 ? Number(((completed / enrCount) * 100).toFixed(1)) : 0,
        avgProgress,
        avgGrade,
        topicsCount: c._count.topics,
        assessmentsCount: c._count.assessments,
        assignmentsCount: c._count.assignments,
      };
    });

    return sendSuccess(res, {
      totalCourses: courses.length,
      totalEnrollments: courses.reduce((s, c) => s + c.enrollments.length, 0),
      pendingGradingCount: pendingSubmissions,
      atRiskCount: atRiskLearners.length,
      courseStats,
      atRiskLearners,
    });
  } catch (err) {
    return next(err);
  }
});

// Administrator Dashboard & Governance
analyticsRouter.get('/admin/dashboard', authenticate, requireRoles('ADMINISTRATOR'), async (req, res, next) => {
  try {
    const [
      totalUsers,
      usersByRole,
      totalCourses,
      publishedCourses,
      enrollments,
      payments,
      certificatesCount,
      atRiskLearners,
      recentAuditLogs,
      aiUsageAgg,
      queueMetrics,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.role.findMany({ include: { _count: { select: { users: true } } } }),
      prisma.course.count(),
      prisma.course.count({ where: { status: 'PUBLISHED' } }),
      prisma.enrollment.findMany({ select: { status: true, progressPercent: true, enrolledAt: true } }),
      prisma.payment.findMany({ where: { status: 'SUCCEEDED' }, select: { amountCents: true, createdAt: true } }),
      prisma.certificate.count(),
      computeAtRiskLearners(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: { actor: { select: { email: true, firstName: true, lastName: true } } },
      }),
      prisma.aIUsageRecord.aggregate({
        _count: { id: true },
        _sum: { totalTokens: true, estimatedCostUsd: true },
        _avg: { latencyMs: true },
      }),
      getQueueMetrics(),
    ]);

    const completedEnrollments = enrollments.filter((e) => e.status === 'COMPLETED').length;
    const completionRate = enrollments.length > 0 ? Number(((completedEnrollments / enrollments.length) * 100).toFixed(1)) : 0;
    const sandboxRevenueUsd = Number((payments.reduce((s, p) => s + p.amountCents, 0) / 100).toFixed(2));

    // Also try fetching FastAPI analytics service health
    let fastApiStatus = 'unavailable';
    try {
      const resp = await fetch(`${env.ANALYTICS_SERVICE_URL}/health`, { signal: AbortSignal.timeout(2000) });
      if (resp.ok) fastApiStatus = 'healthy';
    } catch {
      fastApiStatus = 'degraded';
    }

    return sendSuccess(res, {
      overview: {
        totalUsers,
        totalCourses,
        publishedCourses,
        totalEnrollments: enrollments.length,
        completedEnrollments,
        completionRate,
        certificatesCount,
        sandboxRevenueUsd,
        atRiskCount: atRiskLearners.length,
      },
      usersByRole: usersByRole.map((r) => ({ role: r.name, count: r._count.users })),
      atRiskLearners,
      recentAuditLogs,
      aiObservability: {
        enabled: env.AI_ENABLED,
        provider: env.AI_PROVIDER,
        totalRequests: aiUsageAgg._count.id,
        totalTokens: aiUsageAgg._sum.totalTokens || 0,
        estimatedCostUsd: Number((aiUsageAgg._sum.estimatedCostUsd || 0).toFixed(4)),
        avgLatencyMs: Math.round(aiUsageAgg._avg.latencyMs || 0),
        costAlertThresholdUsd: env.AI_COST_ALERT_THRESHOLD_USD,
      },
      systemHealth: {
        api: 'healthy',
        database: 'healthy',
        fastApiAnalytics: fastApiStatus,
        queues: queueMetrics,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Admin User & Role Management
analyticsRouter.get('/admin/users', authenticate, requireRoles('ADMINISTRATOR'), async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        isActive: true,
        learningStreak: true,
        lastActiveAt: true,
        createdAt: true,
        role: { select: { id: true, name: true } },
        _count: { select: { enrollments: true, certificates: true } },
      },
    });
    return sendSuccess(res, users);
  } catch (err) {
    return next(err);
  }
});

analyticsRouter.patch('/admin/users/:userId', authenticate, requireRoles('ADMINISTRATOR'), async (req, res, next) => {
  try {
    const body = z
      .object({
        roleName: z.enum(['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR']).optional(),
        isActive: z.boolean().optional(),
      })
      .parse(req.body);

    let roleId: string | undefined;
    if (body.roleName) {
      const role = await prisma.role.findUnique({ where: { name: body.roleName } });
      if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
      roleId = role.id;
    }

    const updated = await prisma.user.update({
      where: { id: req.params.userId },
      data: {
        ...(roleId ? { roleId } : {}),
        ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
      },
      include: { role: true },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user!.sub,
        action: 'USER_UPDATED_BY_ADMIN',
        resourceType: 'USER',
        resourceId: updated.id,
        detailsJson: body,
      },
    });

    return sendSuccess(res, {
      id: updated.id,
      email: updated.email,
      role: updated.role.name,
      isActive: updated.isActive,
    });
  } catch (err) {
    return next(err);
  }
});

// Notifications
analyticsRouter.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const items = await prisma.notification.findMany({
      where: { userId: req.user!.sub },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return sendSuccess(res, items);
  } catch (err) {
    return next(err);
  }
});

analyticsRouter.patch('/notifications/:id/read', authenticate, async (req, res, next) => {
  try {
    const notif = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!notif || notif.userId !== req.user!.sub) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }
    const updated = await prisma.notification.update({
      where: { id: req.params.id },
      data: { isRead: true, readAt: new Date() },
    });
    return sendSuccess(res, updated);
  } catch (err) {
    return next(err);
  }
});
