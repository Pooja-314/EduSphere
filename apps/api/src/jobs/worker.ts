import { Worker } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { emailService } from '../services/integrations/email.service';
import { prisma } from '../config/prisma';
import { ragService } from '../modules/ai/rag.service';

const connection = { url: env.REDIS_URL };

const notificationWorker = new Worker(
  'edusphere-notifications',
  async (job) => {
    logger.info('Processing notification job', { jobId: job.id, name: job.name });
    if (job.name === 'send-email') {
      await emailService.send(job.data);
    }
  },
  { connection, concurrency: 5 }
);

const aiIngestionWorker = new Worker(
  'edusphere-ai-ingestion',
  async (job) => {
    logger.info('Processing AI ingestion job', { jobId: job.id, data: job.data });
    const { sourceType, sourceId } = job.data as { sourceType: string; sourceId: string };
    if (sourceType === 'LESSON') {
      const lesson = await prisma.lesson.findUnique({
        where: { id: sourceId },
        include: { topic: true },
      });
      if (lesson) {
        await ragService.indexDocument({
          sourceType: 'LESSON',
          sourceId: lesson.id,
          courseId: lesson.topic.courseId,
          title: lesson.title,
          content: lesson.contentMarkdown,
          accessScope: 'COURSE_ENROLLED',
        });
      }
    }
  },
  { connection, concurrency: 2 }
);

for (const w of [notificationWorker, aiIngestionWorker]) {
  w.on('failed', async (job, err) => {
    logger.error('Background worker job failed', {
      queue: w.name,
      jobId: job?.id,
      attemptsMade: job?.attemptsMade,
      error: err.message,
    });
    await prisma.integrationEvent
      .create({
        data: {
          provider: 'bullmq',
          eventType: `${w.name}.dead_letter`,
          status: 'FAILED',
          payloadJson: { jobId: job?.id, data: job?.data },
          errorMessage: err.message,
        },
      })
      .catch(() => {});
  });
}

async function shutdown() {
  logger.info('Shutting down BullMQ workers gracefully...');
  await Promise.all([notificationWorker.close(), aiIngestionWorker.close()]);
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

logger.info('EduSphere BullMQ workers started');
