import { Router } from 'express';
import { z } from 'zod';
import {
  ActionRequest,
  Application,
  ApplicationEvent,
  ChatMessage,
  Document,
  Notification,
  Workflow,
} from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { chatLimiter } from '../middleware/rateLimit.js';
import { customerDocUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { evaluateStuck } from '../engines/stuckEngine.js';
import { computeEta } from '../engines/etaEngine.js';
import { buildExplainFallback, ragClient } from '../services/ragClient.js';
import {
  buildTrackingView,
  createStageActions,
  evaluateApplicationState,
  generateApplicationNumber,
  refreshApplicationExplanation,
} from '../services/caseService.js';
import { env } from '../config/env.js';
import { errors } from '../utils/errors.js';
import { asyncHandler, ok, paginationMeta, parsePagination } from '../utils/response.js';

const router = Router();
router.use(requireAuth, requireRole('customer'));

const createApplicationSchema = z
  .object({
    applicantDetails: z
      .object({
        fullName: z.string().trim().min(1).max(120),
        email: z.string().trim().email(),
        phone: z.string().trim().min(5).max(30),
        addressLine1: z.string().trim().min(1).max(200),
        addressLine2: z.string().trim().max(200).optional().default(''),
        city: z.string().trim().min(1).max(100),
        postalCode: z.string().trim().min(2).max(20),
        planName: z.string().trim().min(1).max(120),
      })
      .strict(),
  })
  .strict();

const uploadDocBodySchema = z
  .object({
    documentKey: z.string().trim().min(1).max(100),
    actionRequestId: z.string().trim().optional(),
  })
  .strict();

const chatBodySchema = z
  .object({
    question: z.string().trim().min(1).max(500),
  })
  .strict();

async function getOwnedApplication(appId, customerId) {
  const app = await Application.findOne({ _id: appId, customerId });
  if (!app) throw errors.notFound('Application not found');
  return app;
}

router.post(
  '/applications',
  validate(createApplicationSchema),
  asyncHandler(async (req, res) => {
    const workflow = await Workflow.findOne({ category: 'onboarding', status: 'published' });
    if (!workflow) throw errors.noPublishedWorkflow();

    const firstStage = [...workflow.stages].sort((a, b) => a.order - b.order)[0];
    if (!firstStage) throw errors.noPublishedWorkflow();

    const now = new Date();
    const applicationNumber = await generateApplicationNumber();
    const health = evaluateStuck({
      stage: firstStage,
      stageEnteredAt: now,
      blocker: null,
      openActions: [],
      lastActivityAt: now,
      idleDays: env.idleDays,
      now,
    });
    const eta = computeEta({
      stages: workflow.stages,
      currentStage: firstStage,
      stageEnteredAt: now,
      blocker: null,
      health,
      status: 'active',
    });

    const app = await Application.create({
      applicationNumber,
      customerId: req.user._id,
      workflowId: workflow._id,
      applicantDetails: req.body.applicantDetails,
      status: 'active',
      currentStageKey: firstStage.key,
      stageEnteredAt: now,
      blocker: null,
      health,
      eta,
      explanation: buildExplainFallback({ stage: firstStage, blocker: null, health, openActions: [] }),
      lastActivityAt: now,
    });

    await ApplicationEvent.create([
      {
        applicationId: app._id,
        type: 'application_submitted',
        stageKey: firstStage.key,
        title: 'Application submitted',
        description: `Application ${applicationNumber} received.`,
        actorType: 'customer',
        actorId: req.user._id,
        visibleToCustomer: true,
      },
      {
        applicationId: app._id,
        type: 'stage_entered',
        stageKey: firstStage.key,
        title: `${firstStage.name} started`,
        description: firstStage.customerDescription,
        actorType: 'system',
        actorId: null,
        visibleToCustomer: true,
      },
    ]);

    await createStageActions(app, firstStage);

    // Non-blocking RAG explanation refresh per Section 5.1.
    setImmediate(() =>
      refreshApplicationExplanation(app, { workflow, currentStage: firstStage })
        .then((updated) => updated.save())
        .catch(() => {})
    );

    return ok(res, { application: app.toJSON() }, undefined, 201);
  })
);

router.get(
  '/applications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query);
    const filter = { customerId: req.user._id };
    const [apps, total] = await Promise.all([
      Application.find(filter).sort(sort).skip(skip).limit(limit),
      Application.countDocuments(filter),
    ]);

    const wfIds = [...new Set(apps.map((a) => String(a.workflowId)))];
    const workflows = await Workflow.find({ _id: { $in: wfIds } });
    const wfMap = new Map(workflows.map((w) => [String(w._id), w]));

    const items = apps.map((app) => {
      const wf = wfMap.get(String(app.workflowId));
      const stage = wf?.stages.find((s) => s.key === app.currentStageKey);
      return {
        id: String(app._id),
        applicationNumber: app.applicationNumber,
        status: app.status,
        currentStageKey: app.currentStageKey,
        currentStageName: stage?.name || app.currentStageKey,
        isStuck: Boolean(app.health?.isStuck),
        severity: app.health?.severity || 'none',
        activationEta: app.eta?.activation || null,
        lastActivityAt: app.lastActivityAt,
        createdAt: app.createdAt,
      };
    });

    return ok(res, { items }, paginationMeta(page, limit, total));
  })
);

