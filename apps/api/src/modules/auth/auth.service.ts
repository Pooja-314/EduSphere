import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { signAccessToken, signRefreshToken, verifyRefreshToken, hashToken } from '../../utils/jwt';
import { enqueueEmailJob } from '../../jobs/queues';
import type { UserRole } from '@edusphere/shared-types';

function toAuthUser(user: {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  tenantId: string;
  isActive: boolean;
  role: { name: string };
}) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    avatarUrl: user.avatarUrl,
    tenantId: user.tenantId,
    isActive: user.isActive,
    role: user.role.name as UserRole,
  };
}

export class AuthService {
  async issueTokenPair(
    user: { id: string; email: string; tenantId: string; role: { name: string } },
    meta?: { familyId?: string; userAgent?: string; ipAddress?: string }
  ) {
    const familyId = meta?.familyId || crypto.randomUUID();
    const jti = crypto.randomUUID();

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role.name as UserRole,
      tenantId: user.tenantId,
    });

    const refreshToken = signRefreshToken({ sub: user.id, familyId, jti });
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const record = await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt,
        userAgent: meta?.userAgent,
        ipAddress: meta?.ipAddress,
      },
    });

    return { accessToken, refreshToken, tokenRecordId: record.id };
  }

  async register(input: { email: string; password: string; firstName: string; lastName: string }, meta?: { userAgent?: string; ipAddress?: string }) {
    const email = input.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const learnerRole = await prisma.role.findUnique({ where: { name: 'LEARNER' } });
    if (!learnerRole) {
      throw new AppError(500, 'ROLE_NOT_FOUND', 'Default LEARNER role is not seeded');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        roleId: learnerRole.id,
        lastActiveAt: new Date(),
      },
      include: { role: true },
    });

    const tokens = await this.issueTokenPair(user, meta);

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'USER_REGISTERED',
        resourceType: 'USER',
        resourceId: user.id,
        ipAddress: meta?.ipAddress,
      },
    });

    await enqueueEmailJob({
      to: user.email,
      subject: 'Welcome to EduSphere!',
      template: 'welcome',
      variables: { firstName: user.firstName },
      idempotencyKey: `welcome-${user.id}`,
    });

    return {
      user: toAuthUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  async login(input: { email: string; password: string }, meta?: { userAgent?: string; ipAddress?: string }) {
    const email = input.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email },
      include: { role: true },
    });
    if (!user || !user.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    });

    const tokens = await this.issueTokenPair(user, meta);
    return {
      user: toAuthUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  async refresh(refreshToken: string, meta?: { userAgent?: string; ipAddress?: string }) {
    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired');
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { role: true } } },
    });

    if (!stored) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token not recognized');
    }

    // Reuse detection: if token was already revoked, revoke entire family
    if (stored.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError(401, 'TOKEN_REUSE_DETECTED', 'Refresh token reuse detected. All sessions in this family have been revoked.');
    }

    if (stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
    }

    // Rotate refresh token
    const nextTokens = await this.issueTokenPair(stored.user, {
      familyId: payload.familyId,
      userAgent: meta?.userAgent,
      ipAddress: meta?.ipAddress,
    });

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(), replacedById: nextTokens.tokenRecordId },
    });

    return {
      user: toAuthUser(stored.user),
      accessToken: nextTokens.accessToken,
      refreshToken: nextTokens.refreshToken,
    };
  }

  async logout(refreshToken: string) {
    const tokenHash = hashToken(refreshToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  }

  async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    // Always return success to prevent email enumeration
    if (!user) return { message: 'If an account exists for that email, a reset link has been sent.' };

    const rawToken = crypto.randomBytes(24).toString('hex');
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    await enqueueEmailJob({
      to: user.email,
      subject: 'EduSphere Password Reset Request',
      template: 'password_reset',
      variables: { resetPath: `/reset-password?token=${rawToken}` },
    });

    return {
      message: 'If an account exists for that email, a reset link has been sent.',
      ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const tokenHash = hashToken(token);
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid or expired');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    return { message: 'Password updated successfully. Please sign in with your new password.' };
  }

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    return {
      ...toAuthUser(user),
      bio: user.bio,
      learningStreak: user.learningStreak,
      lastActiveAt: user.lastActiveAt,
      createdAt: user.createdAt,
    };
  }
}

export const authService = new AuthService();
