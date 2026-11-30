import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';
import { CHAT_INTENTS, ESCALATION_REASONS, OWNER_TYPES, SEVERITIES, DELAY_OWNERS } from '../models/shared.js';
import { errors } from '../utils/errors.js';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../contracts/fixtures');

const citationSchema = z.object({
  policyId: z.string(),
  policyVersion: z.number(),
  chunkId: z.string(),
  title: z.string(),
  page: z.number().nullable(),
  section: z.string().nullable(),
  snippet: z.string().max(200),
});

const jobAcceptSchema = z.object({
  jobId: z.string(),
  status: z.string().optional(),
});

const workflowStageSchema = z.object({
  key: z.string(),
  order: z.number().int(),
  name: z.string(),
  customerDescription: z.string(),
  ownerType: z.enum(OWNER_TYPES),
  slaHours: z.number().nullable(),
  isTerminal: z.boolean(),
  requiredDocuments: z.array(z.object({ key: z.string(), label: z.string(), description: z.string().default('') })).default([]),
  commonBlockers: z
    .array(
      z.object({
        code: z.string(),
        label: z.string(),
        customerMessage: z.string(),
        typicalResolutionHours: z.number().nullable().default(null),
      })
    )
    .default([]),
  customerNextAction: z.string().nullable().default(null),
  exitCriteria: z.string().default(''),
  sourceRefs: z.array(citationSchema).default([]),
});

export const workflowGenerateResultSchema = z.object({
  policyId: z.string(),
  policyVersion: z.number(),
  workflow: z.object({
    name: z.string(),
    category: z.string(),
    stages: z.array(workflowStageSchema),
  }),
  warnings: z.array(z.string()).default([]),
  confidence: z.number(),
});

export const ingestResultSchema = z.object({
  chunkCount: z.number().int(),
  pageCount: z.number().int().default(1),
  warnings: z.array(z.string()).default([]),
});

const jobStatusSchema = z.object({
  jobId: z.string(),
  type: z.enum(['ingest', 'workflow_generate']),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
  progress: z.number().optional(),
  result: z.unknown().nullable().optional(),
  error: z.object({ code: z.string(), message: z.string() }).nullable().optional(),
});

const explainResponseSchema = z.object({
  summary: z.string(),
  whyStuckExplanation: z.string().nullable(),
  customerNextStep: z.string().nullable(),
  isActionRequiredFromCustomer: z.boolean(),
  citations: z.array(citationSchema).default([]),
  confidence: z.number(),
});

const chatResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(citationSchema).default([]),
  confidence: z.number(),
  intent: z.enum(CHAT_INTENTS),
  escalate: z.boolean(),
  escalationReason: z.enum(ESCALATION_REASONS).nullable(),
  suggestedFollowUps: z.array(z.string()).default([]),
});

const summaryResponseSchema = z.object({
  headline: z.string(),
  overview: z.string(),
  patterns: z.array(z.string()).default([]),
  issues: z
    .array(
      z.object({
        applicationId: z.string(),
        applicationNumber: z.string(),
        severity: z.enum(SEVERITIES),
        issue: z.string(),
        rootCause: z.string(),
        ownerOfDelay: z.enum(DELAY_OWNERS).nullable(),
        recommendedAction: z.string(),
        citations: z.array(citationSchema).default([]),
      })
    )
    .default([]),
  customerDrafts: z
    .array(z.object({ applicationId: z.string(), message: z.string() }))
    .default([]),
  confidence: z.number(),
});

const mockJobs = new Map();

async function readFixture(name) {
  const raw = await fs.readFile(path.join(FIXTURES_DIR, name), 'utf8');
  return JSON.parse(raw);
}

