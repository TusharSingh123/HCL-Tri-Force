import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import { formatUtcDateTime } from '../components/StatusPrimitives';

export const AdminUsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Password123!');
  const [role, setRole] = useState<'manager' | 'admin'>('manager');
  const [error, setError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => api.listUsers(),
  });

  const auditQuery = useQuery({
    queryKey: ['admin', 'auditLogs'],
    queryFn: () => api.listAuditLogs(),
  });

  const createMut = useMutation({
    mutationFn: () => api.createUser({ name, email, password, role }),
    onSuccess: () => {
      setName('');
      setEmail('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Unable to add user.'),
  });

  const toggleActiveMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateUser(id, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Users &amp; Audit Logs</h1>
        <p className="text-sm text-slate-600">
          Create manager/admin accounts, manage activation status, and review audit history.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-base font-bold text-slate-900">Create Manager or Admin</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <input
            aria-label="Name"
            required
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
          />
          <input
            aria-label="Email"
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
          />
          <input
            aria-label="Temporary password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
          />
          <select
            aria-label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value as 'manager' | 'admin')}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="manager">manager</option>
            <option value="admin">admin</option>
          </select>
        </div>

        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-cyan-900 px-4 py-2 text-sm font-semibold text-white"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Create Staff User
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(usersQuery.data ?? []).map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                <td className="px-4 py-3 text-slate-600">{u.email}</td>
                <td className="px-4 py-3">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold uppercase">
                    {u.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs">
                  {u.isActive ? 'Active' : 'Disabled'}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleActiveMut.mutate({ id: u.id, isActive: !u.isActive })}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {u.isActive ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-base font-bold text-slate-900">Recent Audit Logs</h2>
        <ul className="space-y-2 text-xs">
          {(auditQuery.data ?? []).map((log) => (
            <li
              key={log.id}
              className="flex flex-wrap items-center justify-between rounded-lg bg-slate-50 p-2.5"
            >
              <span>
                <strong className="font-mono text-cyan-900">{log.action}</strong> on{' '}
                {log.targetType} ({log.targetId}) by {log.actorRole}
              </span>
              <span className="text-slate-500">{formatUtcDateTime(log.createdAt)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
