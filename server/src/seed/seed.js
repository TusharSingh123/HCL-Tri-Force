import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  ActionRequest,
  Application,
  ApplicationEvent,
  Notification,
  Policy,
  User,
  Workflow,
} from '../models/index.js';
import { evaluateStuck } from '../engines/stuckEngine.js';
import { computeEta } from '../engines/etaEngine.js';
import { buildExplainFallback } from '../services/ragClient.js';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../contracts/fixtures');

async function upsertUser({ name, email, role, passwordHash }) {
  return User.findOneAndUpdate(
    { email },
    { $set: { name, role, passwordHash, isActive: true } },
    { upsert: true, new: true }
  );
}

async function seed() {
  await mongoose.connect(env.mongoUri);

  const passwordHash = await bcrypt.hash('Password123!', 10);
  const [admin, manager, customer1, customer2] = await Promise.all([
    upsertUser({ name: 'Alex Admin', email: 'admin@demo.com', role: 'admin', passwordHash }),
    upsertUser({ name: 'Morgan Manager', email: 'manager@demo.com', role: 'manager', passwordHash }),
    upsertUser({ name: 'Asha Customer', email: 'customer1@demo.com', role: 'customer', passwordHash }),
    upsertUser({ name: 'Rohan Customer', email: 'customer2@demo.com', role: 'customer', passwordHash }),
  ]);

  // Clear previous demo domain records so seed is repeatable
  await Promise.all([
    Policy.deleteMany({}),
    Workflow.deleteMany({}),
    Application.deleteMany({}),
    ApplicationEvent.deleteMany({}),
    ActionRequest.deleteMany({}),
    Notification.deleteMany({}),
  ]);

  const policiesDir = path.resolve(env.storageDir, 'policies');
  await fs.mkdir(policiesDir, { recursive: true });
  const srcPdf = path.join(FIXTURES_DIR, 'sample-onboarding-policy.pdf');
  const destPdf = path.join(policiesDir, 'sample-onboarding-policy.pdf');
  await fs.copyFile(srcPdf, destPdf);
  const stat = await fs.stat(destPdf);

  const wfFixture = JSON.parse(await fs.readFile(path.join(FIXTURES_DIR, 'rag-workflow-generate.json'), 'utf8'));

  const policy = await Policy.create({
    title: 'Broadband Onboarding Policy',
    description: 'Standard residential broadband onboarding rules and SLAs.',
    category: 'onboarding',
    version: 1,
    file: {
      originalName: 'sample-onboarding-policy.pdf',
      mimeType: 'application/pdf',
      size: stat.size,
      storagePath: destPdf,
    },
    status: 'workflow_ready',
    ragJobId: 'job_seed_001',
    chunkCount: 18,
    pageCount: 5,
    uploadedBy: admin._id,
  });

  const stages = wfFixture.result.workflow.stages.map((s) => ({
    ...s,
    sourceRefs: (s.sourceRefs || []).map((r) => ({ ...r, policyId: String(policy._id), policyVersion: 1 })),
  }));

  const workflow = await Workflow.create({
    name: wfFixture.result.workflow.name,
    category: 'onboarding',
    policyId: policy._id,
    policyVersion: 1,
    version: 1,
    status: 'published',
    stages,
    generationMeta: { confidence: 0.9, warnings: [], generatedAt: new Date(), model: 'seed' },
    publishedAt: new Date(),
    publishedBy: admin._id,
  });

  policy.workflowId = workflow._id;
  await policy.save();

  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * 3600000);
  const stageMap = new Map(stages.map((s) => [s.key, s]));

  const specs = [
    { num: 'APP-2026-000001', customer: customer1, stageKey: 'identity_review', enteredAgo: 120, activityAgo: 20, overdueDoc: false }, // SLA_EXCEEDED high
    { num: 'APP-2026-000002', customer: customer1, stageKey: 'identity_review', enteredAgo: 80, activityAgo: 30, overdueDoc: true }, // CUSTOMER_ACTION_OVERDUE
    {
      num: 'APP-2026-000003',
      customer: customer2,
      stageKey: 'identity_review',
      enteredAgo: 40,
      activityAgo: 12,
      blocker: {
        code: 'ID_UNREADABLE',
        label: 'ID image unreadable',
        customerMessage: 'The document we received is too blurry to read. Please upload a clearer copy.',
        note: 'Photo cropped at corner',
        since: hoursAgo(30),
        typicalResolutionHours: 24,
        setBy: manager._id,
      },
    },
    {
      num: 'APP-2026-000004',
      customer: customer2,
      stageKey: 'service_setup',
      enteredAgo: 50,
      activityAgo: 10,
      blocker: {
        code: 'LINE_FAULT',
        label: 'External line check needed',
        customerMessage: 'An engineer needs to inspect the street cabinet before activation.',
        note: 'Openreach ticket #4412',
        since: hoursAgo(18),
        typicalResolutionHours: 48,
        setBy: manager._id,
      },
    },
    { num: 'APP-2026-000005', customer: customer1, stageKey: 'approved', enteredAgo: 96, activityAgo: 90 }, // NO_ACTIVITY + SLA_EXCEEDED
    { num: 'APP-2026-000006', customer: customer2, stageKey: 'application_received', enteredAgo: 6, activityAgo: 6 },
    { num: 'APP-2026-000007', customer: customer1, stageKey: 'service_setup', enteredAgo: 24, activityAgo: 8 },
    { num: 'APP-2026-000008', customer: customer2, stageKey: 'approved', enteredAgo: 10, activityAgo: 5 },
    { num: 'APP-2026-000009', customer: customer1, stageKey: 'active', enteredAgo: 200, activityAgo: 10, completed: true },
    { num: 'APP-2026-000010', customer: customer2, stageKey: 'active', enteredAgo: 160, activityAgo: 24, completed: true },
  ];

  for (const item of specs) {
    const stage = stageMap.get(item.stageKey);
    const stageEnteredAt = hoursAgo(item.enteredAgo);
    const lastActivityAt = hoursAgo(item.activityAgo);
    const status = item.completed ? 'completed' : 'active';
    const completedAt = item.completed ? lastActivityAt : null;

    const app = await Application.create({
      applicationNumber: item.num,
      customerId: item.customer._id,
      workflowId: workflow._id,
      applicantDetails: {
        fullName: item.customer.name,
        email: item.customer.email,
        phone: '555-0100',
        addressLine1: '42 Fiber Lane',
        addressLine2: '',
        city: 'London',
        postalCode: 'SW1A 1AA',
        planName: 'Fibre 500 Mbps',
      },
      status,
      currentStageKey: stage.key,
      stageEnteredAt,
      blocker: item.blocker || null,
      lastActivityAt,
      completedAt,
    });

    const openActions = [];
    if (item.overdueDoc) {
      const act = await ActionRequest.create({
        applicationId: app._id,
        stageKey: stage.key,
        type: 'document',
        title: 'Upload Proof of address',
        description: 'Utility bill or bank statement dated within the last 3 months.',
        documentKey: 'proof_of_address',
        status: 'overdue',
        dueAt: hoursAgo(24),
        createdBy: { actorType: 'system', actorId: null },
      });
      openActions.push(act);
    }

    app.health =
      status === 'active'
        ? evaluateStuck({
            stage,
            stageEnteredAt,
            blocker: app.blocker,
            openActions,
            lastActivityAt,
            idleDays: env.idleDays,
            now,
          })
        : { isStuck: false, severity: 'none', ownerOfDelay: null, reasonCodes: [], elapsedHours: 0, slaHours: null, evaluatedAt: now };

    app.eta = computeEta({
      stages,
      currentStage: stage,
      stageEnteredAt,
      blocker: app.blocker,
      health: app.health,
      status,
      completedAt,
    });

    app.explanation = buildExplainFallback({ stage, blocker: app.blocker, health: app.health, openActions });
    await app.save();

    await ApplicationEvent.create([
      {
        applicationId: app._id,
        type: 'application_submitted',
        stageKey: 'application_received',
        title: 'Application submitted',
        actorType: 'customer',
        actorId: item.customer._id,
        visibleToCustomer: true,
        createdAt: hoursAgo(item.enteredAgo + 12),
      },
      {
        applicationId: app._id,
        type: 'stage_entered',
        stageKey: stage.key,
        title: `${stage.name} started`,
        description: stage.customerDescription,
        actorType: 'system',
        visibleToCustomer: true,
        createdAt: stageEnteredAt,
      },
    ]);
  }

  console.log('[seed] Seeded 4 users, 1 published workflow, and 10 applications.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
