import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FileText, Trash2, UploadCloud } from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import { formatUtcDateTime } from '../components/StatusPrimitives';
import { PolicyCategory } from '../types/spec';

const ALLOWED_POLICY_EXT = /\.(pdf|docx|txt|md)$/i;

export const AdminPoliciesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<PolicyCategory>('onboarding');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const policiesQuery = useQuery({
    queryKey: ['admin', 'policies'],
    queryFn: () => api.listPolicies(),
  });

  const workflowsQuery = useQuery({
    queryKey: ['admin', 'workflows'],
    queryFn: () => api.listWorkflows(),
  });

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!file || !title.trim()) throw new Error('Title and policy file are required.');
      return api.uploadPolicy(file, title.trim(), category, description.trim() || undefined);
    },
    onSuccess: () => {
      setTitle('');
      setDescription('');
      setFile(null);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'policies'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflows'] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : (err as Error).message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deletePolicy(id),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'policies'] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : 'Delete failed.'),
  });

  const handleFileSelect = (chosen: File | null) => {
    setError(null);
    if (!chosen) {
      setFile(null);
      return;
    }
    if (!ALLOWED_POLICY_EXT.test(chosen.name)) {
      setError('Unsupported file type. Upload PDF, DOCX, TXT, or MD.');
      setFile(null);
      return;
    }
    if (chosen.size > 10 * 1024 * 1024) {
      setError('Policy file exceeds 10 MB limit.');
      setFile(null);
      return;
    }
    setFile(chosen);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Policy Documents &amp; Workflows</h1>
        <p className="text-sm text-slate-600">
          Upload company policies. Onboarding policies automatically trigger RAG workflow
          generation for human review before publishing.
        </p>
      </div>

      {/* Upload policy form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          uploadMut.mutate();
        }}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-base font-bold text-slate-900">Upload Policy Document</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="pol-title" className="mb-1 block text-xs font-semibold text-slate-700">
              Policy title
            </label>
            <input
              id="pol-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Residential Onboarding Policy"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pol-cat" className="mb-1 block text-xs font-semibold text-slate-700">
              Category
            </label>
            <select
              id="pol-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as PolicyCategory)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="onboarding">onboarding (generates workflow)</option>
              <option value="installation">installation</option>
              <option value="billing">billing</option>
              <option value="faq">faq</option>
              <option value="other">other</option>
            </select>
          </div>

          <div>
            <label htmlFor="pol-file" className="mb-1 block text-xs font-semibold text-slate-700">
              File (PDF/DOCX/TXT/MD ≤ 10 MB)
            </label>
            <input
              id="pol-file"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
              className="block w-full text-xs"
            />
          </div>
        </div>

        <div className="mt-3">
          <label htmlFor="pol-desc" className="mb-1 block text-xs font-semibold text-slate-700">
            Description (optional)
          </label>
          <input
            id="pol-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
          />
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!file || uploadMut.isPending}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-cyan-900 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-950 disabled:opacity-50"
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          {uploadMut.isPending ? 'Uploading…' : 'Upload & Ingest Policy'}
        </button>
      </form>

      {/* Policies table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-base font-bold text-slate-900">Uploaded Policies</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Title</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Version</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Uploaded</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(policiesQuery.data ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-3 font-semibold text-slate-900">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-cyan-800" aria-hidden="true" />
                      {p.title}
                    </div>
                    <div className="text-xs font-normal text-slate-500">{p.file.originalName}</div>
                  </td>
                  <td className="px-3 py-3 text-xs uppercase text-slate-600">{p.category}</td>
                  <td className="px-3 py-3 text-xs">v{p.version}</td>
                  <td className="px-3 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                      {p.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-500">
                    {formatUtcDateTime(p.createdAt)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        to={`/admin/policies/${p.id}`}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-cyan-900 hover:bg-slate-100"
                      >
                        Inspect
                      </Link>
                      {p.workflowId && (
                        <Link
                          to={`/admin/workflows/${p.workflowId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-900 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Workflow <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${p.title}`}
                        onClick={() => deleteMut.mutate(p.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Workflows list */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-base font-bold text-slate-900">Generated Workflows</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {(workflowsQuery.data ?? []).map((w) => (
            <div
              key={w.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div>
                <div className="font-bold text-slate-900">
                  {w.name} <span className="text-xs text-slate-500">v{w.version}</span>
                </div>
                <div className="text-xs text-slate-600">
                  Status: <strong className="uppercase">{w.status}</strong> · {w.stages.length} stages
                </div>
              </div>
              <Link
                to={`/admin/workflows/${w.id}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-cyan-900 hover:bg-slate-100"
              >
                {w.status === 'draft' ? 'Review & Publish' : 'View'}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
