import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, Save } from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import { CitationBadges } from '../components/StatusPrimitives';
import { OwnerType, WorkflowStage } from '../types/spec';

export const AdminWorkflowReviewPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const wfQuery = useQuery({
    queryKey: ['admin', 'workflow', id],
    queryFn: () => api.getWorkflow(id),
    enabled: Boolean(id),
  });

  const [name, setName] = useState('');
  const [stages, setStages] = useState<WorkflowStage[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (wfQuery.data) {
      setName(wfQuery.data.name);
      setStages(structuredClone(wfQuery.data.stages));
    }
  }, [wfQuery.data]);

  const problems = useMemo(() => {
    const list: string[] = [];
    if (stages.length < 2) list.push('Workflow must contain at least 2 stages.');
    const terminalCount = stages.filter((s) => s.isTerminal).length;
    if (terminalCount !== 1 || !stages[stages.length - 1]?.isTerminal) {
      list.push('Exactly one stage must have isTerminal=true, and it must be the last stage.');
    }
    const keys = new Set<string>();
    stages.forEach((s, idx) => {
      if (keys.has(s.key)) list.push(`Duplicate stage key "${s.key}".`);
      keys.add(s.key);
      if (s.order !== idx + 1) list.push(`Stage "${s.name}" order must be ${idx + 1}.`);
      if (!s.name.trim() || !s.customerDescription.trim()) {
        list.push(`Stage #${idx + 1} requires both name and customerDescription.`);
      }
      if (!s.isTerminal && (s.slaHours == null || s.slaHours <= 0)) {
        list.push(`Non-terminal stage "${s.name}" is missing slaHours (> 0).`);
      }
    });
    return list;
  }, [stages]);

  const saveMut = useMutation({
    mutationFn: () => api.updateWorkflow(id, { name, stages }),
    onSuccess: () => {
      setFeedback('Draft workflow saved.');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflow', id] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflows'] });
    },
    onError: (err) => setErrorMsg(err instanceof ApiClientError ? err.message : 'Save failed.'),
  });

  const publishMut = useMutation({
    mutationFn: async () => {
      await api.updateWorkflow(id, { name, stages });
      return api.publishWorkflow(id);
    },
    onSuccess: () => {
      setFeedback('Workflow published! New customer applications will use this track.');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflow', id] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflows'] });
    },
    onError: (err) => setErrorMsg(err instanceof ApiClientError ? err.message : 'Publish failed.'),
  });

  if (wfQuery.isLoading) {
    return <div className="h-48 animate-pulse rounded-2xl bg-white" />;
  }

  if (wfQuery.error || !wfQuery.data) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        {(wfQuery.error as Error)?.message ?? 'Workflow not found.'}
      </div>
    );
  }

  const wf = wfQuery.data;
  const isDraft = wf.status === 'draft';

  const updateStage = (idx: number, patch: Partial<WorkflowStage>) => {
    setStages((prev) => prev.map((st, i) => (i === idx ? { ...st, ...patch } : st)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/policies"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Policies
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{wf.name}</h1>
            <p className="text-xs text-slate-500">
              v{wf.version} · Status: <strong className="uppercase">{wf.status}</strong>
              {wf.generationMeta ? ` · AI confidence ${Math.round(wf.generationMeta.confidence * 100)}%` : ''}
            </p>
          </div>
        </div>

        {isDraft && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => saveMut.mutate()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={problems.length > 0 || publishMut.isPending}
              onClick={() => publishMut.mutate()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Publish Workflow
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          {errorMsg}
        </div>
      )}

      {/* Live Customer Track Preview */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-800">
          <Eye className="h-4 w-4" aria-hidden="true" />
          Live Customer Track Preview
        </div>
        <div className="grid gap-2.5 sm:grid-cols-5">
          {stages.map((st) => (
            <div
              key={st.key}
              className={`rounded-xl border p-3 text-xs ${
                !st.isTerminal && (!st.slaHours || st.slaHours <= 0)
                  ? 'border-rose-300 bg-rose-50'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="font-bold text-slate-900">
                {st.order}. {st.name || '(Unnamed)'}
              </div>
              <div className="mt-1 text-slate-600">
                SLA: {st.isTerminal ? 'Terminal' : st.slaHours ? `${st.slaHours}h` : 'Missing SLA'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {(wf.generationMeta?.warnings?.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            AI Generation Warnings (Review Required)
          </div>
          <ul className="mt-1.5 list-disc pl-5 text-xs">
            {wf.generationMeta?.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {isDraft && problems.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <div className="font-bold">Publish blocked until fixed (WORKFLOW_INCOMPLETE):</div>
          <ul className="mt-1.5 list-disc pl-5 text-xs">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-4">
        {stages.map((st, idx) => (
          <div key={st.key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-cyan-900 text-xs font-bold text-white">
                  {st.order}
                </span>
                <strong className="font-mono text-xs text-slate-500">{st.key}</strong>
                {st.isTerminal && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                    Terminal stage
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-500">
                Required docs: {st.requiredDocuments.length} · Common blockers:{' '}
                {st.commonBlockers.length}
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Stage name</label>
                <input
                  disabled={!isDraft}
                  value={st.name}
                  onChange={(e) => updateStage(idx, { name: e.target.value })}
                  className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Owner type</label>
                <select
                  disabled={!isDraft}
                  value={st.ownerType}
                  onChange={(e) => updateStage(idx, { ownerType: e.target.value as OwnerType })}
                  className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-50"
                >
                  <option value="customer">customer</option>
                  <option value="provider">provider</option>
                  <option value="system">system</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  SLA hours {st.isTerminal ? '(terminal = null)' : '(required > 0)'}
                </label>
                <input
                  disabled={!isDraft || st.isTerminal}
                  type="number"
                  min={1}
                  value={st.slaHours ?? ''}
                  onChange={(e) =>
                    updateStage(idx, {
                      slaHours: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder={st.isTerminal ? 'N/A' : 'Enter hours…'}
                  className={`min-h-10 w-full rounded-lg border px-3 text-sm disabled:bg-slate-50 ${
                    !st.isTerminal && (!st.slaHours || st.slaHours <= 0)
                      ? 'border-rose-400 bg-rose-50'
                      : 'border-slate-300'
                  }`}
                />
              </div>
            </div>

            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Customer description
              </label>
              <input
                disabled={!isDraft}
                value={st.customerDescription}
                onChange={(e) => updateStage(idx, { customerDescription: e.target.value })}
                className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
              />
            </div>

            <CitationBadges citations={st.sourceRefs} />
          </div>
        ))}
      </div>
    </div>
  );
};
