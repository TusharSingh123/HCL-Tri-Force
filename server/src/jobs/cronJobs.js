import cron from 'node-cron';
import { ActionRequest, Application, Policy, Workflow } from '../models/index.js';
import { env } from '../config/env.js';
import { evaluateApplicationState, refreshApplicationExplanation } from '../services/caseService.js';
import { reconcilePolicyJob } from '../services/policyLifecycleService.js';

export async function runOverdueActions(now = new Date()) {
  const res = await ActionRequest.updateMany(
    { status: 'open', dueAt: { $lt: now } },
    { $set: { status: 'overdue' } }
  );
  return res.modifiedCount || 0;
}

export async function runStuckEvaluator(now = new Date()) {
  const activeApps = await Application.find({ status: 'active' });
  const wfIds = [...new Set(activeApps.map((a) => String(a.workflowId)))];
  const workflows = await Workflow.find({ _id: { $in: wfIds } });
  const wfMap = new Map(workflows.map((w) => [String(w._id), w]));

  for (const app of activeApps) {
    await evaluateApplicationState(app, {
      workflow: wfMap.get(String(app.workflowId)) || null,
      notifyOnFlip: true,
      refreshExplanation: false,
      now,
    });
  }
  return activeApps.length;
}

export async function runExplanationRefresh(now = new Date()) {
  const staleCutoff = new Date(now.getTime() - 24 * 3600000);
  const staleApps = await Application.find({
    status: 'active',
    $or: [{ 'explanation.generatedAt': null }, { 'explanation.generatedAt': { $lt: staleCutoff } }],
  });
  for (const app of staleApps) {
    await refreshApplicationExplanation(app);
    await app.save();
  }
  return staleApps.length;
}

export async function runPolicyJobReconciler() {
  const pending = await Policy.find({
    status: { $in: ['ingesting', 'generating_workflow'] },
    ragJobId: { $ne: null },
  });
  for (const policy of pending) {
    await reconcilePolicyJob(policy._id).catch(() => {});
  }
  return pending.length;
}

export function startCronJobs() {
  const stuckExpr = `*/${Math.max(1, Math.min(59, env.stuckCronMinutes))} * * * *`;
  const tasks = [
    cron.schedule(stuckExpr, () => runStuckEvaluator().catch((err) => console.error('[cron stuckEvaluator]', err))),
    cron.schedule('*/15 * * * *', () => runOverdueActions().catch((err) => console.error('[cron overdueActions]', err))),
    cron.schedule('0 * * * *', () => runExplanationRefresh().catch((err) => console.error('[cron explanationRefresh]', err))),
    cron.schedule('* * * * *', () => runPolicyJobReconciler().catch((err) => console.error('[cron policyJobReconciler]', err))),
  ];

  return {
    stopAll: () => tasks.forEach((t) => t.stop()),
  };
}
