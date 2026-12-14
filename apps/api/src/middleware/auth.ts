import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, AccessTokenPayload } from '../utils/jwt';
import { AppError } from '../utils/errors';
import { prisma } from '../config/prisma';
import type { UserRole } from '@edusphere/shared-types';

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication token is required'));
  }
  const token = authHeader.slice(7).trim();
  try {
    const payload = verifyAccessToken(token);
    req.user = payload;
    return next();
  } catch {
    return next(new AppError(401, 'INVALID_TOKEN', 'Access token is invalid or expired'));
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      req.user = verifyAccessToken(authHeader.slice(7).trim());
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!allowed.includes(req.user.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', `Role ${req.user.role} is not authorized to perform this action`)
      );
    }
    return next();
  };
}

export async function verifyCourseManagePermission(userId: string, role: UserRole, courseId: string): Promise<boolean> {
  if (role === 'ADMINISTRATOR') return true;
  if (role !== 'INSTRUCTOR' && role !== 'COURSE_AUTHOR') return false;
  const link = await prisma.courseInstructor.findUnique({
    where: { courseId_userId: { courseId, userId } },
  });
  return Boolean(link && link.canEdit);
}