async function fetchJson(url, options = {}, { timeoutMs = 15000, retries = 0 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'X-Service-Key': env.serviceApiKey,
          ...(options.headers || {}),
        },
      });
      if (res.status >= 400 && res.status < 500) {
        const body = await res.json().catch(() => ({}));
        const err = new Error(body?.error?.message || `RAG 4xx (${res.status})`);
        err.noRetry = true;
        err.status = res.status;
        throw err;
      }
      if (!res.ok) {
        throw new Error(`RAG 5xx (${res.status})`);
      }
      return await res.json();
    } catch (err) {
      lastError = err;
      if (err.noRetry || attempt === retries) break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

export function buildExplainFallback({ stage, blocker, health, openActions = [] }) {
  const summary = `Your application is in ${stage.name}. ${stage.customerDescription || ''}`.trim();
  let whyStuckExplanation = null;
  if (health?.isStuck) {
    whyStuckExplanation =
      blocker?.customerMessage ||
      (health.ownerOfDelay === 'customer'
        ? 'We are waiting on an action or document from you to continue.'
        : 'This step is taking longer than usual.');
  }
  const hasCustomerAction = openActions.some((a) => a.status === 'open' || a.status === 'overdue');
  return {
    summary,
    whyStuckExplanation,
    customerNextStep: stage.customerNextAction || null,
    isActionRequiredFromCustomer: hasCustomerAction,
    citations: [],
    confidence: 0,
    source: 'fallback',
    generatedAt: new Date(),
  };
}

export function buildChatFallback() {
  return {
    answer: "I can't answer that right now. Please contact support.",
    citations: [],
    confidence: 0,
    intent: 'out_of_scope',
    escalate: true,
    escalationReason: 'assistant_unavailable',
    suggestedFollowUps: [],
  };
}

export const ragClient = {
  async health() {
    if (env.ragMode === 'mock') return 'up';
    try {
      await fetchJson(`${env.ragBaseUrl}/health`, { method: 'GET' }, { timeoutMs: 3000 });
      return 'up';
    } catch {
      return 'down';
    }
  },

  async ingestPolicy({ filePath, originalName, mimeType, policyId, policyVersion, title, category }) {
    if (env.ragMode === 'mock') {
      const fixture = await readFixture('rag-ingest.json');
      const jobId = `job_mock_ingest_${crypto.randomBytes(4).toString('hex')}`;
      mockJobs.set(jobId, {
        jobId,
        type: 'ingest',
        status: 'succeeded',
        progress: 100,
        policyId,
        policyVersion,
        result: fixture.result,
        error: null,
      });
      return { jobId, status: 'queued' };
    }

    const bytes = await fs.readFile(filePath);
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: mimeType }), originalName);
    form.append('policyId', String(policyId));
    form.append('policyVersion', String(policyVersion));
    form.append('title', title);
    form.append('category', category);

    try {
      const data = await fetchJson(`${env.ragBaseUrl}/policies/ingest`, { method: 'POST', body: form }, { timeoutMs: 15000 });
      return jobAcceptSchema.parse(data);
    } catch {
      throw errors.ragUnavailable('Failed to submit policy for ingestion');
    }
  },

  async generateWorkflow({ policyId, policyVersion, category, options = {} }) {
    if (env.ragMode === 'mock') {
      const fixture = await readFixture('rag-workflow-generate.json');
      const jobId = `job_mock_wf_${crypto.randomBytes(4).toString('hex')}`;
      const result = structuredClone(fixture.result);
      result.policyId = String(policyId);
      result.policyVersion = policyVersion;
      result.workflow.category = category;
      for (const stage of result.workflow.stages) {
        for (const ref of stage.sourceRefs || []) {
          ref.policyId = String(policyId);
          ref.policyVersion = policyVersion;
        }
      }
      mockJobs.set(jobId, {
        jobId,
        type: 'workflow_generate',
        status: 'succeeded',
        progress: 100,
        policyId: String(policyId),
        policyVersion,
        result,
        error: null,
      });
      return { jobId, status: 'queued' };
    }

    try {
      const data = await fetchJson(
        `${env.ragBaseUrl}/workflows/generate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ policyId: String(policyId), policyVersion, category, options }),
        },
        { timeoutMs: 15000 }
      );
      return jobAcceptSchema.parse(data);
    } catch {
      throw errors.ragUnavailable('Failed to start workflow generation');
    }
  },

  async getJob(jobId) {
    if (env.ragMode === 'mock') {
      const job = mockJobs.get(jobId);
      if (!job) return null;
      return jobStatusSchema.parse(job);
    }
    const data = await fetchJson(`${env.ragBaseUrl}/jobs/${encodeURIComponent(jobId)}`, { method: 'GET' }, { timeoutMs: 10000 });
    return jobStatusSchema.parse(data);
  },

  async deletePolicy(policyId) {
    if (env.ragMode === 'mock') {
      return { deleted: true, removedChunks: 0 };
    }
    try {
      return await fetchJson(
        `${env.ragBaseUrl}/policies/${encodeURIComponent(String(policyId))}`,
        { method: 'DELETE' },
        { timeoutMs: 10000 }
      );
    } catch {
      return { deleted: false, removedChunks: 0 };
    }
  },

  async explainApplication(payload, fallbackContext) {
    if (env.ragMode === 'mock') {
      try {
        const raw = await readFixture('rag-explain.json');
        const parsed = explainResponseSchema.parse(raw);
        return {
          ...parsed,
          whyStuckExplanation: payload.health?.isStuck ? parsed.whyStuckExplanation : null,
          isActionRequiredFromCustomer: (payload.openActions || []).length > 0,
          source: 'rag',
          generatedAt: new Date(),
        };
      } catch {
        return buildExplainFallback(fallbackContext);
      }
    }

    try {
      const data = await fetchJson(
        `${env.ragBaseUrl}/applications/explain`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        { timeoutMs: 20000, retries: 1 }
      );
      const parsed = explainResponseSchema.parse(data);
      return { ...parsed, source: 'rag', generatedAt: new Date() };
    } catch {
      return buildExplainFallback(fallbackContext);
    }
  },

  async askChat(payload) {
    if (env.ragMode === 'mock') {
      try {
        const raw = await readFixture('rag-chat.json');
        return chatResponseSchema.parse(raw);
      } catch {
        return buildChatFallback();
      }
    }

    try {
      const data = await fetchJson(
        `${env.ragBaseUrl}/chat/ask`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        { timeoutMs: 30000, retries: 1 }
      );
      return chatResponseSchema.parse(data);
    } catch {
      return buildChatFallback();
    }
  },

  async generateSummary(payload) {
    const allowedIds = new Set((payload.cases || []).map((c) => String(c.applicationId)));

    let parsed;
    if (env.ragMode === 'mock') {
      const raw = await readFixture('rag-summary.json');
      const base = summaryResponseSchema.parse(raw);
      const issues = (payload.cases || []).slice(0, 10).map((c) => ({
        applicationId: String(c.applicationId),
        applicationNumber: c.applicationNumber,
        severity: c.health?.severity || 'low',
        issue: `${c.stage?.name || 'Stage'} has elapsed ${c.health?.elapsedHours ?? 0}h.`,
        rootCause: c.blocker?.label || (c.health?.reasonCodes || []).join(', ') || 'Stage duration exceeded',
        ownerOfDelay: c.health?.ownerOfDelay || null,
        recommendedAction: 'Review case details and follow up with customer or provisioning team.',
        citations: [],
      }));
      const customerDrafts = issues.slice(0, 5).map((issue) => ({
        applicationId: issue.applicationId,
        message: `Hi, your application ${issue.applicationNumber} is currently under review. Please check your portal for any requested items.`,
      }));
      parsed = {
        ...base,
        headline: `${payload.cases?.length || 0} case(s) analyzed in ${payload.scope} summary.`,
        issues: base.issues.length ? base.issues : issues,
        customerDrafts: base.customerDrafts.length ? base.customerDrafts : customerDrafts,
      };
    } else {
      try {
        const data = await fetchJson(
          `${env.ragBaseUrl}/summaries/generate`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
          { timeoutMs: 90000 }
        );
        parsed = summaryResponseSchema.parse(data);
      } catch {
        throw errors.ragUnavailable('Summary generation service is unavailable');
      }
    }

    // Spec 6.6.1: drop any applicationId not present in the input cases.
    parsed.issues = parsed.issues.filter((item) => allowedIds.has(item.applicationId));
    parsed.customerDrafts = parsed.customerDrafts.filter((draft) => allowedIds.has(draft.applicationId));
    return parsed;
  },
};
