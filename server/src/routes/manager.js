import { Router } from 'express';
import { z } from 'zod';
import {
  ACTION_TYPES,
  ActionRequest,
  Application,
  ApplicationEvent,
  CustomerMessage,
  Document,
  Notification,
  SEVERITIES,
  Summary,
  Workflow,
} from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { computeEta } from '../engines/etaEngine.js';
import { recordAudit } from '../services/auditService.js';
import {
  buildTrackingView,
  createStageActions,
  evaluateApplicationState,
} from '../services/caseService.js';
import { ragClient } from '../services/ragClient.js';
import { errors } from '../utils/errors.js';
import { asyncHandler, ok, paginationMeta, parsePagination } from '../utils/response.js';

const router = Router();
router.use(requireAuth, requireRole('manager', 'admin'));

const transitionSchema = z
  .object({
    toStageKey: z.string().trim().min(1),
    note: z.string().trim().max(1000).optional(),
    force: z.boolean().optional(),
  })
  .strict();

const blockerSchema = z
  .object({
    code: z.string().trim().min(1).max(100),
    label: z.string().trim().min(1).max(200),
    customerMessage: z.string().trim().min(1).max(500),
    note: z.string().trim().max(1000).optional(),
    estimatedResolutionAt: z.string().datetime().optional(),
  })
  .strict();

const etaOverrideSchema = z
  .object({
    estimatedResolutionAt: z.string().datetime(),
  })
  .strict();

const createActionSchema = z
  .object({
    type: z.enum(ACTION_TYPES),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(1000),
    documentKey: z.string().trim().max(100).optional(),
    dueAt: z.string().datetime().optional(),
  })
  .strict();

const reviewDocSchema = z
  .object({
    status: z.enum(['accepted', 'rejected']),
    rejectionReason: z.string().trim().max(500).optional(),
  })
  .strict();

const sendMessageSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    source: z.enum(['manual', 'ai_draft']).default('manual'),
  })
  .strict();

const addNoteSchema = z
  .object({
    note: z.string().trim().min(1).max(2000),
  })
  .strict();

