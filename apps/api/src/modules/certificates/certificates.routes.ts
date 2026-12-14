import { Router } from 'express';
import { certificatesService } from './certificates.service';
import { authenticate } from '../../middleware/auth';
import { sendSuccess, AppError } from '../../utils/errors';
import { prisma } from '../../config/prisma';

export const certificatesRouter = Router();

certificatesRouter.get('/verify/:code', async (req, res, next) => {
  try {
    const verification = await certificatesService.verifyCertificate(req.params.code);
    return sendSuccess(res, verification);
  } catch (err) {
    return next(err);
  }
});

certificatesRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const certs = await certificatesService.listMyCertificates(req.user!.sub);
    return sendSuccess(res, certs);
  } catch (err) {
    return next(err);
  }
});

certificatesRouter.get('/eligibility/:courseId', authenticate, async (req, res, next) => {
  try {
    const status = await certificatesService.checkEligibility(req.user!.sub, req.params.courseId);
    return sendSuccess(res, status);
  } catch (err) {
    return next(err);
  }
});

certificatesRouter.post('/issue/:courseId', authenticate, async (req, res, next) => {
  try {
    const cert = await certificatesService.issueCertificate(req.user!.sub, req.params.courseId);
    return sendSuccess(res, cert, 201);
  } catch (err) {
    return next(err);
  }
});

certificatesRouter.get('/:certificateId/download', authenticate, async (req, res, next) => {
  try {
    const cert = await prisma.certificate.findUnique({
      where: { id: req.params.certificateId },
      include: { user: { select: { firstName: true, lastName: true } }, course: { select: { title: true } } },
    });
    if (!cert) throw new AppError(404, 'CERTIFICATE_NOT_FOUND', 'Certificate not found');
    if (cert.userId !== req.user!.sub && req.user!.role !== 'ADMINISTRATOR') {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to download this certificate');
    }
    const html = certificatesService.renderCertificateHtml(cert);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${cert.verificationCode}.html"`);
    return res.send(html);
  } catch (err) {
    return next(err);
  }
});
