import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Plus,
  Send,
  Sparkles,
  StickyNote,
  XCircle,
} from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import {
  CitationBadges,
  formatUtcDateTime,
  healthBannerClasses,
  SeverityBadge,
} from '../components/StatusPrimitives';
import { ActionRequestType, SummaryReport } from '../types/spec';

export const ManagerApplicationDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [messageBody, setMessageBody] = useState('');
  const [messageSource, setMessageSource] = useState<'manual' | 'ai_draft'>('manual');
  const [internalNote, setInternalNote] = useState('');

  const [blockerCode, setBlockerCode] = useState('CABLE_RUN_REQUIRED');
  const [blockerLabel, setBlockerLabel] = useState('External cable run required');
  const [blockerMsg, setBlockerMsg] = useState(
    'A fibre cable needs to be run from the street cabinet before activation.',
  );
  const [blockerEta, setBlockerEta] = useState('');

  const [actionType, setActionType] = useState<ActionRequestType>('document');
  const [actionTitle, setActionTitle] = useState('Upload proof of address');
  const [actionDesc, setActionDesc] = useState(
    'Please upload a utility bill or bank statement from the last 3 months.',
  );

  const [appSummary, setAppSummary] = useState<SummaryReport | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const draft = searchParams.get('draft');
    if (draft) {
      setMessageBody(draft);
      setMessageSource('ai_draft');
    }
  }, [searchParams]);

  const detailQuery = useQuery({
    queryKey: ['manager', 'application', id],
    queryFn: () => api.getManagerApplicationDetail(id),
    enabled: Boolean(id),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['manager', 'application', id] });
    void queryClient.invalidateQueries({ queryKey: ['manager', 'applications'] });
    void queryClient.invalidateQueries({ queryKey: ['manager', 'stats'] });
  };

  const transitionMut = useMutation({
    mutationFn: (toStageKey: string) => api.transitionApplication(id, toStageKey),
    onSuccess: () => {
      setFeedback('Stage transitioned cleanly.');
      setErrorMsg(null);
      refresh();
    },
    onError: (err) => setErrorMsg(err instanceof ApiClientError ? err.message : 'Transition failed.'),
  });

  const setBlockerMut = useMutation({
    mutationFn: () =>
      api.setBlocker(id, {
        code: blockerCode,
        label: blockerLabel,
        customerMessage: blockerMsg,
        estimatedResolutionAt: blockerEta ? new Date(blockerEta).toISOString() : undefined,
      }),
    onSuccess: () => {
      setFeedback('Blocker recorded on application.');
      setErrorMsg(null);
      refresh();
    },
    onError: (err) => setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to set blocker.'),
  });

  const clearBlockerMut = useMutation({
    mutationFn: () => api.clearBlocker(id),
    onSuccess: () => {
      setFeedback('Blocker cleared.');
      refresh();
    },
  });

  const actionMut = useMutation({
    mutationFn: () =>
      api.createActionRequest(id, {
        type: actionType,
        title: actionTitle,
        description: actionDesc,
        documentKey: actionType === 'document' ? 'proof_of_address' : undefined,
      }),
    onSuccess: () => {
      setFeedback('Customer action request created.');
      refresh();
    },
  });

  const reviewDocMut = useMutation({
    mutationFn: ({
      docId,
      status,
      reason,
    }: {
      docId: string;
      status: 'accepted' | 'rejected';
      reason?: string;
    }) => api.reviewDocument(docId, status, reason),
    onSuccess: () => {
      setFeedback('Document review saved.');
      refresh();
    },
  });

  const sendMessageMut = useMutation({
    mutationFn: () => api.sendCustomerMessage(id, messageBody, messageSource),
    onSuccess: () => {
      setMessageBody('');
      setMessageSource('manual');
      setFeedback('Message sent to customer.');
      refresh();
    },
  });

  const noteMut = useMutation({
    mutationFn: () => api.addInternalNote(id, internalNote),
    onSuccess: () => {
      setInternalNote('');
      setFeedback('Internal note saved (hidden from customer).');
      refresh();
    },
  });

  const summaryMut = useMutation({
    mutationFn: () => api.generateApplicationSummary(id),
    onSuccess: (rep) => {
      setAppSummary(rep);
      setErrorMsg(null);
    },
    onError: (err) =>
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Summary generation failed.'),
  });

  if (detailQuery.isLoading) {
    return <div className="h-40 animate-pulse rounded-2xl bg-white" />;
  }

  if (detailQuery.error || !detailQuery.data) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        {(detailQuery.error as Error)?.message ?? 'Unable to load case.'}
      </div>
    );
  }

  const { tracking, documents, events, messages } = detailQuery.data;
  const currentIdx = tracking.stages.findIndex((s) => s.key === tracking.currentStage.key);
  const nextStage = currentIdx >= 0 ? tracking.stages[currentIdx + 1] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/manager"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Queue
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">
                {tracking.application.applicationNumber}
              </h1>
              <SeverityBadge severity={tracking.health.severity} isStuck={tracking.health.isStuck} />
            </div>
            <p className="text-xs text-slate-500">
              Current stage: <strong>{tracking.currentStage.name}</strong> (
              {tracking.currentStage.elapsedHours.toFixed(1)}h elapsed)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={summaryMut.isPending}
            onClick={() => summaryMut.mutate()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-cyan-700 bg-cyan-50 px-3.5 py-1.5 text-sm font-semibold text-cyan-950 hover:bg-cyan-100"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {summaryMut.isPending ? 'Generating…' : 'Generate Summary'}
          </button>

          {nextStage && (
            <button
              type="button"
              disabled={transitionMut.isPending}
              onClick={() => transitionMut.mutate(nextStage.key)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-cyan-900 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-cyan-950"
            >
              Move to: {nextStage.name}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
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

      {/* Health banner */}
      <div className={`rounded-2xl border p-4 ${healthBannerClasses(tracking.health.isStuck, tracking.health.ownerOfDelay)}`}>
        <div className="font-bold">{tracking.health.title}</div>
        <p className="mt-1 text-sm">{tracking.health.explanation}</p>
        {tracking.health.reasonCodes.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tracking.health.reasonCodes.map((code) => (
              <span key={code} className="rounded bg-white/80 px-2 py-0.5 font-mono text-xs font-semibold">
                {code}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* One-click Case Summary result */}
      {appSummary && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">{appSummary.content.headline}</h2>
            <span className="text-xs font-semibold text-sky-900">
              Source: {appSummary.source} · Confidence {Math.round(appSummary.confidence * 100)}%
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-700">{appSummary.content.overview}</p>
          {appSummary.content.issues.map((iss) => (
            <div key={iss.applicationId} className="mt-3 rounded-xl border border-sky-200 bg-white p-3 text-sm">
              <div className="font-semibold text-slate-900">{iss.issue}</div>
              <div className="mt-1 text-xs text-slate-600">Recommended: {iss.recommendedAction}</div>
              <CitationBadges citations={iss.citations} />
            </div>
          ))}
          {appSummary.content.customerDrafts[0] && (
            <div className="mt-3 rounded-xl border border-sky-200 bg-white p-3">
              <div className="text-xs font-bold uppercase text-slate-500">Suggested customer draft</div>
              <p className="mt-1 text-sm text-slate-800">
                {appSummary.content.customerDrafts[0].message}
              </p>
              <button
                type="button"
                onClick={() => {
                  setMessageBody(appSummary.content.customerDrafts[0].message);
                  setMessageSource('ai_draft');
                }}
                className="mt-2 rounded-lg bg-cyan-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Use draft
              </button>
            </div>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Send message to customer */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Send Customer Message</h2>
          <p className="text-xs text-slate-500">
            Source tag: <strong>{messageSource}</strong> (nothing is sent without clicking Send).
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!messageBody.trim()) return;
              sendMessageMut.mutate();
            }}
            className="mt-3 space-y-3"
          >
            <textarea
              aria-label="Message to customer"
              rows={3}
              value={messageBody}
              onChange={(e) => {
                setMessageBody(e.target.value);
                if (messageSource === 'ai_draft' && !e.target.value) setMessageSource('manual');
              }}
              placeholder="Write a clear, helpful status update…"
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
            <button
              type="submit"
              disabled={sendMessageMut.isPending}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-cyan-900 px-4 py-2 text-sm font-semibold text-white"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Send Message
            </button>
          </form>

          {messages.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3">
              {messages.map((m) => (
                <li key={m.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                  <div className="flex justify-between font-semibold text-slate-600">
                    <span>Sent ({m.source})</span>
                    <span>{formatUtcDateTime(m.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-slate-900">{m.body}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Blocker controls */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Blocker Management</h2>
            {tracking.blocker && (
              <button
                type="button"
                onClick={() => clearBlockerMut.mutate()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                Clear blocker
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setBlockerMut.mutate();
            }}
            className="mt-3 space-y-2.5 text-sm"
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                aria-label="Blocker code"
                value={blockerCode}
                onChange={(e) => setBlockerCode(e.target.value)}
                placeholder="Blocker code"
                className="min-h-10 rounded-lg border border-slate-300 px-3"
              />
              <input
                aria-label="Blocker label"
                value={blockerLabel}
                onChange={(e) => setBlockerLabel(e.target.value)}
                placeholder="Label"
                className="min-h-10 rounded-lg border border-slate-300 px-3"
              />
            </div>
            <input
              aria-label="Customer-visible blocker message"
              value={blockerMsg}
              onChange={(e) => setBlockerMsg(e.target.value)}
              placeholder="Plain-language customer explanation"
              className="min-h-10 w-full rounded-lg border border-slate-300 px-3"
            />
            <div>
              <label htmlFor="blocker-eta" className="mb-1 block text-xs font-semibold text-slate-600">
                Estimated resolution date (optional override)
              </label>
              <input
                id="blocker-eta"
                type="datetime-local"
                value={blockerEta}
                onChange={(e) => setBlockerEta(e.target.value)}
                className="min-h-10 w-full rounded-lg border border-slate-300 px-3"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100"
            >
              Set Active Blocker
            </button>
          </form>
        </section>

        {/* Request action & Review documents */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Action Requests &amp; Document Review</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              actionMut.mutate();
            }}
            className="mt-3 space-y-2 border-b border-slate-100 pb-4 text-sm"
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                aria-label="Action type"
                value={actionType}
                onChange={(e) => setActionType(e.target.value as ActionRequestType)}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5"
              >
                <option value="document">document</option>
                <option value="information">information</option>
                <option value="appointment">appointment</option>
                <option value="other">other</option>
              </select>
              <input
                aria-label="Action title"
                value={actionTitle}
                onChange={(e) => setActionTitle(e.target.value)}
                className="min-h-10 rounded-lg border border-slate-300 px-3"
              />
            </div>
            <input
              aria-label="Action description"
              value={actionDesc}
              onChange={(e) => setActionDesc(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-slate-300 px-3"
            />
            <button
              type="submit"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Request Customer Action
            </button>
          </form>

          <h3 className="mt-4 text-sm font-bold text-slate-800">Uploaded Documents ({documents.length})</h3>
          {documents.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No documents uploaded yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {documents.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                >
                  <div>
                    <strong className="text-slate-900">{d.originalName}</strong>
                    <div className="text-slate-500">
                      Key: {d.documentKey} · Status: <strong className="uppercase">{d.status}</strong>
                    </div>
                  </div>
                  {d.status === 'uploaded' && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => reviewDocMut.mutate({ docId: d.id, status: 'accepted' })}
                        className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          reviewDocMut.mutate({
                            docId: d.id,
                            status: 'rejected',
                            reason: 'Document unclear or expired',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded bg-rose-700 px-2.5 py-1 font-semibold text-white"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Internal notes & full events */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Internal Notes &amp; Event Log</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!internalNote.trim()) return;
              noteMut.mutate();
            }}
            className="mt-3 flex gap-2"
          >
            <input
              aria-label="Internal note"
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="Internal note (never visible to customer)…"
              className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 text-sm"
            />
            <button
              type="submit"
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800"
            >
              <StickyNote className="h-3.5 w-3.5" aria-hidden="true" /> Add Note
            </button>
          </form>

          <ul className="mt-4 space-y-2">
            {events.map((ev) => (
              <li
                key={ev.id}
                className={`rounded-lg border p-2.5 text-xs ${
                  ev.visibleToCustomer === false
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex justify-between font-semibold">
                  <span>{ev.title}</span>
                  <span className="text-slate-500">{formatUtcDateTime(ev.createdAt)}</span>
                </div>
                {ev.description && <p className="mt-0.5 text-slate-700">{ev.description}</p>}
                {ev.internalNote && (
                  <p className="mt-0.5 font-medium text-amber-900">
                    Internal note: {ev.internalNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
};
