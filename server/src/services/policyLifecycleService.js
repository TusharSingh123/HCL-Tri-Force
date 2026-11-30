import { Policy, Workflow } from '../models/index.js';
import { env } from '../config/env.js';
import { ingestResultSchema, ragClient, workflowGenerateResultSchema } from './ragClient.js';

export async function startWorkflowGeneration(policy, options = {}) {
  policy.status = 'generating_workflow';
  policy.error = null;
  await policy.save();

  try {
    const { jobId } = await ragClient.generateWorkflow({
      policyId: String(policy._id),
      policyVersion: policy.version,
      category: policy.category,
      options,
    });
    await Policy.updateOne({ _id: policy._id }, { $set: { ragJobId: jobId } });
    policy.ragJobId = jobId;

    if (env.ragMode === 'mock') {
      setImmediate(() => reconcilePolicyJob(policy._id).catch(() => {}));
    }
    return policy;
  } catch (err) {
    policy.status = 'failed';
    policy.error = { code: 'RAG_UNAVAILABLE', message: err.message };
    await policy.save();
    throw err;
  }
}

export async function applyPolicyJobResult({ jobId, type, policyId, status, result, error }) {
  const policy = policyId ? await Policy.findById(policyId) : await Policy.findOne({ ragJobId: jobId });
  if (!policy) return null;

  if (status === 'failed') {
    policy.status = 'failed';
    policy.error = {
      code: error?.code || 'LLM_FAILED',
      message: error?.message || 'RAG job failed',
    };
    await policy.save();
    return policy;
  }

  if (status !== 'succeeded') return policy;

  if (type === 'ingest') {
    const parsed = ingestResultSchema.safeParse(result);
    if (!parsed.success) {
      policy.status = 'failed';
      policy.error = { code: 'LLM_INVALID_OUTPUT', message: 'Invalid ingest result from RAG' };
      await policy.save();
      return policy;
    }

    policy.chunkCount = parsed.data.chunkCount;
    policy.pageCount = parsed.data.pageCount;
    policy.status = 'ingested';
    policy.error = null;
    await policy.save();

    if (policy.category === 'onboarding') {
      await startWorkflowGeneration(policy).catch(() => {});
    }
    return policy;
  }

  if (type === 'workflow_generate') {
    const parsed = workflowGenerateResultSchema.safeParse(result);
    if (!parsed.success) {
      policy.status = 'failed';
      policy.error = { code: 'LLM_INVALID_OUTPUT', message: 'Invalid workflow result from RAG' };
      await policy.save();
      return policy;
    }

    const latest = await Workflow.findOne({ category: policy.category }).sort({ version: -1 });
    const nextVersion = latest ? latest.version + 1 : 1;

    const workflow = await Workflow.create({
      name: parsed.data.workflow.name,
      category: parsed.data.workflow.category || policy.category,
      policyId: policy._id,
      policyVersion: policy.version,
      version: nextVersion,
      status: 'draft',
      stages: parsed.data.workflow.stages,
      generationMeta: {
        confidence: parsed.data.confidence,
        warnings: parsed.data.warnings || [],
        generatedAt: new Date(),
        model: null,
      },
    });

    policy.workflowId = workflow._id;
    policy.status = 'workflow_ready';
    policy.error = null;
    await policy.save();
    return policy;
  }

  return policy;
}

export async function reconcilePolicyJob(policyId) {
  const policy = await Policy.findById(policyId);
  if (!policy || !policy.ragJobId) return null;
  if (!['ingesting', 'generating_workflow'].includes(policy.status)) return policy;

  const job = await ragClient.getJob(policy.ragJobId);
  if (!job || !['succeeded', 'failed'].includes(job.status)) return policy;

  return applyPolicyJobResult({
    jobId: job.jobId,
    type: job.type,
    policyId: String(policy._id),
    status: job.status,
    result: job.result,
    error: job.error,
  });
}
