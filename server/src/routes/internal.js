import { Router } from 'express';
import { z } from 'zod';
import { requireServiceKey } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { applyPolicyJobResult } from '../services/policyLifecycleService.js';
import { asyncHandler } from '../utils/response.js';

const router = Router();

const callbackSchema = z
  .object({
    jobId: z.string().min(1),
    type: z.enum(['ingest', 'workflow_generate']),
    policyId: z.string().min(1),
    policyVersion: z.number().int().optional(),
    status: z.enum(['succeeded', 'failed']),
    result: z.unknown().nullable().optional(),
    error: z.object({ code: z.string(), message: z.string() }).nullable().optional(),
  })
  .strict();

router.post(
  '/rag/callback',
  requireServiceKey,
  validate(callbackSchema),
  asyncHandler(async (req, res) => {
    await applyPolicyJobResult(req.body);
    return res.status(200).json({ received: true });
  })
);

export default router;
