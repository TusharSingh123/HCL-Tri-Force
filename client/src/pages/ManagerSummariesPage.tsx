import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import { CitationBadges, formatUtcDateTime, SeverityBadge } from '../components/StatusPrimitives';
import { SummaryReport } from '../types/spec';

export const ManagerSummariesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<SummaryReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['manager', 'summaries'],
    queryFn: () => api.listSummaries(),
  });

  const generateMut = useMutation({
    mutationFn: () => api.generatePortfolioSummary({ stuck: true }),
    onSuccess: (report) => {
      setSelected(report);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['manager', 'summaries'] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : 'Unable to generate summary.');
    },
  });

  const activeReport = selected ?? listQuery.data?.[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Portfolio AI Summaries</h1>
          <p className="text-sm text-slate-600">
            Backend computes exact counts; RAG summarizes patterns and drafts customer updates for
            human review.
          </p>
        </div>

        <button
          type="button"
          disabled={generateMut.isPending}
          onClick={() => generateMut.mutate()}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-cyan-900 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-950 disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {generateMut.isPending ? 'Generating summary…' : 'Generate summary'}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {activeReport && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-cyan-800">
                  {activeReport.scope} summary · {formatUtcDateTime(activeReport.createdAt)}
                </span>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {activeReport.content.headline}
                </h2>
                <p className="mt-1 text-sm text-slate-700">{activeReport.content.overview}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                Confidence {Math.round(activeReport.confidence * 100)}% ({activeReport.source})
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-xs font-semibold text-slate-500">Total cases</span>
                <strong className="block text-xl font-bold text-slate-900">
                  {activeReport.stats.totalCases}
                </strong>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                <span className="text-xs font-semibold text-rose-700">Stuck cases</span>
                <strong className="block text-xl font-bold text-rose-900">
                  {activeReport.stats.stuckCases}
                </strong>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <span className="text-xs font-semibold text-amber-800">Customer-owned</span>
                <strong className="block text-xl font-bold text-amber-950">
                  {activeReport.stats.byOwner.customer ?? 0}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-xs font-semibold text-slate-600">Provider-owned</span>
                <strong className="block text-xl font-bold text-slate-900">
                  {activeReport.stats.byOwner.provider ?? 0}
                </strong>
              </div>
            </div>

            {activeReport.content.patterns.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Detected Patterns
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {activeReport.content.patterns.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Case</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Issue &amp; Root Cause</th>
                  <th className="px-4 py-3">Recommended Action</th>
                  <th className="px-4 py-3 text-right">Draft Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeReport.content.issues.map((iss) => {
                  const draft = activeReport.content.customerDrafts.find(
                    (d) => d.applicationId === iss.applicationId,
                  );
                  return (
                    <tr key={iss.applicationId}>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {iss.applicationNumber}
                      </td>
                      <td className="px-4 py-3">
                        <SeverityBadge severity={iss.severity} isStuck />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{iss.issue}</div>
                        <div className="text-xs text-slate-600">{iss.rootCause}</div>
                        <CitationBadges citations={iss.citations} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{iss.recommendedAction}</td>
                      <td className="px-4 py-3 text-right">
                        {draft && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/manager/applications/${iss.applicationId}?draft=${encodeURIComponent(
                                  draft.message,
                                )}`,
                              )
                            }
                            className="rounded-lg bg-cyan-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-950"
                          >
                            Use draft
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(listQuery.data ?? []).length > 1 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-bold text-slate-800">Previous Summaries</h3>
          <div className="flex flex-wrap gap-2">
            {(listQuery.data ?? []).map((rep) => (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelected(rep)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {formatUtcDateTime(rep.createdAt)} — {rep.content.headline.slice(0, 48)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
