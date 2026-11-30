import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CheckCircle2, Layers, PlusCircle } from 'lucide-react';
import { api } from '../api/client';
import { formatUtcDate, SeverityBadge } from '../components/StatusPrimitives';

type CustomerFilter = 'all' | 'stuck' | 'on_track';

export const CustomerDashboardPage: React.FC = () => {
  const [filter, setFilter] = useState<CustomerFilter>('all');

  const appsQuery = useQuery({
    queryKey: ['customer', 'applications'],
    queryFn: () => api.listCustomerApplications(),
  });

  const items = appsQuery.data?.items ?? [];
  const stuckCount = items.filter((a) => a.isStuck).length;
  const onTrackCount = items.filter((a) => !a.isStuck).length;

  const visibleItems = items.filter((a) => {
    if (filter === 'stuck') return a.isStuck;
    if (filter === 'on_track') return !a.isStuck;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Applications</h1>
          <p className="text-sm text-slate-600">
            Real-time stage visibility, delay explanations, and document action items.
          </p>
        </div>
        <Link
          to="/applications/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-950"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Start New Application
        </Link>
      </div>

      {/* Customer Overview KPIs */}
      {items.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>TOTAL APPLICATIONS</span>
              <Layers className="h-4 w-4 text-cyan-800" aria-hidden="true" />
            </div>
            <strong className="mt-1 block text-2xl font-extrabold text-slate-900">
              {items.length}
            </strong>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
              <span>NEEDS ATTENTION</span>
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <strong className="mt-1 block text-2xl font-extrabold text-amber-950">
              {stuckCount}
            </strong>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
              <span>ON TRACK</span>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <strong className="mt-1 block text-2xl font-extrabold text-emerald-950">
              {onTrackCount}
            </strong>
          </div>
        </div>
      )}

      {/* Interactive filter pills */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter applications">
          {(
            [
              ['all', `All (${items.length})`],
              ['stuck', `Needs attention (${stuckCount})`],
              ['on_track', `On track (${onTrackCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === key
                  ? 'bg-cyan-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {appsQuery.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2].map((n) => (
            <div key={n} className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      )}

      {appsQuery.error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {(appsQuery.error as Error).message}
        </div>
      )}

      {!appsQuery.isLoading && items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900">No applications yet</h2>
          <p className="mt-1 text-sm text-slate-600">
            Submit a broadband onboarding application to track every step up to activation.
          </p>
          <Link
            to="/applications/new"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Submit First Application
          </Link>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {visibleItems.map((app) => (
          <Link
            key={app.id}
            to={`/applications/${app.id}`}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-cyan-700/50 hover:shadow-md"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-800">
                  {app.applicationNumber}
                </span>
                <SeverityBadge severity={app.severity} isStuck={app.isStuck} />
              </div>

              <h2 className="mt-3 text-lg font-bold text-slate-900 group-hover:text-cyan-900">
                {app.currentStageName}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Status: <strong className="uppercase">{app.status}</strong> · Submitted{' '}
                {formatUtcDate(app.createdAt)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Activation ETA:{' '}
                <strong className="text-slate-800">
                  {app.activationEta ? formatUtcDate(app.activationEta) : 'Pending confirmation'}
                </strong>
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm font-semibold text-cyan-800">
              <span>Open tracking dashboard</span>
              <ArrowRight
                className="h-4 w-4 transition group-hover:translate-x-1"
                aria-hidden="true"
              />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};
