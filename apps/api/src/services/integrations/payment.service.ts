import crypto from 'crypto';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';

export class SandboxPaymentService {
  signWebhookPayload(rawPayload: string): string {
    return crypto.createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET).update(rawPayload).digest('hex');
  }

  verifyWebhookSignature(rawPayload: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = this.signWebhookPayload(rawPayload);
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  }

  async createCheckoutSession(userId: string, courseId: string, idempotencyKey: string) {
    const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
    if (course.priceCents <= 0) {
      throw new AppError(400, 'COURSE_IS_FREE', 'Free courses do not require payment checkout');
    }

    const existingEnrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existingEnrollment && existingEnrollment.status !== 'CANCELLED') {
      throw new AppError(409, 'ALREADY_ENROLLED', 'You are already enrolled in this course');
    }

    const sessionId = `sbx_sess_${crypto.randomBytes(10).toString('hex')}`;
    return prisma.payment.create({
      data: {
        userId,
        courseId,
        amountCents: course.priceCents,
        currency: 'USD',
        provider: 'sandbox',
        providerSessionId: sessionId,
        idempotencyKey,
        status: 'PENDING',
      },
    });
  }

  async processWebhook(providerEventId: string, providerSessionId: string, eventType: 'payment.succeeded' | 'payment.failed') {
    const duplicate = await prisma.paymentEvent.findUnique({ where: { providerEventId } });
    if (duplicate) {
      return { idempotent: true, paymentId: duplicate.paymentId };
    }

    return prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { providerSessionId } });
      if (!payment) {
        throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment session not found');
      }

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          providerEventId,
          eventType,
          payloadJson: { providerSessionId, eventType, mode: 'sandbox' },
        },
      });

      const newStatus = eventType === 'payment.succeeded' ? 'SUCCEEDED' : 'FAILED';
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: { status: newStatus },
      });

      if (newStatus === 'SUCCEEDED') {
        await tx.enrollment.upsert({
          where: { userId_courseId: { userId: payment.userId, courseId: payment.courseId } },
          update: { status: 'ACTIVE', paymentId: payment.id },
          create: {
            userId: payment.userId,
            courseId: payment.courseId,
            status: 'ACTIVE',
            paymentId: payment.id,
          },
        });

        await tx.notification.create({
          data: {
            userId: payment.userId,
            type: 'ENROLLMENT_CONFIRMED',
            title: 'Paid Enrollment Confirmed (Sandbox)',
            message: 'Your sandbox payment succeeded and your course enrollment is now active.',
            linkUrl: `/courses/${payment.courseId}`,
          },
        });
      }

      return { idempotent: false, payment: updated };
    });
  }
}

export const paymentService = new SandboxPaymentService();
