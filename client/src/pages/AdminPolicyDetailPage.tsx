import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { formatUtcDateTime } from '../components/StatusPrimitives';

const POLICY_STEPS = ['uploaded', 'ingesting', 'generating_workflow', 'workflow_ready'] as const;

export const AdminPolicyDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const policyQuery = useQuery({
    queryKey: ['admin', 'policy', id],
    queryFn: () => api.getPolicy(id),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.policy.status;
      return status === 'ingesting' || status === 'generating_workflow' ? 3000 : false;
    },
  });

  const regenMut = useMutation({
    mutationFn: () => api.regenerateWorkflow(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'policy', id] });
    },
  });

  if (policyQuery.isLoading) {
    return <div className="h-32 animate-pulse rounded-2xl bg-white" />;
  }

  if (policyQuery.error || !policyQuery.data) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        {(policyQuery.error as Error)?.message ?? 'Policy not found.'}
      </div>
    );
  }

  const { policy, workflow } = policyQuery.data;
  const isProcessing = policy.status === 'ingesting' || policy.status === 'generating_workflow';
  const currentStepIndex = POLICY_STEPS.indexOf(
    policy.status as (typeof POLICY_STEPS)[number],
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to="/admin/policies"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to policies
        </Link>
        <h1 className="text-xl font-bold text-slate-900">{policy.title}</h1>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm text-slate-600">
              File: <strong>{policy.file.originalName}</strong> · Category:{' '}
              <strong className="uppercase">{policy.category}</strong> · Version v{policy.version}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Uploaded {formatUtcDateTime(policy.createdAt)} · Chunks: {policy.chunkCount ?? 0} ·
              Pages: {policy.pageCount ?? 0}
            </div>
          </div>

          <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-bold uppercase text-cyan-900">
            {policy.status}
            {isProcessing ? ' (polling…)' : ''}
          </span>
        </div>

        {/* Pipeline Stepper */}
        <ol className="mt-5 grid gap-2 sm:grid-cols-4">
          {POLICY_STEPS.map((step, idx) => {
            const done = currentStepIndex > idx || policy.status === 'workflow_ready';
            const active = currentStepIndex === idx && policy.status !== 'workflow_ready';
            return (
              <li
                key={step}
                className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                  done
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : active
                      ? 'border-cyan-700 bg-cyan-50 text-cyan-950'
                      : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="uppercase">{step.replace('_', ' ')}</span>
              </li>
            );
          })}
        </ol>

        {policy.error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <strong>{policy.error.code}:</strong> {policy.error.message}
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          {policy.category === 'onboarding' && (
            <button
              type="button"
              onClick={() => regenMut.mutate()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Regenerate Workflow
            </button>
          )}

          {workflow && (
            <Link
              to={`/admin/workflows/${workflow.id}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-cyan-900 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-950"
            >
              Review Generated Workflow ({workflow.status})
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};
