import fs from 'node:fs/promises';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AuditLog, OWNER_TYPES, POLICY_CATEGORIES, Policy, User, Workflow } from '../models/index.js';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { policyUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { validateWorkflowForPublish } from '../engines/workflowValidator.js';
import { recordAudit } from '../services/auditService.js';
import { reconcilePolicyJob, startWorkflowGeneration } from '../services/policyLifecycleService.js';
import { ragClient } from '../services/ragClient.js';
import { errors } from '../utils/errors.js';
import { asyncHandler, ok, paginationMeta, parsePagination } from '../utils/response.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

const createPolicyBodySchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(POLICY_CATEGORIES),
  })
  .strict();

const generateWorkflowSchema = z
  .object({
    options: z.object({ maxStages: z.number().int().min(2).max(12).optional() }).strict().optional(),
  })
  .strict();

const stageEditSchema = z
  .object({
    key: z.string().trim().regex(/^[a-z0-9_]+$/),
    order: z.number().int().min(1),
    name: z.string().trim().min(1),
    customerDescription: z.string().trim().default(''),
    ownerType: z.enum(OWNER_TYPES),
    slaHours: z.number().positive().nullable(),
    isTerminal: z.boolean(),
    requiredDocuments: z
      .array(z.object({ key: z.string().min(1), label: z.string().min(1), description: z.string().default('') }).strict())
      .default([]),
    commonBlockers: z
      .array(
        z
          .object({
            code: z.string().min(1),
            label: z.string().min(1),
            customerMessage: z.string().min(1),
            typicalResolutionHours: z.number().positive().nullable().default(null),
          })
          .strict()
      )
      .default([]),
    customerNextAction: z.string().nullable().default(null),
    exitCriteria: z.string().default(''),
    sourceRefs: z.array(z.any()).default([]),
  })
  .strict();

const patchWorkflowSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    stages: z.array(stageEditSchema).min(1).optional(),
  })
  .strict();

const createUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(8).max(128),
    role: z.enum(['manager', 'admin']),
  })
  .strict();

const patchUserSchema = z
  .object({
    isActive: z.boolean().optional(),
    role: z.enum(['customer', 'manager', 'admin']).optional(),
    name: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

// --- Policies ---
router.post(
  '/policies',
  policyUpload.single('file'),
  validate(createPolicyBodySchema),
  asyncHandler(async (req, res) => {
    if (!req.file) throw errors.validation({ file: ['Policy file is required'] });

    const { title, description, category } = req.body;
    const prev = await Policy.findOne({ title }).sort({ version: -1 });
    const version = prev ? prev.version + 1 : 1;

    const policy = await Policy.create({
      title,
      description: description || '',
      category,
      version,
      file: {
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        storagePath: req.file.path,
      },
      status: 'ingesting',
      uploadedBy: req.user._id,
    });

    try {
      const { jobId } = await ragClient.ingestPolicy({
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        policyId: String(policy._id),
        policyVersion: policy.version,
        title: policy.title,
        category: policy.category,
      });
      // Atomic $set avoids clobbering fast async RAG callbacks with stale policy.status.
      await Policy.updateOne({ _id: policy._id }, { $set: { ragJobId: jobId } });
      policy.ragJobId = jobId;

      if (env.ragMode === 'mock') {
        setImmediate(() => reconcilePolicyJob(policy._id).catch(() => {}));
      }
    } catch (err) {
      policy.status = 'failed';
      policy.error = { code: 'RAG_UNAVAILABLE', message: err.message };
      await policy.save();
    }

    await recordAudit({ req, action: 'policy.upload', targetType: 'policy', targetId: policy._id, metadata: { title, version } });
    return ok(res, { policy: policy.toJSON() }, undefined, 202);
  })
);

router.get(
  '/policies',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query);
    const filter = {};
    if (req.query.category) filter.category = req.query.category;
    if (req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      Policy.find(filter).sort(sort).skip(skip).limit(limit),
      Policy.countDocuments(filter),
    ]);
    return ok(res, { items: items.map((p) => p.toJSON()) }, paginationMeta(page, limit, total));
  })
);

router.get(
  '/policies/:id',
  asyncHandler(async (req, res) => {
    const policy = await Policy.findById(req.params.id);
    if (!policy) throw errors.notFound('Policy not found');
    const workflow = policy.workflowId ? await Workflow.findById(policy.workflowId) : null;
    return ok(res, { policy: policy.toJSON(), workflow: workflow ? workflow.toJSON() : null });
  })
);

router.post(
  '/policies/:id/generate-workflow',
  validate(generateWorkflowSchema),
  asyncHandler(async (req, res) => {
    const policy = await Policy.findById(req.params.id);
    if (!policy) throw errors.notFound('Policy not found');
    if (policy.category !== 'onboarding') {
      throw errors.policyNotReady('Only onboarding policies can generate workflows');
    }
    if (!['ingested', 'workflow_ready', 'failed'].includes(policy.status) || !policy.chunkCount) {
      throw errors.policyNotReady('Policy must finish ingesting before generating a workflow');
    }

    try {
      await startWorkflowGeneration(policy, req.body.options || {});
    } catch {
      // Policy updated to failed/RAG_UNAVAILABLE inside startWorkflowGeneration
    }

    await recordAudit({ req, action: 'policy.generate_workflow', targetType: 'policy', targetId: policy._id });
    return ok(res, { policy: policy.toJSON() }, undefined, 202);
  })
);

