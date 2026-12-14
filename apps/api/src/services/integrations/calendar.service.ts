import { prisma } from '../../config/prisma';
import { logger } from '../../utils/logger';

export interface CalendarReminderInput {
  userId: string;
  title: string;
  dueAt: Date;
  description: string;
  idempotencyKey?: string;
}

class MockCalendarService {
  async scheduleReminder(input: CalendarReminderInput) {
    logger.info('Scheduling calendar reminder via mock adapter', {
      userId: input.userId,
      title: input.title,
      dueAt: input.dueAt.toISOString(),
    });

    const event = await prisma.integrationEvent.create({
      data: {
        provider: 'calendar',
        eventType: 'calendar.reminder_scheduled',
        idempotencyKey: input.idempotencyKey,
        status: 'PROCESSED',
        payloadJson: {
          userId: input.userId,
          title: input.title,
          dueAt: input.dueAt.toISOString(),
          mode: 'mock',
        },
      },
    });
    return { scheduled: true, mode: 'mock', calendarEventId: event.id };
  }
}

export const calendarService = new MockCalendarService();
