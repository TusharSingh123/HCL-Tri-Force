import { Router } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ragClient } from '../services/ragClient.js';
import { asyncHandler, ok } from '../utils/response.js';

const router = Router();

router.get('/config/public', (_req, res) =>
  ok(res, {
    supportEmail: env.supportEmail,
    supportPhone: env.supportPhone,
    supportHours: env.supportHours,
    maxUploadMb: 5,
  })
);

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const mongo = mongoose.connection.readyState === 1 ? 'up' : 'down';
    const rag = await ragClient.health();
    return ok(res, { status: 'ok', mongo, rag });
  })
);

export default router;
