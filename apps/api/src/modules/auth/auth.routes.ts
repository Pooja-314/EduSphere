import { Router } from 'express';
import { registerSchema, loginSchema, refreshSchema, forgotPasswordSchema, resetPasswordSchema } from '@edusphere/validation';
import { authService } from './auth.service';
import { authenticate } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';
import { sendSuccess } from '../../utils/errors';

export const authRouter = Router();

const authLimiter = createRateLimiter('auth', 40, 60 * 1000);

authRouter.post('/register', authLimiter, async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const result = await authService.register(input, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    return sendSuccess(res, result, 201);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/login', authLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await authService.login(input, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const result = await authService.refresh(refreshToken, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const result = await authService.logout(refreshToken);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const result = await authService.forgotPassword(email);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/reset-password', authLimiter, async (req, res, next) => {
  try {
    const { token, newPassword } = resetPasswordSchema.parse(req.body);
    const result = await authService.resetPassword(token, newPassword);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const me = await authService.getMe(req.user!.sub);
    return sendSuccess(res, me);
  } catch (err) {
    return next(err);
  }
});
