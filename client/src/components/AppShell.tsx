import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Briefcase,
  FileText,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, apiMode, toggleApiMode } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [bellOpen, setBellOpen] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: () => api.getNotifications(),
    enabled: user?.role === 'customer',
    refetchInterval: 30000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleLogout = async () => {
    await logout();
    queryClient.clear();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
      isActive
        ? 'bg-white text-slate-900 shadow-sm'
        : 'text-slate-200 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <header className="border-b border-slate-800 bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to={
                user?.role === 'admin'
                  ? '/admin/policies'
                  : user?.role === 'manager'
                    ? '/manager'
                    : '/dashboard'
              }
              className="flex items-center gap-2.5 text-white no-underline"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-400/30 bg-cyan-500/20 text-cyan-300">
                <Radio className="h-5 w-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-base font-bold tracking-tight">NorthLink Broadband</span>
                <span className="block text-xs text-slate-300">
                  Policy-Driven Application Tracking
                </span>
              </span>
            </Link>
          </div>

          {user && (
            <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1.5">
              {user.role === 'customer' && (
                <>
                  <NavLink to="/dashboard" className={navLinkClass}>
                    <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                    My Applications
                  </NavLink>
                  <NavLink to="/applications/new" className={navLinkClass}>
                    <PlusCircle className="h-4 w-4" aria-hidden="true" />
                    New Application
                  </NavLink>
                </>
              )}

              {(user.role === 'manager' || user.role === 'admin') && (
                <>
                  <NavLink to="/manager" end className={navLinkClass}>
                    <Briefcase className="h-4 w-4" aria-hidden="true" />
                    Cases
                  </NavLink>
                  <NavLink to="/manager/summaries" className={navLinkClass}>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    AI Summaries
                  </NavLink>
                </>
              )}

              {user.role === 'admin' && (
                <>
                  <NavLink to="/admin/policies" className={navLinkClass}>
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    Policies
                  </NavLink>
                  <NavLink to="/admin/users" className={navLinkClass}>
                    <Users className="h-4 w-4" aria-hidden="true" />
                    Users &amp; Audit
                  </NavLink>
                </>
              )}
            </nav>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleApiMode(apiMode === 'mock' ? 'live' : 'mock')}
              title="Switch between live Node API (port 5000) and spec-compliant mock fixtures"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-slate-100 hover:bg-white/20"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              {apiMode === 'mock' ? 'Fixture Mock Mode' : 'Live API Mode'}
            </button>

            {user?.role === 'customer' && (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  aria-expanded={bellOpen}
                  onClick={() => setBellOpen((v) => !v)}
                  className="relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/20 bg-white/10 p-2 text-white hover:bg-white/20"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {(notificationsQuery.data?.unreadCount ?? 0) > 0 && (
                    <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-950">
                      {notificationsQuery.data?.unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 z-30 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl">
                    <div className="mb-2 flex items-center justify-between">
                      <strong className="text-sm">Notifications</strong>
                      <button
                        type="button"
                        onClick={() => setBellOpen(false)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        Close
                      </button>
                    </div>
                    <ul className="space-y-2">
                      {(notificationsQuery.data?.items ?? []).length === 0 && (
                        <li className="text-xs text-slate-500">No notifications yet.</li>
                      )}
                      {(notificationsQuery.data?.items ?? []).map((n) => (
                        <li
                          key={n.id}
                          className={`rounded-lg border p-2.5 text-xs ${
                            n.readAt ? 'border-slate-200 bg-slate-50' : 'border-amber-200 bg-amber-50'
                          }`}
                        >
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <p className="mt-0.5 text-slate-600">{n.body}</p>
                          <div className="mt-2 flex items-center justify-between">
                            <Link
                              to={`/applications/${n.applicationId}`}
                              onClick={() => setBellOpen(false)}
                              className="font-semibold text-cyan-800 hover:underline"
                            >
                              Open case
                            </Link>
                            {!n.readAt && (
                              <button
                                type="button"
                                onClick={() => markReadMutation.mutate(n.id)}
                                className="font-semibold text-slate-600 hover:text-slate-900"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {user && (
              <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs">
                <span className="font-semibold">{user.name}</span>
                <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 font-bold uppercase text-cyan-200">
                  {user.role}
                </span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  aria-label="Sign out"
                  className="ml-1 inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-200 hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        Synthetic provider data only. Deterministic backend rules decide stuck health, SLAs, ETAs,
        and transitions; RAG AI only explains grounded facts and cites uploaded policy chunks.
      </footer>
    </div>
  );
};
