import {
  ActionRequest,
  Application,
  ApplicationEvent,
  Notification,
  Workflow,
} from '../models/index.js';
import { env } from '../config/env.js';
import { evaluateStuck, getHealthTitle } from '../engines/stuckEngine.js';
import { computeEta, getEtaDisplayText } from '../engines/etaEngine.js';
import { buildExplainFallback, ragClient } from './ragClient.js';

export async function generateApplicationNumber() {
  const year = new Date().getUTCFullYear();
  const count = await Application.countDocuments({
    applicationNumber: { $regex: `^APP-${year}-` },
  });
  let seq = count + 1;
  while (await Application.exists({ applicationNumber: `APP-${year}-${String(seq).padStart(6, '0')}` })) {
    seq += 1;
  }
  return `APP-${year}-${String(seq).padStart(6, '0')}`;
}

export async function createStageActions(app, stage, actor = { actorType: 'system', actorId: null }) {
  const created = [];
  const dueAt = new Date(Date.now() + env.actionDueHours * 3600000);
  for (const docReq of stage.requiredDocuments || []) {
    const action = await ActionRequest.create({
      applicationId: app._id,
      stageKey: stage.key,
      type: 'document',
      title: `Upload ${docReq.label}`,
      description: docReq.description || `Please upload your ${docReq.label}.`,
      documentKey: docReq.key,
      status: 'open',
      dueAt,
      createdBy: actor,
    });
    created.push(action);

    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'action_requested',
      stageKey: stage.key,
      title: `We asked for ${docReq.label.toLowerCase()}`,
      description: docReq.description || null,
      payload: { actionRequestId: String(action._id), documentKey: docReq.key },
      actorType: actor.actorType,
      actorId: actor.actorId,
      visibleToCustomer: true,
    });
  }
  return created;
}