const portfolioSummarySchema = z
  .object({
    scope: z.literal('portfolio').default('portfolio'),
    filters: z
      .object({
        stuck: z.boolean().optional(),
        severity: z.array(z.enum(SEVERITIES)).optional(),
        stageKey: z.array(z.string()).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const SEVERITY_RANK = { high: 3, medium: 2, low: 1, none: 0 };

function computePortfolioStats(apps, wfMap) {
  const bySeverity = { none: 0, low: 0, medium: 0, high: 0 };
  const byOwner = { customer: 0, provider: 0, none: 0 };
  const stageMap = new Map();
  let stuckCases = 0;

  for (const app of apps) {
    const sev = app.health?.severity || 'none';
    bySeverity[sev] = (bySeverity[sev] || 0) + 1;
    if (app.health?.isStuck) {
      stuckCases += 1;
      const owner = app.health.ownerOfDelay || 'provider';
      byOwner[owner] = (byOwner[owner] || 0) + 1;
    } else {
      byOwner.none += 1;
    }

    const wf = wfMap.get(String(app.workflowId));
    const stage = wf?.stages.find((s) => s.key === app.currentStageKey);
    const entry = stageMap.get(app.currentStageKey) || {
      stageKey: app.currentStageKey,
      name: stage?.name || app.currentStageKey,
      count: 0,
      stuckCount: 0,
    };
    entry.count += 1;
    if (app.health?.isStuck) entry.stuckCount += 1;
    stageMap.set(app.currentStageKey, entry);
  }

  return {
    totalCases: apps.length,
    stuckCases,
    bySeverity,
    byStage: [...stageMap.values()],
    byOwner,
  };
}

async function buildSummaryCasesPayload(apps, wfMap) {
  const appIds = apps.map((a) => a._id);
  const [actions, events] = await Promise.all([
    ActionRequest.find({ applicationId: { $in: appIds }, status: { $in: ['open', 'overdue', 'submitted'] } }),
    ApplicationEvent.find({ applicationId: { $in: appIds } }).sort({ createdAt: -1 }),
  ]);

  const actionsByApp = new Map();
  for (const a of actions) {
    const k = String(a.applicationId);
    if (!actionsByApp.has(k)) actionsByApp.set(k, []);
    actionsByApp.get(k).push(a);
  }
  const eventsByApp = new Map();
  for (const e of events) {
    const k = String(e.applicationId);
    if (!eventsByApp.has(k)) eventsByApp.set(k, []);
    if (eventsByApp.get(k).length < 10) eventsByApp.get(k).push(e);
  }

  const policyScopeMap = new Map();
  const cases = apps.map((app) => {
    const wf = wfMap.get(String(app.workflowId));
    if (wf) policyScopeMap.set(`${wf.policyId}:${wf.policyVersion}`, { policyId: String(wf.policyId), policyVersion: wf.policyVersion });
    const stage = wf?.stages.find((s) => s.key === app.currentStageKey);
    const firstName = (app.applicantDetails?.fullName || 'Customer').trim().split(/\s+/)[0];

    return {
      applicationId: String(app._id),
      applicationNumber: app.applicationNumber,
      customerFirstName: firstName,
      stage: {
        key: app.currentStageKey,
        name: stage?.name || app.currentStageKey,
        slaHours: stage?.slaHours ?? null,
        ownerType: stage?.ownerType || 'provider',
      },
      health: {
        isStuck: Boolean(app.health?.isStuck),
        severity: app.health?.severity || 'none',
        ownerOfDelay: app.health?.ownerOfDelay || null,
        reasonCodes: app.health?.reasonCodes || [],
        elapsedHours: app.health?.elapsedHours || 0,
      },
      blocker: app.blocker
        ? {
            code: app.blocker.code,
            label: app.blocker.label,
            since: app.blocker.since.toISOString(),
          }
        : null,
      openActions: (actionsByApp.get(String(app._id)) || []).map((a) => ({
        title: a.title,
        status: a.status,
        dueAt: a.dueAt.toISOString(),
      })),
      recentEvents: (eventsByApp.get(String(app._id)) || []).map((e) => ({
        type: e.type,
        title: e.title,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  });

  return { cases, policyScope: [...policyScopeMap.values()] };
}

router.get(
  '/dashboard/stats',
  asyncHandler(async (_req, res) => {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600000);
    const [activeApps, completedRecent] = await Promise.all([
      Application.find({ status: 'active' }),
      Application.find({ status: 'completed', completedAt: { $gte: sevenDaysAgo } }),
    ]);

    const wfIds = [...new Set(activeApps.map((a) => String(a.workflowId)))];
    const workflows = await Workflow.find({ _id: { $in: wfIds } });
    const wfMap = new Map(workflows.map((w) => [String(w._id), w]));

    const portfolio = computePortfolioStats(activeApps, wfMap);
    const avgHoursToActivation = completedRecent.length
      ? Math.round(
          (completedRecent.reduce(
            (sum, a) => sum + (new Date(a.completedAt).getTime() - new Date(a.createdAt).getTime()) / 3600000,
            0
          ) /
            completedRecent.length) *
            100
        ) / 100
      : 0;

    return ok(res, {
      totalActive: portfolio.totalCases,
      stuck: portfolio.stuckCases,
      bySeverity: portfolio.bySeverity,
      byStage: portfolio.byStage,
      byOwner: { customer: portfolio.byOwner.customer, provider: portfolio.byOwner.provider },
      completedLast7Days: completedRecent.length,
      avgHoursToActivation,
    });
  })
);

router.get(
  '/applications',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query, [
      'createdAt',
      'updatedAt',
      'lastActivityAt',
      'stageEnteredAt',
    ]);
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.stuck === 'true') filter['health.isStuck'] = true;
    if (req.query.stuck === 'false') filter['health.isStuck'] = false;
    if (req.query.severity) filter['health.severity'] = req.query.severity;
    if (req.query.stageKey) filter.currentStageKey = req.query.stageKey;
    if (req.query.ownerOfDelay) filter['health.ownerOfDelay'] = req.query.ownerOfDelay;
    if (req.query.search) {
      const rx = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ applicationNumber: rx }, { 'applicantDetails.fullName': rx }];
    }

    const [apps, total] = await Promise.all([
      Application.find(filter).sort(sort).skip(skip).limit(limit),
      Application.countDocuments(filter),
    ]);

    const appIds = apps.map((a) => a._id);
    const wfIds = [...new Set(apps.map((a) => String(a.workflowId)))];
    const [workflows, openCounts] = await Promise.all([
      Workflow.find({ _id: { $in: wfIds } }),
      ActionRequest.aggregate([
        { $match: { applicationId: { $in: appIds }, status: { $in: ['open', 'overdue', 'submitted'] } } },
        { $group: { _id: '$applicationId', count: { $sum: 1 } } },
      ]),
    ]);
    const wfMap = new Map(workflows.map((w) => [String(w._id), w]));
    const countMap = new Map(openCounts.map((c) => [String(c._id), c.count]));

    const items = apps.map((app) => {
      const wf = wfMap.get(String(app.workflowId));
      const stage = wf?.stages.find((s) => s.key === app.currentStageKey);
      return {
        id: String(app._id),
        applicationNumber: app.applicationNumber,
        customerName: app.applicantDetails?.fullName || '',
        currentStageKey: app.currentStageKey,
        currentStageName: stage?.name || app.currentStageKey,
        status: app.status,
        health: app.health,
        eta: app.eta,
        openActionCount: countMap.get(String(app._id)) || 0,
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
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const [workflow, actions, documents, events, messages] = await Promise.all([
      Workflow.findById(app.workflowId),
      ActionRequest.find({ applicationId: app._id }).sort({ createdAt: -1 }),
      Document.find({ applicationId: app._id }).sort({ createdAt: -1 }),
      ApplicationEvent.find({ applicationId: app._id }).sort({ createdAt: -1 }),
      CustomerMessage.find({ applicationId: app._id }).sort({ createdAt: 1 }),
    ]);
    if (!workflow) throw errors.notFound('Workflow not found');

    const openActions = actions.filter((a) => ['open', 'overdue', 'submitted'].includes(a.status));
    const tracking = buildTrackingView(app, workflow, openActions, events.filter((e) => e.visibleToCustomer));

    return ok(res, {
      application: app.toJSON(),
      tracking,
      actions: actions.map((a) => a.toJSON()),
      documents: documents.map((d) => d.toJSON()),
      events: events.map((e) => e.toJSON()),
      messages: messages.map((m) => m.toJSON()),
    });
  })
);

router.post(
  '/applications/:id/transition',
  validate(transitionSchema),
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');
    if (app.status === 'completed' || app.status === 'cancelled') {
      throw errors.invalidTransition('Completed or cancelled applications cannot be transitioned');
    }

    const workflow = await Workflow.findById(app.workflowId);
    if (!workflow) throw errors.notFound('Workflow not found');

    const currentStage = workflow.stages.find((s) => s.key === app.currentStageKey);
    const targetStage = workflow.stages.find((s) => s.key === req.body.toStageKey);
    if (!currentStage || !targetStage) {
      throw errors.invalidTransition('Target stage does not exist in workflow');
    }

    const isSequentialNext = targetStage.order === currentStage.order + 1;
    if (!isSequentialNext) {
      if (!req.body.force) {
        throw errors.invalidTransition('Cases can only advance to the next stage unless force=true');
      }
      if (req.user.role !== 'admin') {
        throw errors.forbidden('Only admins can force non-sequential stage transitions');
      }
    }

    const now = new Date();
    await ActionRequest.updateMany(
      { applicationId: app._id, stageKey: currentStage.key, status: { $in: ['open', 'overdue'] } },
      { $set: { status: 'cancelled' } }
    );

    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'stage_completed',
      stageKey: currentStage.key,
      title: `${currentStage.name} completed`,
      internalNote: req.body.note || null,
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });

    app.currentStageKey = targetStage.key;
    app.stageEnteredAt = now;
    app.blocker = null;
    app.lastActivityAt = now;

    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'stage_entered',
      stageKey: targetStage.key,
      title: `${targetStage.name} started`,
      description: targetStage.customerDescription,
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });

    if (targetStage.isTerminal) {
      app.status = 'completed';
      app.completedAt = now;
      await ApplicationEvent.create({
        applicationId: app._id,
        type: 'application_completed',
        stageKey: targetStage.key,
        title: 'Application completed',
        description: 'Your service is now active.',
        actorType: req.user.role,
        actorId: req.user._id,
        visibleToCustomer: true,
      });
      await Notification.create({
        userId: app.customerId,
        applicationId: app._id,
        type: 'application_completed',
        title: 'Application completed',
        body: `Your application ${app.applicationNumber} is now active.`,
      });
    } else {
      await createStageActions(app, targetStage, { actorType: req.user.role, actorId: req.user._id });
      await Notification.create({
        userId: app.customerId,
        applicationId: app._id,
        type: 'stage_changed',
        title: `Moved to ${targetStage.name}`,
        body: `Your application ${app.applicationNumber} is now in ${targetStage.name}.`,
      });
    }

    await evaluateApplicationState(app, { workflow, refreshExplanation: true, now });
    await recordAudit({
      req,
      action: 'application.transition',
      targetType: 'application',
      targetId: app._id,
      metadata: { from: currentStage.key, to: targetStage.key, force: Boolean(req.body.force) },
    });

    return ok(res, { application: app.toJSON() });
  })
);

