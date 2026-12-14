import { Router } from 'express';
import multer from 'multer';
import { createSubmissionSchema, gradeSubmissionSchema } from '@edusphere/validation';
import { assignmentsService } from './assignments.service';
import { storageService } from '../../services/integrations/storage.service';
import { authenticate, requireRoles } from '../../middleware/auth';
import { sendSuccess, AppError } from '../../utils/errors';
import { UPLOAD_LIMITS } from '@edusphere/shared-config';

export const assignmentsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES },
});

assignmentsRouter.get('/queue', authenticate, requireRoles('ASSESSOR', 'INSTRUCTOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const queue = await assignmentsService.getGradingQueue(req.user!.sub, req.user!.role);
    return sendSuccess(res, queue);
  } catch (err) {
    return next(err);
  }
});

assignmentsRouter.post('/upload', authenticate, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'No file uploaded');
    const uploaded = await storageService.uploadFile('submissions', req.file.originalname, req.file.mimetype, req.file.buffer);
    return sendSuccess(
      res,
      {
        fileKey: uploaded.fileKey,
        fileName: req.file.originalname,
        fileSizeBytes: req.file.size,
        storageBackend: uploaded.storageBackend,
      },
      201
    );
  } catch (err) {
    return next(err);
  }
});

assignmentsRouter.get('/files/download', authenticate, async (req, res, next) => {
  try {
    const key = req.query.key as string;
    if (!key) throw new AppError(400, 'KEY_REQUIRED', 'File key is required');
    const { buffer, contentType } = await storageService.downloadFile(key);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${key.split('/').pop() || 'resource.txt'}"`);
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

assignmentsRouter.get('/:assignmentId', authenticate, async (req, res, next) => {
  try {
    const data = await assignmentsService.getAssignment(req.params.assignmentId, req.user!.sub, req.user!.role);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
});

assignmentsRouter.post('/:assignmentId/submissions', authenticate, async (req, res, next) => {
  try {
    const input = createSubmissionSchema.parse(req.body);
    const submission = await assignmentsService.submitAssignment(req.params.assignmentId, req.user!.sub, input);
    return sendSuccess(res, submission, 201);
  } catch (err) {
    return next(err);
  }
});

assignmentsRouter.post(
  '/submissions/:submissionId/grade',
  authenticate,
  requireRoles('ASSESSOR', 'INSTRUCTOR', 'ADMINISTRATOR'),
  async (req, res, next) => {
    try {
      const input = gradeSubmissionSchema.parse(req.body);
      const result = await assignmentsService.gradeSubmission(req.params.submissionId, req.user!.sub, req.user!.role, input);
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }
);
