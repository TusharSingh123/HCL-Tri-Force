import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
  CheckCircle2,
  Clock,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { formatUtcDate, SeverityBadge } from '../components/StatusPrimitives';

type SortKey = 'elapsed' | 'severity' | 'lastActivity';

const SEVERITY_RANK = { high: 3, medium: 2, low: 1, none: 0 };

export const ManagerCasesPage: React.FC = () => {
  const [stuckOnly, setStuckOnly] = useState(false);
  const [severity, setSeverity] = useState('');
  const [stageKey, setStageKey] = useState('');
  const [ownerOfDelay, setOwnerOfDelay] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('severity');

  const statsQuery = useQuery({
    queryKey: ['manager', 'stats'],
    queryFn: () => api.getManagerStats(),
  });

  const appsQuery = useQuery({
    queryKey: ['manager', 'applications', { stuckOnly, severity, stageKey, ownerOfDelay, search }],
    queryFn: () =>
      api.getManagerApplications({
        stuck: stuckOnly || undefined,
        severity: severity || undefined,
        stageKey: stageKey || undefined,
        ownerOfDelay: ownerOfDelay || undefined,
        search: search || undefined,
      }),
  });

  const sortedRows = useMemo(() => {
    const rows = [...(appsQuery.data ?? [])];
    rows.sort((a, b) => {
      if (sortBy === 'severity') {
        return SEVERITY_RANK[b.health.severity] - SEVERITY_RANK[a.health.severity];
      }
      if (sortBy === 'elapsed') {
        return b.health.elapsedHours - a.health.elapsedHours;
      }
      return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
    });
    return rows;
  }, [appsQuery.data, sortBy]);

  const stats = statsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Manager Operations Queue
          </h1>
          <p className="text-sm text-slate-600">
            Deterministic health flags, stage pipeline funnel, and one-click AI portfolio summaries.
          </p>
        </div>
        <Link
          to="/manager/summaries"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-950"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          AI Portfolio Summaries
        </Link>
      </div>

      {/* Stats Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>ACTIVE APPLICATIONS</span>
            <Briefcase className="h-4 w-4 text-cyan-800" aria-hidden="true" />
          </div>
          <strong className="mt-1 block text-2xl font-extrabold text-slate-900">
            {stats?.totalActive ?? '—'}
          </strong>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
            <span>STUCK CASES</span>
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <strong className="mt-1 block text-2xl font-extrabold text-rose-900">
            {stats?.stuck ?? '—'}
          </strong>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
            <span>COMPLETED (7 DAYS)</span>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <strong className="mt-1 block text-2xl font-extrabold text-emerald-950">
            {stats?.completedLast7Days ?? '—'}
          </strong>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>AVG HOURS TO ACTIVE</span>
            <Clock className="h-4 w-4 text-cyan-800" aria-hidden="true" />
          </div>
          <strong className="mt-1 block text-2xl font-extrabold text-slate-900">
            {stats?.avgHoursToActivation != null ? `${stats.avgHoursToActivation}h` : '—'}
          </strong>
        </div>
      </div>

      {/* Interactive Stage Funnel */}
      {(stats?.byStage?.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Interactive Stage Pipeline (click stage to filter)
            </h2>
            {stageKey && (
              <button
                type="button"
                onClick={() => setStageKey('')}
                className="text-xs font-semibold text-cyan-800 hover:underline"
              >
                Clear stage filter
              </button>
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-5">
            {stats?.byStage.map((st) => {
              const active = stageKey === st.stageKey;
              const stuckPct = st.count > 0 ? Math.round((st.stuckCount / st.count) * 100) : 0;
              return (
                <button
                  key={st.stageKey}
                  type="button"
                  onClick={() => setStageKey(active ? '' : st.stageKey)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-cyan-700 bg-cyan-50 ring-2 ring-cyan-700/20'
                      : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">{st.name}</span>
                    <strong className="text-sm font-extrabold text-slate-900">{st.count}</strong>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-rose-500 transition-all"
                      style={{ width: `${stuckPct}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {st.stuckCount} stuck
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <label htmlFor="mgr-search" className="visually-hidden">
              Search application number or customer
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="mgr-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search APP-2026-... or customer name"
              className="min-h-11 w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            aria-label="Filter by severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All severities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
            <option value="none">None (on track)</option>
          </select>

          <select
            aria-label="Filter by delay owner"
            value={ownerOfDelay}
            onChange={(e) => setOwnerOfDelay(e.target.value)}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All owners</option>
            <option value="provider">Provider delay</option>
            <option value="customer">Customer delay</option>
          </select>

          <select
            aria-label="Filter by stage"
            value={stageKey}
            onChange={(e) => setStageKey(e.target.value)}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All stages</option>
            {(stats?.byStage ?? []).map((st) => (
              <option key={st.stageKey} value={st.stageKey}>
                {st.name} ({st.count})
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={stuckOnly}
              onChange={(e) => setStuckOnly(e.target.checked)}
              className="h-4 w-4 rounded accent-cyan-800"
            />
            Show stuck cases only
          </label>

          <div className="flex items-center gap-2 text-xs">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <label htmlFor="mgr-sort" className="font-semibold text-slate-600">
              Sort:
            </label>
            <select
              id="mgr-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
            >
              <option value="severity">Severity (highest first)</option>
              <option value="elapsed">Elapsed hours</option>
              <option value="lastActivity">Last activity</option>
            </select>
          </div>
        </div>
      </div>

      {/* Cases Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Application</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Stage</th>
              <th className="px-4 py-3">Health</th>
              <th className="px-4 py-3">SLA Burn</th>
              <th className="px-4 py-3">Delay Owner</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sortedRows.map((row) => {
              const pct =
                row.health.slaHours && row.health.slaHours > 0
                  ? Math.min(100, Math.round((row.health.elapsedHours / row.health.slaHours) * 100))
                  : 0;
              const over =
                row.health.slaHours != null && row.health.elapsedHours > row.health.slaHours;
              return (
                <tr key={row.id} className="transition hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                    {row.applicationNumber}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{row.customerName}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
                      {row.currentStageName}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <SeverityBadge severity={row.health.severity} isStuck={row.health.isStuck} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div>
                      {row.health.elapsedHours.toFixed(1)}h /{' '}
                      {row.health.slaHours != null ? `${row.health.slaHours}h` : 'N/A'}
                    </div>
                    {row.health.slaHours != null && (
                      <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full ${over ? 'bg-rose-600' : 'bg-emerald-600'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold uppercase text-slate-600">
                    {row.health.ownerOfDelay ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatUtcDate(row.lastActivityAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/manager/applications/${row.id}`}
                      className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-cyan-900 transition hover:bg-cyan-50"
                    >
                      Manage
                    </Link>
                  </td>
                </tr>
              );
            })}
            {sortedRows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                  No applications match the active filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
