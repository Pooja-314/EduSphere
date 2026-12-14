import { Queue } from 'bullmq';
import { env } from '../config/env';
import { isRedisAvailable } from '../config/redis';
import { logger } from '../utils/logger';
import { emailService } from '../services/integrations/email.service';

const connection = { url: env.REDIS_URL };

let notificationQueue: Queue | null = null;
let certificateQueue: Queue | null = null;
let aiIngestionQueue: Queue | null = null;

function initQueues() {
  if (!isRedisAvailable()) return;
  if (!notificationQueue) {
    notificationQueue = new Queue('edusphere-notifications', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });
  }
  if (!certificateQueue) {
    certificateQueue = new Queue('edusphere-certificates', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });
  }
  if (!aiIngestionQueue) {
    aiIngestionQueue = new Queue('edusphere-ai-ingestion', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1500 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });
  }
}

export async function enqueueEmailJob(payload: {
  to: string;
  subject: string;
  template: string;
  variables: Record<string, unknown>;
  idempotencyKey?: string;
}) {
  initQueues();
  if (notificationQueue && isRedisAvailable()) {
    await notificationQueue.add('send-email', payload, {
      jobId: payload.idempotencyKey,
    });
    return { queued: true };
  }
  // Graceful fallback when Redis is unavailable
  await emailService.send(payload);
  return { queued: false, executedInline: true };
}

export async function enqueueAiIngestionJob(payload: { sourceType: string; sourceId: string; courseId?: string }) {
  initQueues();
  if (aiIngestionQueue && isRedisAvailable()) {
    await aiIngestionQueue.add('ingest-document', payload, {
      jobId: `ingest-${payload.sourceType}-${payload.sourceId}-${Date.now()}`,
    });
    return { queued: true };
  }
  logger.info('AI ingestion skipped inline queue (Redis unavailable)', payload);
  return { queued: false };
}

export async function getQueueMetrics() {
  initQueues();
  if (!isRedisAvailable() || !notificationQueue || !certificateQueue || !aiIngestionQueue) {
    return { redisConnected: false, queues: {} };
  }
  const [notifCounts, certCounts, aiCounts] = await Promise.all([
    notificationQueue.getJobCounts(),
    certificateQueue.getJobCounts(),
    aiIngestionQueue.getJobCounts(),
  ]);
  return {
    redisConnected: true,
    queues: {
      notifications: notifCounts,
      certificates: certCounts,
      aiIngestion: aiCounts,
    },
  };
}
