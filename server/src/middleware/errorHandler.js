import multer from 'multer';
import { AppError } from '../utils/errors.js';
import { fail } from '../utils/response.js';
import { env } from '../config/env.js';

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return fail(res, err.status, err.code, err.message, err.details);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return fail(res, 413, 'FILE_TOO_LARGE', 'Uploaded file exceeds size limit');
    }
    return fail(res, 400, 'VALIDATION_ERROR', err.message);
  }

  if (err?.name === 'CastError') {
    return fail(res, 404, 'NOT_FOUND', 'Resource not found');
  }

  if (err?.code === 11000) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Duplicate value for unique field', {
      fields: Object.keys(err.keyPattern || {}),
    });
  }

  if (env.nodeEnv !== 'test') {
    console.error('[server error]', err);
  }
  return fail(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}