router.put(
  '/applications/:id/blocker',
  validate(blockerSchema),
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const workflow = await Workflow.findById(app.workflowId);
    const currentStage = workflow?.stages.find((s) => s.key === app.currentStageKey);
    const matchedCommon = currentStage?.commonBlockers?.find((b) => b.code === req.body.code);

    const now = new Date();
    app.blocker = {
      code: req.body.code,
      label: req.body.label,
      customerMessage: req.body.customerMessage,
      note: req.body.note || null,
      since: now,
      estimatedResolutionAt: req.body.estimatedResolutionAt ? new Date(req.body.estimatedResolutionAt) : null,
      typicalResolutionHours: matchedCommon?.typicalResolutionHours ?? null,
      setBy: req.user._id,
    };
    app.lastActivityAt = now;

    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'blocker_added',
      stageKey: app.currentStageKey,
      title: req.body.label,
      description: req.body.customerMessage,
      internalNote: req.body.note || null,
      payload: { code: req.body.code },
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });

    await evaluateApplicationState(app, { workflow, refreshExplanation: true, now });
    return ok(res, { application: app.toJSON() });
  })
);

router.delete(
  '/applications/:id/blocker',
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const now = new Date();
    app.blocker = null;
    app.lastActivityAt = now;

    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'blocker_cleared',
      stageKey: app.currentStageKey,
      title: 'Blocker cleared',
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });

    await evaluateApplicationState(app, { refreshExplanation: true, now });
    return ok(res, { application: app.toJSON() });
  })
);