router.get(
  '/applications/:id',
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    return ok(res, { application: app.toJSON() });
  })
);

router.get(
  '/applications/:id/tracking',
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    const [workflow, openActions, visibleEvents] = await Promise.all([
      Workflow.findById(app.workflowId),
      ActionRequest.find({
        applicationId: app._id,
        status: { $in: ['open', 'overdue', 'submitted'] },
      }).sort({ dueAt: 1 }),
      ApplicationEvent.find({ applicationId: app._id, visibleToCustomer: true })
        .select('-internalNote')
        .sort({ createdAt: -1 })
        .limit(50),
    ]);
    if (!workflow) throw errors.notFound('Workflow not found');

    const tracking = buildTrackingView(app, workflow, openActions, visibleEvents);
    return ok(res, { tracking });
  })
);

router.get(
  '/applications/:id/events',
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { applicationId: app._id, visibleToCustomer: true };
    const [events, total] = await Promise.all([
      ApplicationEvent.find(filter).select('-internalNote').sort({ createdAt: -1 }).skip(skip).limit(limit),
      ApplicationEvent.countDocuments(filter),
    ]);
    const items = events.map((e) => {
      const json = e.toJSON();
      delete json.internalNote;
      return json;
    });
    return ok(res, { items }, paginationMeta(page, limit, total));
  })
);

router.get(
  '/applications/:id/actions',
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    const filter = { applicationId: app._id };
    if (req.query.status) filter.status = req.query.status;
    const items = await ActionRequest.find(filter).sort({ createdAt: -1 });
    return ok(res, { items: items.map((a) => a.toJSON()) });
  })
);

router.post(
  '/applications/:id/documents',
  customerDocUpload.single('file'),
  validate(uploadDocBodySchema),
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    if (!req.file) throw errors.validation({ file: ['Document file is required'] });

    const { documentKey, actionRequestId } = req.body;
    let action = null;
    if (actionRequestId) {
      action = await ActionRequest.findOne({ _id: actionRequestId, applicationId: app._id });
    } else {
      action = await ActionRequest.findOne({
        applicationId: app._id,
        documentKey,
        status: { $in: ['open', 'overdue'] },
      });
    }

    const doc = await Document.create({
      applicationId: app._id,
      actionRequestId: action ? action._id : null,
      documentKey,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
      storagePath: req.file.path,
      status: 'uploaded',
      uploadedBy: req.user._id,
    });

    if (action && ['open', 'overdue'].includes(action.status)) {
      action.status = 'submitted';
      await action.save();
    }

    app.lastActivityAt = new Date();
    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'document_uploaded',
      stageKey: app.currentStageKey,
      title: `Uploaded ${req.file.originalname}`,
      description: null,
      payload: { documentId: String(doc._id), documentKey },
      actorType: 'customer',
      actorId: req.user._id,
      visibleToCustomer: true,
    });

    await evaluateApplicationState(app, { refreshExplanation: true });
    return ok(res, { document: doc.toJSON() }, undefined, 201);
  })
);

router.get(
  '/applications/:id/documents',
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    const items = await Document.find({ applicationId: app._id }).sort({ createdAt: -1 });
    return ok(res, { items: items.map((d) => d.toJSON()) });
  })
);

