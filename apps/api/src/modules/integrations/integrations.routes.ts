import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { paymentService } from '../../services/integrations/payment.service';
import { getVideoProviderStatus } from '../../services/integrations/video.service';
import { calendarService } from '../../services/integrations/calendar.service';
import { sendSuccess, AppError } from '../../utils/errors';

export const integrationsRouter = Router();

integrationsRouter.get('/status', authenticate, (_req, res) => {
  return sendSuccess(res, {
    video: getVideoProviderStatus(),
    storage: { provider: 'minio-s3', mode: 's3-with-local-fallback' },
    email: { provider: 'mock-email', mode: 'mock' },
    calendar: { provider: 'mock-calendar', mode: 'mock' },
    payments: { provider: 'sandbox-payments', mode: 'sandbox' },
  });
});

integrationsRouter.post('/payments/checkout', authenticate, async (req, res, next) => {
  try {
    const body = z.object({ courseId: z.string().uuid(), idempotencyKey: z.string().min(8).max(128) }).parse(req.body);
    const payment = await paymentService.createCheckoutSession(req.user!.sub, body.courseId, body.idempotencyKey);
    const sampleWebhookBody = JSON.stringify({
      providerEventId: `evt_${payment.providerSessionId}`,
      providerSessionId: payment.providerSessionId,
      eventType: 'payment.succeeded',
    });
    const sandboxSignature = paymentService.signWebhookPayload(sampleWebhookBody);

    return sendSuccess(
      res,
      {
        payment,
        mode: 'sandbox',
        sandboxCompleteHint: {
          endpoint: '/api/v1/integrations/payments/webhook',
          signatureHeader: 'x-edusphere-signature',
          signature: sandboxSignature,
          payload: JSON.parse(sampleWebhookBody),
        },
      },
      201
    );
  } catch (err) {
    return next(err);
  }
});

integrationsRouter.post('/payments/webhook', async (req, res, next) => {
  try {
    const rawPayload = JSON.stringify(req.body);
    const signature = req.headers['x-edusphere-signature'] as string | undefined;
    if (!paymentService.verifyWebhookSignature(rawPayload, signature)) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook HMAC signature verification failed');
    }
    const body = z
      .object({
        providerEventId: z.string().min(4),
        providerSessionId: z.string().min(4),
        eventType: z.enum(['payment.succeeded', 'payment.failed']),
      })
      .parse(req.body);

    const result = await paymentService.processWebhook(body.providerEventId, body.providerSessionId, body.eventType);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

integrationsRouter.post('/calendar/reminders', authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().min(2).max(200),
        dueAt: z.string().datetime(),
        description: z.string().max(1000).default('EduSphere Learning Deadline'),
      })
      .parse(req.body);
    const result = await calendarService.scheduleReminder({
      userId: req.user!.sub,
      title: body.title,
      dueAt: new Date(body.dueAt),
      description: body.description,
    });
    return sendSuccess(res, result, 201);
  } catch (err) {
    return next(err);
  }
});

integrationsRouter.get('/video/stream/:videoId', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  return res.json({
    success: true,
    mode: 'mock',
    message: 'Mock video stream manifest ready for EduSphere Lesson Player',
  });
});