router.delete(
  '/policies/:id',
  asyncHandler(async (req, res) => {
    const policy = await Policy.findById(req.params.id);
    if (!policy) throw errors.notFound('Policy not found');

    const publishedDep = await Workflow.exists({ policyId: policy._id, status: 'published' });
    if (publishedDep) {
      throw errors.policyNotReady('Cannot delete a policy used by a published workflow');
    }

    await ragClient.deletePolicy(policy._id);
    await fs.unlink(policy.file.storagePath).catch(() => {});
    await policy.deleteOne();

    await recordAudit({ req, action: 'policy.delete', targetType: 'policy', targetId: policy._id });
    return ok(res, { deleted: true });
  })
);

router.get(
  '/policies/:id/file',
  asyncHandler(async (req, res) => {
    const policy = await Policy.findById(req.params.id);
    if (!policy) throw errors.notFound('Policy not found');
    return res.download(policy.file.storagePath, policy.file.originalName);
  })
);

// --- Workflows ---
router.get(
  '/workflows',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    const items = await Workflow.find(filter).sort({ createdAt: -1 });
    return ok(res, { items: items.map((w) => w.toJSON()) });
  })
);

router.get(
  '/workflows/:id',
  asyncHandler(async (req, res) => {
    const workflow = await Workflow.findById(req.params.id);
    if (!workflow) throw errors.notFound('Workflow not found');
    return ok(res, { workflow: workflow.toJSON() });
  })
);

router.patch(
  '/workflows/:id',
  validate(patchWorkflowSchema),
  asyncHandler(async (req, res) => {
    const workflow = await Workflow.findById(req.params.id);
    if (!workflow) throw errors.notFound('Workflow not found');
    if (workflow.status !== 'draft') {
      throw errors.invalidTransition('Only draft workflows can be edited');
    }

    if (req.body.name !== undefined) workflow.name = req.body.name;
    if (req.body.stages !== undefined) workflow.stages = req.body.stages;
    await workflow.save();

    await recordAudit({ req, action: 'workflow.update', targetType: 'workflow', targetId: workflow._id });
    return ok(res, { workflow: workflow.toJSON() });
  })
);

router.post(
  '/workflows/:id/publish',
  asyncHandler(async (req, res) => {
    const workflow = await Workflow.findById(req.params.id);
    if (!workflow) throw errors.notFound('Workflow not found');
    if (workflow.status === 'archived') {
      throw errors.invalidTransition('Archived workflows cannot be published');
    }

    const { valid, problems } = validateWorkflowForPublish(workflow);
    if (!valid) throw errors.workflowIncomplete(problems);

    await Workflow.updateMany(
      { category: workflow.category, status: 'published', _id: { $ne: workflow._id } },
      { $set: { status: 'archived' } }
    );

    workflow.status = 'published';
    workflow.publishedAt = new Date();
    workflow.publishedBy = req.user._id;
    await workflow.save();

    await recordAudit({ req, action: 'workflow.publish', targetType: 'workflow', targetId: workflow._id });
    return ok(res, { workflow: workflow.toJSON() });
  })
);

router.post(
  '/workflows/:id/archive',
  asyncHandler(async (req, res) => {
    const workflow = await Workflow.findById(req.params.id);
    if (!workflow) throw errors.notFound('Workflow not found');
    workflow.status = 'archived';
    await workflow.save();
    await recordAudit({ req, action: 'workflow.archive', targetType: 'workflow', targetId: workflow._id });
    return ok(res, { workflow: workflow.toJSON() });
  })
);

// --- Users & Audit logs ---
router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query);
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    const [items, total] = await Promise.all([
      User.find(filter).sort(sort).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);
    return ok(res, { items: items.map((u) => u.toJSON()) }, paginationMeta(page, limit, total));
  })
);

router.post(
  '/users',
  validate(createUserSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, role } = req.body;
    if (await User.exists({ email })) {
      throw errors.validation({ email: ['Email is already registered'] }, 'Email already in use');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash, role });
    await recordAudit({ req, action: 'user.create', targetType: 'user', targetId: user._id, metadata: { role } });
    return ok(res, { user: user.toJSON() }, undefined, 201);
  })
);

router.patch(
  '/users/:id',
  validate(patchUserSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw errors.notFound('User not found');
    Object.assign(user, req.body);
    await user.save();
    await recordAudit({ req, action: 'user.update', targetType: 'user', targetId: user._id, metadata: req.body });
    return ok(res, { user: user.toJSON() });
  })
);

router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query);
    const filter = {};
    if (req.query.actorId) filter.actorId = req.query.actorId;
    if (req.query.action) filter.action = req.query.action;
    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort(sort).skip(skip).limit(limit),
      AuditLog.countDocuments(filter),
    ]);
    return ok(res, { items: items.map((a) => a.toJSON()) }, paginationMeta(page, limit, total));
  })
);

export default router;