function buildExplainPayload(app, workflow, currentStage, openActions, recentEvents) {
  const sortedStages = [...workflow.stages].sort((a, b) => a.order - b.order);
  const nextStage = sortedStages.find((s) => s.order === currentStage.order + 1) || null;
  const firstName = (app.applicantDetails?.fullName || 'Customer').trim().split(/\s+/)[0];

  return {
    customerFirstName: firstName,
    policyScope: [{ policyId: String(workflow.policyId), policyVersion: workflow.policyVersion }],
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
      ? {
          key: nextStage.key,
          name: nextStage.name,
          customerDescription: nextStage.customerDescription,
        }
      : null,
    health: {
      isStuck: app.health.isStuck,
      severity: app.health.severity,
      ownerOfDelay: app.health.ownerOfDelay,
      reasonCodes: app.health.reasonCodes,
      elapsedHours: app.health.elapsedHours,
      slaHours: app.health.slaHours,
    },
    blocker: app.blocker
      ? {
          code: app.blocker.code,
          label: app.blocker.label,
          customerMessage: app.blocker.customerMessage,
          since: app.blocker.since.toISOString(),
        }
      : null,
    eta: {
      stageCompletion: app.eta.stageCompletion ? app.eta.stageCompletion.toISOString() : null,
      activation: app.eta.activation ? app.eta.activation.toISOString() : null,
      basis: app.eta.basis,
    },
    openActions: openActions.map((a) => ({
      title: a.title,
      status: a.status,
      dueAt: a.dueAt.toISOString(),
    })),
    recentEvents: recentEvents.map((e) => ({
      type: e.type,
      title: e.title,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function refreshApplicationExplanation(app, { workflow, currentStage, openActions } = {}) {
  const wf = workflow || (await Workflow.findById(app.workflowId));
  if (!wf) return app;
  const stage = currentStage || wf.stages.find((s) => s.key === app.currentStageKey);
  if (!stage) return app;
  const actions =
    openActions ||
    (await ActionRequest.find({
      applicationId: app._id,
      status: { $in: ['open', 'overdue', 'submitted'] },
    }));
  const recentEvents = await ApplicationEvent.find({
    applicationId: app._id,
    visibleToCustomer: true,
  })
    .sort({ createdAt: -1 })
    .limit(5);

  const payload = buildExplainPayload(app, wf, stage, actions, recentEvents);
  const fallbackContext = { stage, blocker: app.blocker, health: app.health, openActions: actions };
  app.explanation = await ragClient.explainApplication(payload, fallbackContext);
  return app;
}

export async function evaluateApplicationState(
  app,
  { workflow = null, notifyOnFlip = true, refreshExplanation = false, now = new Date() } = {}
) {
  const wf = workflow || (await Workflow.findById(app.workflowId));
  if (!wf) return app;
  const currentStage = wf.stages.find((s) => s.key === app.currentStageKey);
  if (!currentStage) return app;

  const openActions = await ActionRequest.find({
    applicationId: app._id,
    status: { $in: ['open', 'overdue', 'submitted'] },
  });

  const wasStuck = Boolean(app.health?.isStuck);
  if (app.status === 'active') {
    app.health = evaluateStuck({
      stage: currentStage,
      stageEnteredAt: app.stageEnteredAt,
      blocker: app.blocker,
      openActions,
      lastActivityAt: app.lastActivityAt,
      idleDays: env.idleDays,
      now,
    });
  } else {
    app.health = {
      isStuck: false,
      severity: 'none',
      ownerOfDelay: null,
      reasonCodes: [],
      elapsedHours: 0,
      slaHours: currentStage.slaHours ?? null,
      evaluatedAt: now,
    };
  }

  app.eta = computeEta({
    stages: wf.stages,
    currentStage,
    stageEnteredAt: app.stageEnteredAt,
    blocker: app.blocker,
    health: app.health,
    status: app.status,
    completedAt: app.completedAt,
  });

  const flippedToStuck = !wasStuck && app.health.isStuck;
  const flippedToResolved = wasStuck && !app.health.isStuck;

  if (notifyOnFlip && flippedToStuck) {
    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'stuck_detected',
      stageKey: currentStage.key,
      title: getHealthTitle(app.health),
      description: `Delay detected (${app.health.reasonCodes.join(', ')}).`,
      payload: { reasonCodes: app.health.reasonCodes, severity: app.health.severity },
      actorType: 'system',
      actorId: null,
      visibleToCustomer: true,
    });
    await Notification.create({
      userId: app.customerId,
      applicationId: app._id,
      type: 'stuck_detected',
      title: getHealthTitle(app.health),
      body: `Your application ${app.applicationNumber} needs attention at ${currentStage.name}.`,
    });
  } else if (notifyOnFlip && flippedToResolved) {
    await ApplicationEvent.create({
      applicationId: app._id,
      type: 'stuck_resolved',
      stageKey: currentStage.key,
      title: 'Application back on track',
      description: null,
      actorType: 'system',
      actorId: null,
      visibleToCustomer: true,
    });
  }

  if (refreshExplanation || flippedToStuck || flippedToResolved || !app.explanation?.generatedAt) {
    // Keep immediate deterministic fallback ready, then refresh via RAG.
    if (!app.explanation?.generatedAt) {
      app.explanation = buildExplainFallback({
        stage: currentStage,
        blocker: app.blocker,
        health: app.health,
        openActions,
      });
    }
    await refreshApplicationExplanation(app, { workflow: wf, currentStage, openActions });
  }

  await app.save();
  return app;
}

export function buildTrackingView(app, workflow, openActions, visibleEvents) {
  const sortedStages = [...workflow.stages].sort((a, b) => a.order - b.order);
  const currentStage = sortedStages.find((s) => s.key === app.currentStageKey) || sortedStages[0];

  const enteredMap = new Map();
  const completedMap = new Map();
  for (const ev of visibleEvents) {
    if (ev.type === 'stage_entered' && ev.stageKey && !enteredMap.has(ev.stageKey)) {
      enteredMap.set(ev.stageKey, ev.createdAt);
    }
    if (ev.type === 'stage_completed' && ev.stageKey && !completedMap.has(ev.stageKey)) {
      completedMap.set(ev.stageKey, ev.createdAt);
    }
  }

  const stages = sortedStages.map((s) => {
    let status = 'upcoming';
    if (app.status === 'completed' || s.order < currentStage.order) status = 'completed';
    else if (s.order === currentStage.order) status = 'current';

    return {
      key: s.key,
      order: s.order,
      name: s.name,
      description: s.customerDescription,
      status,
      enteredAt: enteredMap.get(s.key) || (status === 'current' ? app.stageEnteredAt : null),
      completedAt: completedMap.get(s.key) || (status === 'completed' && s.isTerminal ? app.completedAt : null),
      expectedDurationHours: s.slaHours,
    };
  });

  const elapsedHours =
    app.status === 'active'
      ? Math.round(Math.max(0, (Date.now() - new Date(app.stageEnteredAt).getTime()) / 3600000) * 100) / 100
      : 0;

  const isActionRequired = openActions.some((a) => a.status === 'open' || a.status === 'overdue');
  const primaryAction = openActions.find((a) => a.status === 'overdue' || a.status === 'open') || null;
  const percent = Math.round((currentStage.order / sortedStages.length) * 100);

  return {
    application: {
      id: String(app._id),
      applicationNumber: app.applicationNumber,
      status: app.status,
      submittedAt: app.createdAt,
      lastActivityAt: app.lastActivityAt,
    },
    progress: {
      currentStageOrder: currentStage.order,
      totalStages: sortedStages.length,
      percent,
    },
    stages,
    currentStage: {
      key: currentStage.key,
      name: currentStage.name,
      enteredAt: app.stageEnteredAt,
      elapsedHours,
      expectedDurationHours: currentStage.slaHours,
    },
    health: {
      isStuck: Boolean(app.health?.isStuck),
      severity: app.health?.severity || 'none',
      ownerOfDelay: app.health?.ownerOfDelay || null,
      reasonCodes: app.health?.reasonCodes || [],
      title: getHealthTitle(app.health),
      explanation: app.health?.isStuck
        ? app.explanation?.whyStuckExplanation || app.explanation?.summary || ''
        : app.explanation?.summary || '',
    },
    blocker: app.blocker
      ? {
          code: app.blocker.code,
          label: app.blocker.label,
          customerMessage: app.blocker.customerMessage,
          since: app.blocker.since,
          estimatedResolutionAt: app.blocker.estimatedResolutionAt,
        }
      : null,
    eta: {
      stageCompletion: app.eta?.stageCompletion || null,
      activation: app.eta?.activation || null,
      confidence: app.eta?.confidence || 'low',
      basis: app.eta?.basis || 'unknown',
      displayText: getEtaDisplayText(app.eta, app.health, app.status),
    },
    nextStep: {
      title: primaryAction?.title || currentStage.customerNextAction || 'No action needed right now',
      description: primaryAction?.description || currentStage.customerDescription || '',
      isActionRequiredFromCustomer: isActionRequired,
      actionRequestId: primaryAction ? String(primaryAction._id) : null,
    },
    openActions: openActions.map((a) => a.toJSON()),
    recentEvents: visibleEvents.slice(0, 10).map((e) => ({
      id: String(e._id),
      type: e.type,
      title: e.title,
      description: e.description,
      createdAt: e.createdAt,
    })),
    explanationMeta: {
      source: app.explanation?.source || 'fallback',
      confidence: app.explanation?.confidence ?? 0,
      generatedAt: app.explanation?.generatedAt || null,
      citations: app.explanation?.citations || [],
    },
  };
}