router.patch(
  '/applications/:id/eta',
  validate(etaOverrideSchema),
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');
    const workflow = await Workflow.findById(app.workflowId);
    const currentStage = workflow?.stages.find((s) => s.key === app.currentStageKey);

    const overrideDate = new Date(req.body.estimatedResolutionAt);
    if (app.blocker) {
      app.blocker.estimatedResolutionAt = overrideDate;
      await evaluateApplicationState(app, { workflow, notifyOnFlip: false });
    } else if (workflow && currentStage) {
      app.eta = computeEta({
        stages: workflow.stages,
        currentStage,
        stageEnteredAt: app.stageEnteredAt,
        blocker: { estimatedResolutionAt: overrideDate },
        health: app.health,
        status: app.status,
      });
      await app.save();
    }

    return ok(res, { application: app.toJSON() });
  })
);

router.post(
  '/applications/:id/action-requests',
  validate(createActionSchema),
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const dueAt = req.body.dueAt ? new Date(req.body.dueAt) : new Date(Date.now() + 72 * 3600000);
    const actionRequest = await ActionRequest.create({
      applicationId: app._id,
      stageKey: app.currentStageKey,
      type: req.body.type,
      title: req.body.title,
      description: req.body.description,
      documentKey: req.body.documentKey || null,
      status: 'open',
      dueAt,
      createdBy: { actorType: req.user.role, actorId: req.user._id },
    });

    app.lastActivityAt = new Date();
    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'action_requested',
      stageKey: app.currentStageKey,
      title: req.body.title,
      description: req.body.description,
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });
    await Notification.create({
      userId: app.customerId,
      applicationId: app._id,
      type: 'action_requested',
      title: req.body.title,
      body: req.body.description,
    });

    await evaluateApplicationState(app, { refreshExplanation: true });
    return ok(res, { actionRequest: actionRequest.toJSON() }, undefined, 201);
  })
);

