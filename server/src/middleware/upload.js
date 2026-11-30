import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { errors } from '../utils/errors.js';

function createUploader({ subfolder, maxMb, allowedExts, allowedMimes }) {
  const destDir = path.resolve(env.storageDir, subfolder);
  fs.mkdirSync(destDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!allowedExts.includes(ext) || !allowedMimes.includes(file.mimetype)) {
        return cb(errors.unsupportedFileType(`Allowed extensions: ${allowedExts.join(', ')}`));
      }
      return cb(null, true);
    },
  });
}

export const policyUpload = createUploader({
  subfolder: 'policies',
  maxMb: 10,
  allowedExts: ['.pdf', '.docx', '.txt', '.md'],
  allowedMimes: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown',
    'application/octet-stream',
  ],
});

export const customerDocUpload = createUploader({
  subfolder: 'documents',
  maxMb: 5,
  allowedExts: ['.pdf', '.jpg', '.jpeg', '.png'],
  allowedMimes: ['application/pdf', 'image/jpeg', 'image/png'],
});
