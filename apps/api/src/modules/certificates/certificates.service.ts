import crypto from 'crypto';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export class CertificatesService {
  async checkEligibility(userId: string, courseId: string) {
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        assessments: { where: { status: 'PUBLISHED' }, select: { id: true, passingScorePercent: true } },
      },
    });
    if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!enrollment || enrollment.status === 'CANCELLED') {
      return { eligible: false, reasons: ['Not enrolled in this course'], progressPercent: 0, averageScore: 0 };
    }

    const totalLessons = await prisma.lesson.count({ where: { topic: { courseId } } });
    const completedLessons = await prisma.lessonProgress.count({
      where: { userId, lesson: { topic: { courseId } }, status: 'COMPLETED' },
    });

    const reasons: string[] = [];
    if (totalLessons > 0 && completedLessons < totalLessons) {
      reasons.push(`Complete all lessons (${completedLessons}/${totalLessons} completed)`);
    }

    let totalBestScore = 0;
    let passedCount = 0;
    for (const assessment of course.assessments) {
      const best = await prisma.assessmentAttempt.findFirst({
        where: { assessmentId: assessment.id, userId, status: 'GRADED' },
        orderBy: { scorePercent: 'desc' },
      });
      if (!best || !best.passed) {
        reasons.push('Pass all required published assessments');
      } else {
        passedCount += 1;
        totalBestScore += best.scorePercent || 0;
      }
    }

    const averageScore =
      course.assessments.length > 0 && passedCount > 0
        ? Number((totalBestScore / course.assessments.length).toFixed(1))
        : 100;

    return {
      eligible: reasons.length === 0,
      reasons: Array.from(new Set(reasons)),
      progressPercent: totalLessons > 0 ? Number(((completedLessons / totalLessons) * 100).toFixed(1)) : 100,
      averageScore,
    };
  }

  async issueCertificate(userId: string, courseId: string) {
    const existing = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId, courseId } },
      include: { course: true, user: { select: { firstName: true, lastName: true, email: true } } },
    });
    if (existing) return existing;

    // Server-side eligibility enforcement — never trust frontend state
    const eligibility = await this.checkEligibility(userId, courseId);
    if (!eligibility.eligible) {
      throw new AppError(403, 'CERTIFICATE_INELIGIBLE', `Certificate requirements not met: ${eligibility.reasons.join('; ')}`, eligibility);
    }

    const [user, course] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, email: true } }),
      prisma.course.findUnique({
        where: { id: courseId },
        include: { instructors: { include: { user: { select: { firstName: true, lastName: true } } } } },
      }),
    ]);

    const verificationCode = `EDUSPHERE-CERT-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const cert = await prisma.$transaction(async (tx) => {
      const created = await tx.certificate.create({
        data: {
          verificationCode,
          userId,
          courseId,
          finalScore: eligibility.averageScore,
          metadataJson: {
            learnerName: `${user?.firstName || ''} ${user?.lastName || ''}`.trim(),
            courseTitle: course?.title || '',
            instructorName: course?.instructors[0]
              ? `${course.instructors[0].user.firstName} ${course.instructors[0].user.lastName}`
              : 'EduSphere Faculty',
          },
        },
        include: { course: true, user: { select: { firstName: true, lastName: true, email: true } } },
      });

      await tx.notification.create({
        data: {
          userId,
          type: 'CERTIFICATE_ISSUED',
          title: 'Certificate Issued',
          message: `Your verified certificate (${verificationCode}) for "${course?.title}" is ready!`,
          linkUrl: '/dashboard/certificates',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'CERTIFICATE_ISSUED',
          resourceType: 'CERTIFICATE',
          resourceId: created.id,
          detailsJson: { courseId, verificationCode, finalScore: eligibility.averageScore },
        },
      });

      return created;
    });

    return cert;
  }

  async listMyCertificates(userId: string) {
    return prisma.certificate.findMany({
      where: { userId },
      orderBy: { issuedAt: 'desc' },
      include: { course: { select: { id: true, title: true, slug: true, difficulty: true } } },
    });
  }

  async verifyCertificate(verificationCode: string) {
    const cert = await prisma.certificate.findUnique({
      where: { verificationCode },
      include: {
        course: { select: { id: true, title: true, difficulty: true, durationMinutes: true } },
        user: { select: { firstName: true, lastName: true } },
      },
    });
    if (!cert) {
      throw new AppError(404, 'CERTIFICATE_NOT_FOUND', 'No valid certificate matches this verification code');
    }
    return {
      valid: true,
      verificationCode: cert.verificationCode,
      learnerName: `${cert.user.firstName} ${cert.user.lastName}`,
      courseTitle: cert.course.title,
      difficulty: cert.course.difficulty,
      finalScore: cert.finalScore,
      issuedAt: cert.issuedAt,
    };
  }

  renderCertificateHtml(cert: {
    verificationCode: string;
    finalScore: number;
    issuedAt: Date;
    user: { firstName: string; lastName: string };
    course: { title: string };
  }) {
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>EduSphere Certificate - ${cert.verificationCode}</title>
<style>
  body { font-family: Georgia, serif; background: #f8fafc; display: flex; justify-content: center; padding: 40px; }
  .card { width: 820px; background: #ffffff; border: 12px solid #1e3a5f; padding: 48px; text-align: center; box-shadow: 0 20px 50px rgba(15,23,42,0.12); }
  .badge { color: #0f766e; letter-spacing: 3px; font-size: 13px; text-transform: uppercase; font-family: sans-serif; font-weight: 700; }
  h1 { color: #0f172a; font-size: 38px; margin: 16px 0 8px; }
  .name { color: #1e3a5f; font-size: 32px; font-weight: 700; margin: 20px 0; border-bottom: 2px solid #e2e8f0; display: inline-block; padding-bottom: 6px; }
  .course { color: #0f766e; font-size: 24px; margin: 12px 0 24px; }
  .meta { font-family: sans-serif; color: #475569; font-size: 13px; margin-top: 32px; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 16px; }
</style></head>
<body><div class="card">
  <div class="badge">EduSphere Enterprise Learning Credential</div>
  <h1>Certificate of Completion</h1>
  <p>This certifies that</p>
  <div class="name">${cert.user.firstName} ${cert.user.lastName}</div>
  <p>has successfully completed all curriculum and assessment requirements for</p>
  <div class="course">${cert.course.title}</div>
  <p>Final Verified Score: <strong>${cert.finalScore}%</strong></p>
  <div class="meta">
    <span>Issued: ${cert.issuedAt.toISOString().slice(0, 10)}</span>
    <span>Verification ID: <strong>${cert.verificationCode}</strong></span>
  </div>
</div></body></html>`;
  }
}

export const certificatesService = new CertificatesService();