router.patch(
  '/documents/:id',
  validate(reviewDocSchema),
  asyncHandler(async (req, res) => {
    const doc = await Document.findById(req.params.id);
    if (!doc) throw errors.notFound('Document not found');
    const app = await Application.findById(doc.applicationId);
    if (!app) throw errors.notFound('Application not found');

    const now = new Date();
    doc.status = req.body.status;
    doc.rejectionReason = req.body.status === 'rejected' ? req.body.rejectionReason || 'Document rejected' : null;
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = now;
    await doc.save();

    if (doc.actionRequestId) {
      const action = await ActionRequest.findById(doc.actionRequestId);
      if (action) {
        if (req.body.status === 'accepted') {
          action.status = 'completed';
          action.completedAt = now;
          await action.save();
          await ApplicationEvent.create({
            applicationId: app._id,
            type: 'action_completed',
            stageKey: app.currentStageKey,
            title: `${action.title} completed`,
            actorType: req.user.role,
            actorId: req.user._id,
            visibleToCustomer: true,
          });
        } else {
          action.status = 'open';
          action.completedAt = null;
          await action.save();
        }
      }
    }

    await ApplicationEvent.create({
      applicationId: app._id,
      type: req.body.status === 'accepted' ? 'document_accepted' : 'document_rejected',
      stageKey: app.currentStageKey,
      title: `Document ${req.body.status}: ${doc.originalName}`,
      description: doc.rejectionReason,
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });
    await Notification.create({
      userId: app.customerId,
      applicationId: app._id,
      type: 'document_reviewed',
      title: `Document ${req.body.status}`,
      body:
        req.body.status === 'accepted'
          ? `Your ${doc.originalName} was accepted.`
          : `Your ${doc.originalName} was rejected: ${doc.rejectionReason}`,
    });

    app.lastActivityAt = now;
    await evaluateApplicationState(app, { refreshExplanation: true, now });
    return ok(res, { document: doc.toJSON() });
  })
);

router.post(
  '/applications/:id/messages',
  validate(sendMessageSchema),
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const message = await CustomerMessage.create({
      applicationId: app._id,
      sentBy: req.user._id,
      body: req.body.body,
      source: req.body.source,
    });

    app.lastActivityAt = new Date();
    await app.save();

    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'message_sent',
      stageKey: app.currentStageKey,
      title: 'Message from support team',
      description: req.body.body,
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: true,
    });
    await Notification.create({
      userId: app.customerId,
      applicationId: app._id,
      type: 'message_from_team',
      title: 'New message about your application',
      body: req.body.body.slice(0, 160),
    });

    return ok(res, { message: message.toJSON() }, undefined, 201);
  })
);

