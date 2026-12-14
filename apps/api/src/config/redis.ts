import Redis from 'ioredis';
import { env } from './env';
import { logger } from '../utils/logger';

let redisClient: Redis | null = null;
let redisAvailable = false;

export function getRedis(): Redis | null {
  if (redisClient) return redisClient;
  try {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy(times) {
        if (times > 5) return null;
        return Math.min(times * 200, 2000);
      },
      lazyConnect: true,
    });
    redisClient.on('ready', () => {
      redisAvailable = true;
      logger.info('Redis connected');
    });
    redisClient.on('error', (err) => {
      redisAvailable = false;
      logger.warn('Redis unavailable, operating in degraded mode', { error: err.message });
    });
    redisClient.connect().catch(() => {
      redisAvailable = false;
    });
    return redisClient;
  } catch {
    return null;
  }
}

export function isRedisAvailable(): boolean {
  return redisAvailable && redisClient?.status === 'ready';
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!isRedisAvailable() || !redisClient) return null;
  try {
    const val = await redisClient.get(key);
    return val ? (JSON.parse(val) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
  if (!isRedisAvailable() || !redisClient) return;
  try {
    await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    // Graceful degradation
  }
}

export async function cacheDel(key: string): Promise<void> {
  if (!isRedisAvailable() || !redisClient) return;
  try {
    await redisClient.del(key);
  } catch {
    // Graceful degradation
  }
}