router.post(
  '/applications/:id/chat',
  chatLimiter,
  validate(chatBodySchema),
  asyncHandler(async (req, res) => {
    // Ownership verified BEFORE any RAG call (Section 5.5).
    const app = await getOwnedApplication(req.params.id, req.user._id);
    const workflow = await Workflow.findById(app.workflowId);
    if (!workflow) throw errors.notFound('Workflow not found');

    const sortedStages = [...workflow.stages].sort((a, b) => a.order - b.order);
    const currentStage = sortedStages.find((s) => s.key === app.currentStageKey) || sortedStages[0];
    const nextStage = sortedStages.find((s) => s.order === currentStage.order + 1) || null;

    const [openActions, recentEvents, priorMessages] = await Promise.all([
      ActionRequest.find({ applicationId: app._id, status: { $in: ['open', 'overdue', 'submitted'] } }),
      ApplicationEvent.find({ applicationId: app._id, visibleToCustomer: true }).sort({ createdAt: -1 }).limit(5),
      ChatMessage.find({ applicationId: app._id }).sort({ createdAt: -1 }).limit(6),
    ]);

    const firstName = (app.applicantDetails?.fullName || req.user.name || 'Customer').trim().split(/\s+/)[0];
    const history = [...priorMessages].reverse().map((m) => ({ role: m.role, content: m.content }));

    await ChatMessage.create({
      applicationId: app._id,
      customerId: req.user._id,
      role: 'user',
      content: req.body.question,
    });

    const ragResponse = await ragClient.askChat({
      question: req.body.question,
      customerFirstName: firstName,
      policyScope: [{ policyId: String(workflow.policyId), policyVersion: workflow.policyVersion }],
      caseContext: {
        application: {
          applicationNumber: app.applicationNumber,
          status: app.status,
          stageEnteredAt: app.stageEnteredAt.toISOString(),
          now: new Date().toISOString(),
        },
        stage: {
          key: currentStage.key,
          name: currentStage.name,
          customerDescription: currentStage.customerDescription,
          ownerType: currentStage.ownerType,
          slaHours: currentStage.slaHours,
          customerNextAction: currentStage.customerNextAction,
          exitCriteria: currentStage.exitCriteria,
        },
        nextStage: nextStage
          ? { key: nextStage.key, name: nextStage.name, customerDescription: nextStage.customerDescription }
          : null,
        health: app.health,
        blocker: app.blocker
          ? {
              code: app.blocker.code,
              label: app.blocker.label,
              customerMessage: app.blocker.customerMessage,
              since: app.blocker.since.toISOString(),
            }
          : null,
        eta: {
          stageCompletion: app.eta?.stageCompletion ? app.eta.stageCompletion.toISOString() : null,
          activation: app.eta?.activation ? app.eta.activation.toISOString() : null,
          basis: app.eta?.basis || 'unknown',
        },
        openActions: openActions.map((a) => ({ title: a.title, status: a.status, dueAt: a.dueAt.toISOString() })),
        recentEvents: recentEvents.map((e) => ({ type: e.type, title: e.title, createdAt: e.createdAt.toISOString() })),
      },
      history,
    });

    const assistantMsg = await ChatMessage.create({
      applicationId: app._id,
      customerId: req.user._id,
      role: 'assistant',
      content: ragResponse.answer,
      citations: ragResponse.citations || [],
      confidence: ragResponse.confidence,
      intent: ragResponse.intent,
      escalated: Boolean(ragResponse.escalate),
      escalationReason: ragResponse.escalationReason || null,
      suggestedFollowUps: ragResponse.suggestedFollowUps || [],
    });

    return ok(res, {
      message: {
        id: String(assistantMsg._id),
        role: assistantMsg.role,
        content: assistantMsg.content,
        citations: assistantMsg.citations,
        confidence: assistantMsg.confidence,
        intent: assistantMsg.intent,
        escalated: assistantMsg.escalated,
        escalationReason: assistantMsg.escalationReason,
        suggestedFollowUps: assistantMsg.suggestedFollowUps,
      },
    });
  })
);

router.get(
  '/applications/:id/chat',
  asyncHandler(async (req, res) => {
    const app = await getOwnedApplication(req.params.id, req.user._id);
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { applicationId: app._id };
    const [items, total] = await Promise.all([
      ChatMessage.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit),
      ChatMessage.countDocuments(filter),
    ]);
    return ok(res, { items: items.map((m) => m.toJSON()) }, paginationMeta(page, limit, total));
  })
);

router.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { userId: req.user._id };
    if (req.query.unread === 'true') filter.readAt = null;

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Notification.countDocuments(filter),
      Notification.countDocuments({ userId: req.user._id, readAt: null }),
    ]);

    return ok(res, { items: items.map((n) => n.toJSON()) }, { ...paginationMeta(page, limit, total), unreadCount });
  })
);

router.patch(
  '/notifications/:id/read',
  asyncHandler(async (req, res) => {
    const notification = await Notification.findOne({ _id: req.params.id, userId: req.user._id });
    if (!notification) throw errors.notFound('Notification not found');
    if (!notification.readAt) {
      notification.readAt = new Date();
      await notification.save();
    }
    return ok(res, { notification: notification.toJSON() });
  })
);

export default router;
