import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function createRateLimiter(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const identity = req.user?.sub || req.ip || 'anonymous';
    const key = `${keyPrefix}:${identity}`;
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    res.setHeader('x-ratelimit-limit', String(maxRequests));
    res.setHeader('x-ratelimit-remaining', String(Math.max(0, maxRequests - bucket.count)));

    if (bucket.count > maxRequests) {
      return next(
        new AppError(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests. Please slow down and try again shortly.')
      );
    }
    return next();
  };
}