router.post(
  '/applications/:id/notes',
  validate(addNoteSchema),
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const event = await ApplicationEvent.create({
      applicationId: app._id,
      type: 'note_added',
      stageKey: app.currentStageKey,
      title: 'Internal note added',
      internalNote: req.body.note,
      actorType: req.user.role,
      actorId: req.user._id,
      visibleToCustomer: false,
    });

    return ok(res, { event: event.toJSON() }, undefined, 201);
  })
);

async function createSummaryRecord({ scope, applicationId = null, filters = {}, userId, apps }) {
  const wfIds = [...new Set(apps.map((a) => String(a.workflowId)))];
  const workflows = await Workflow.find({ _id: { $in: wfIds } });
  const wfMap = new Map(workflows.map((w) => [String(w._id), w]));

  const stats = computePortfolioStats(apps, wfMap);
  const ragContent =
    apps.length === 0
      ? {
          headline: '0 matching cases found for the selected filters.',
          overview: 'No active applications matched the summary criteria.',
          patterns: [],
          issues: [],
          customerDrafts: [],
          confidence: 1,
        }
      : await (async () => {
          const { cases, policyScope } = await buildSummaryCasesPayload(apps, wfMap);
          return ragClient.generateSummary({ scope, policyScope, cases });
        })();

  return Summary.create({
    scope,
    applicationId,
    filters,
    generatedBy: userId,
    stats,
    content: {
      headline: ragContent.headline,
      overview: ragContent.overview,
      patterns: ragContent.patterns,
      issues: ragContent.issues,
      customerDrafts: ragContent.customerDrafts,
    },
    confidence: ragContent.confidence,
    source: 'rag',
  });
}

// --- Summaries (6.6.1) ---
router.post(
  '/summaries',
  validate(portfolioSummarySchema),
  asyncHandler(async (req, res) => {
    const filters = req.body.filters || { stuck: true };
    const query = { status: 'active' };
    query['health.isStuck'] = filters.stuck !== undefined ? filters.stuck : true;
    if (filters.severity?.length) query['health.severity'] = { $in: filters.severity };
    if (filters.stageKey?.length) query.currentStageKey = { $in: filters.stageKey };

    const matching = await Application.find(query);
    matching.sort((a, b) => (SEVERITY_RANK[b.health?.severity || 'none'] || 0) - (SEVERITY_RANK[a.health?.severity || 'none'] || 0));
    const selected = matching.slice(0, 50);

    const summary = await createSummaryRecord({
      scope: 'portfolio',
      filters,
      userId: req.user._id,
      apps: selected,
    });
    return ok(res, { summary: summary.toJSON() }, undefined, 201);
  })
);

router.post(
  '/applications/:id/summary',
  asyncHandler(async (req, res) => {
    const app = await Application.findById(req.params.id);
    if (!app) throw errors.notFound('Application not found');

    const summary = await createSummaryRecord({
      scope: 'application',
      applicationId: app._id,
      userId: req.user._id,
      apps: [app],
    });
    return ok(res, { summary: summary.toJSON() }, undefined, 201);
  })
);

router.get(
  '/summaries',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query);
    const filter = {};
    if (req.query.scope) filter.scope = req.query.scope;
    const [items, total] = await Promise.all([
      Summary.find(filter).sort(sort).skip(skip).limit(limit),
      Summary.countDocuments(filter),
    ]);
    return ok(res, { items: items.map((s) => s.toJSON()) }, paginationMeta(page, limit, total));
  })
);

router.get(
  '/summaries/:id',
  asyncHandler(async (req, res) => {
    const summary = await Summary.findById(req.params.id);
    if (!summary) throw errors.notFound('Summary not found');
    return ok(res, { summary: summary.toJSON() });
  })
);

export default router;
