import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  template: string;
  variables: Record<string, unknown>;
  idempotencyKey?: string;
}

class MockEmailService {
  async send(msg: EmailMessage): Promise<{ delivered: boolean; mode: string; eventId: string }> {
    logger.info('Sending email via mock provider', {
      to: msg.to,
      subject: msg.subject,
      template: msg.template,
      provider: env.EMAIL_PROVIDER,
    });

    if (msg.idempotencyKey) {
      const existing = await prisma.integrationEvent.findUnique({
        where: { idempotencyKey: msg.idempotencyKey },
      });
      if (existing) {
        return { delivered: true, mode: 'mock-idempotent-hit', eventId: existing.id };
      }
    }

    const event = await prisma.integrationEvent.create({
      data: {
        provider: 'email',
        eventType: `email.${msg.template}`,
        idempotencyKey: msg.idempotencyKey,
        status: 'PROCESSED',
        payloadJson: {
          to: msg.to,
          subject: msg.subject,
          template: msg.template,
          mode: 'mock',
        },
      },
    });
    return { delivered: true, mode: 'mock', eventId: event.id };
  }
}

export const emailService = new MockEmailService();
