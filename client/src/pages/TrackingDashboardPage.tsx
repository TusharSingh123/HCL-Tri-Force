import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  FileUp,
  HelpCircle,
  MessageSquare,
  PhoneCall,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import {
  CitationBadges,
  formatUtcDate,
  formatUtcDateTime,
  healthBannerClasses,
  SeverityBadge,
} from '../components/StatusPrimitives';
import { ActionRequest, TrackingStage } from '../types/spec';

const ALLOWED_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const ALLOWED_DOC_EXT = /\.(pdf|jpe?g|png)$/i;

const QUICK_CHAT_PROMPTS = [
  'Why is my application taking so long?',
  'What documents are accepted?',
  'Will I get compensation?',
];

export const TrackingDashboardPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const [inspectedStage, setInspectedStage] = useState<TrackingStage | null>(null);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<ActionRequest | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [expandedCitation, setExpandedCitation] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);

  const trackingQuery = useQuery({
    queryKey: ['tracking', id],
    queryFn: () => api.getTracking(id),
    enabled: Boolean(id),
    refetchInterval: 30000,
  });

  const eventsQuery = useQuery({
    queryKey: ['customerEvents', id],
    queryFn: () => api.getCustomerEvents(id),
    enabled: Boolean(id) && showAllEvents,
  });

  const chatQuery = useQuery({
    queryKey: ['chat', id],
    queryFn: () => api.getChatHistory(id),
    enabled: Boolean(id),
  });

  const publicConfigQuery = useQuery({
    queryKey: ['publicConfig'],
    queryFn: () => api.getPublicConfig(),
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile || !uploadTarget) throw new Error('Select a file first.');
      return api.uploadDocument(
        id,
        selectedFile,
        uploadTarget.documentKey ?? 'supporting_document',
        uploadTarget.id,
      );
    },
    onSuccess: () => {
      setUploadTarget(null);
      setSelectedFile(null);
      setUploadError(null);
      void queryClient.invalidateQueries({ queryKey: ['tracking', id] });
      void queryClient.invalidateQueries({ queryKey: ['customerEvents', id] });
    },
    onError: (err) => {
      setUploadError(err instanceof ApiClientError ? err.message : 'Upload failed.');
    },
  });

  const askMutation = useMutation({
    mutationFn: (q: string) => api.askChat(id, q),
    onSuccess: () => {
      setQuestion('');
      setChatError(null);
      void queryClient.invalidateQueries({ queryKey: ['chat', id] });
    },
    onError: (err) => {
      setChatError(err instanceof ApiClientError ? err.message : 'Unable to send question.');
    },
  });

  const maxUploadMb = publicConfigQuery.data?.maxUploadMb ?? 5;

  const handleFileChange = (file: File | null) => {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const validType = ALLOWED_DOC_TYPES.includes(file.type) || ALLOWED_DOC_EXT.test(file.name);
    if (!validType) {
      setUploadError('Unsupported file type. Please upload PDF, JPG, or PNG.');
      setSelectedFile(null);
      return;
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      setUploadError(`File exceeds the ${maxUploadMb} MB upload limit.`);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  if (trackingQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-white p-6" />
        <div className="h-44 animate-pulse rounded-2xl bg-white p-6" />
      </div>
    );
  }

  if (trackingQuery.error || !trackingQuery.data) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <h1 className="text-lg font-bold">Application unavailable</h1>
        <p className="mt-1 text-sm">
          {(trackingQuery.error as Error)?.message ?? 'Could not load tracking information.'}
        </p>
        <Link to="/dashboard" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to applications
        </Link>
      </div>
    );
  }

  const t = trackingQuery.data;
  const visibleEvents = showAllEvents ? (eventsQuery.data ?? t.recentEvents) : t.recentEvents;
  const activeStageInfo =
    inspectedStage ?? t.stages.find((s) => s.status === 'current') ?? t.stages[0];

  const slaRatio =
    t.currentStage.expectedDurationHours && t.currentStage.expectedDurationHours > 0
      ? Math.min(100, Math.round((t.currentStage.elapsedHours / t.currentStage.expectedDurationHours) * 100))
      : 0;
  const slaOver =
    t.currentStage.expectedDurationHours != null &&
    t.currentStage.elapsedHours > t.currentStage.expectedDurationHours;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{t.application.applicationNumber}</h1>
              <SeverityBadge severity={t.health.severity} isStuck={t.health.isStuck} />
            </div>
            <p className="text-xs text-slate-500">
              Submitted {formatUtcDate(t.application.submittedAt)} · Overall progress{' '}
              <strong>{t.progress.percent}%</strong> ({t.progress.currentStageOrder} of{' '}
              {t.progress.totalStages} stages)
            </p>
          </div>
        </div>

        <div className="w-full max-w-xs">
          <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-500">
            <span>Track completion</span>
            <span>{t.progress.percent}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-800 to-teal-500 transition-all duration-500"
              style={{ width: `${t.progress.percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Block 1: Status banner + Block 8: Source chip */}
      <section
        aria-label="Application health status"
        className={`rounded-2xl border p-5 shadow-sm transition ${healthBannerClasses(
          t.health.isStuck,
          t.health.ownerOfDelay,
        )}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {t.health.isStuck ? (
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <h2 className="text-lg font-bold">{t.health.title}</h2>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed">{t.health.explanation}</p>
          </div>
          {t.health.isStuck && t.health.ownerOfDelay && (
            <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold uppercase tracking-wide shadow-sm">
              Delay owner: {t.health.ownerOfDelay}
            </span>
          )}
        </div>
        <CitationBadges citations={t.explanationMeta.citations} />
        {t.explanationMeta.citations.length > 0 && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() =>
                setExpandedCitation((prev) => (prev === 'banner' ? null : 'banner'))
              }
              className="text-xs font-semibold underline opacity-85 hover:opacity-100"
            >
              {expandedCitation === 'banner' ? 'Hide policy excerpt' : 'Inspect policy excerpt'}
            </button>
            {expandedCitation === 'banner' && (
              <blockquote className="mt-2 rounded-lg border border-current/20 bg-white/70 p-2.5 text-xs italic">
                “{t.explanationMeta.citations[0].snippet}”
              </blockquote>
            )}
          </div>
        )}
      </section>

      {/* Block 2: Interactive Stage timeline */}
      <section aria-label="Stage timeline" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Onboarding Track</h2>
            <p className="text-xs text-slate-500">Click any stage to inspect SLA &amp; details</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Step {t.progress.currentStageOrder} / {t.progress.totalStages}
          </span>
        </div>

        <ol className="grid gap-3 md:grid-cols-5">
          {t.stages.map((s) => {
            const isDone = s.status === 'completed';
            const isCurrent = s.status === 'current';
            const isInspected = activeStageInfo?.key === s.key;
            return (
              <li
                key={s.key}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <button
                  type="button"
                  onClick={() => setInspectedStage(s)}
                  className={`flex h-full w-full flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                    isDone
                      ? 'border-emerald-200 bg-emerald-50/80 hover:border-emerald-400'
                      : isCurrent
                        ? 'border-cyan-700 bg-cyan-50 ring-2 ring-cyan-700/20'
                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300'
                  } ${isInspected ? 'shadow-md' : ''}`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                          isDone
                            ? 'bg-emerald-600 text-white'
                            : isCurrent
                              ? 'stage-pulse bg-cyan-800 text-white'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : s.order}
                      </span>
                      <strong className="text-sm text-slate-900">{s.name}</strong>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">{s.description}</p>
                  </div>

                  <div className="mt-3 space-y-0.5 border-t border-black/5 pt-2 text-[11px] text-slate-500">
                    {s.expectedDurationHours != null && (
                      <div>Expected: up to {s.expectedDurationHours} hours</div>
                    )}
                    {s.enteredAt && <div>Entered: {formatUtcDate(s.enteredAt)}</div>}
                    {s.completedAt && <div>Completed: {formatUtcDate(s.completedAt)}</div>}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>

        {activeStageInfo && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            <span>
              <strong>Selected stage: {activeStageInfo.name}</strong> — {activeStageInfo.description}
            </span>
            <span className="font-semibold uppercase text-cyan-900">
              {activeStageInfo.status}
            </span>
          </div>
        )}
      </section>

      {/* Block 3: Time card + Block 4: Next step card */}
      <div className="grid gap-6 md:grid-cols-2">
        <section aria-label="Estimated timeline" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-900">
              <Clock className="h-5 w-5 text-cyan-800" aria-hidden="true" />
              <h2 className="text-base font-bold">How long until it moves?</h2>
            </div>
            {slaOver && (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                SLA Exceeded
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <span className="block text-xs font-semibold text-slate-500">Elapsed in stage</span>
              <strong className="mt-0.5 block text-lg font-bold text-slate-900">
                {t.currentStage.elapsedHours.toFixed(1)} hrs
              </strong>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <span className="block text-xs font-semibold text-slate-500">Expected duration</span>
              <strong className="mt-0.5 block text-lg font-bold text-slate-900">
                {t.currentStage.expectedDurationHours != null
                  ? `${t.currentStage.expectedDurationHours} hrs`
                  : 'Not stated'}
              </strong>
            </div>
          </div>

          {t.currentStage.expectedDurationHours != null && (
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-500">
                <span>Stage SLA usage</span>
                <span>{slaRatio}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    slaOver ? 'bg-rose-600' : slaRatio > 80 ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                  style={{ width: `${slaRatio}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
            <div className="font-semibold text-slate-900">{t.eta.displayText}</div>
            {t.eta.stageCompletion && (
              <div className="mt-1 text-xs text-slate-600">
                Stage completion ETA: {formatUtcDate(t.eta.stageCompletion)}
              </div>
            )}
            {t.eta.activation && (
              <div className="text-xs text-slate-600">
                Estimated activation: {formatUtcDate(t.eta.activation)}
              </div>
            )}
          </div>
        </section>

        <section aria-label="Next step" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">What do I do next?</h2>
          <div className="mt-3 rounded-xl border border-cyan-200 bg-gradient-to-br from-cyan-50 to-white p-4">
            <div className="font-bold text-slate-900">{t.nextStep.title}</div>
            <p className="mt-1 text-sm text-slate-700">{t.nextStep.description}</p>
            {t.nextStep.isActionRequiredFromCustomer && t.nextStep.actionRequestId && (
              <button
                type="button"
                onClick={() => {
                  const act = t.openActions.find((a) => a.id === t.nextStep.actionRequestId) ?? {
                    id: t.nextStep.actionRequestId!,
                    type: 'document',
                    title: t.nextStep.title,
                    description: t.nextStep.description,
                    documentKey: 'proof_of_address',
                    status: 'open',
                    dueAt: new Date().toISOString(),
                  };
                  setUploadTarget(act);
                  setUploadError(null);
                  setSelectedFile(null);
                }}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-950"
              >
                <FileUp className="h-4 w-4" aria-hidden="true" />
                Upload Document
              </button>
            )}
          </div>

          {/* Block 5: Open actions list */}
          <h3 className="mt-5 text-sm font-bold text-slate-800">Open Actions</h3>
          {t.openActions.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No open actions required from you.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {t.openActions.map((act) => (
                <li
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{act.title}</div>
                    <div className="text-xs text-slate-600">
                      Due {formatUtcDate(act.dueAt)} · Status:{' '}
                      <strong className="uppercase">{act.status}</strong>
                    </div>
                  </div>
                  {act.type === 'document' && act.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadTarget(act);
                        setUploadError(null);
                        setSelectedFile(null);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
                    >
                      Upload
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Interactive Drag & Drop Upload Modal */}
      {uploadTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-dialog-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 id="upload-dialog-title" className="text-base font-bold text-slate-900">
                Upload: {uploadTarget.title}
              </h3>
              <button
                type="button"
                aria-label="Cancel upload"
                onClick={() => setUploadTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Accepted formats: PDF, JPG, PNG (max {maxUploadMb} MB).
            </p>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileChange(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`mt-4 rounded-xl border-2 border-dashed p-5 text-center transition ${
                dragActive ? 'border-cyan-700 bg-cyan-50' : 'border-slate-300 bg-slate-50'
              }`}
            >
              <Upload className="mx-auto h-7 w-7 text-cyan-800" aria-hidden="true" />
              <p className="mt-2 text-xs font-medium text-slate-700">
                Drag and drop your file here, or browse below
              </p>
              <label htmlFor="doc-file-input" className="visually-hidden">
                Choose file
              </label>
              <input
                id="doc-file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                className="mt-3 block w-full text-xs text-slate-600"
              />
            </div>

            {selectedFile && (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                Ready: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </div>
            )}

            {uploadError && (
              <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">
                {uploadError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedFile || uploadMutation.isPending}
                onClick={() => uploadMutation.mutate()}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-cyan-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <FileUp className="h-4 w-4" aria-hidden="true" />
                {uploadMutation.isPending ? 'Uploading…' : 'Confirm Upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Block 6: Activity history + Block 7: Ask a question chat */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Activity history" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Activity History</h2>
            <button
              type="button"
              onClick={() => setShowAllEvents((v) => !v)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-50"
            >
              {showAllEvents ? 'Show recent' : 'View all'}
            </button>
          </div>

          <ul className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
            {visibleEvents.map((ev) => (
              <li
                key={ev.id}
                className="relative rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] top-4 h-2.5 w-2.5 rounded-full bg-cyan-800 ring-4 ring-white"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-slate-900">{ev.title}</strong>
                  <span className="text-xs text-slate-500">{formatUtcDateTime(ev.createdAt)}</span>
                </div>
                {ev.description && <p className="mt-1 text-xs text-slate-600">{ev.description}</p>}
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Ask a question" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-cyan-800" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">Ask a Question</h2>
            </div>
            <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-900">
              Policy-grounded RAG
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {QUICK_CHAT_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => askMutation.mutate(p)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-cyan-700/40 hover:bg-cyan-50"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!question.trim()) return;
              askMutation.mutate(question.trim());
            }}
            className="mt-3 space-y-2.5"
          >
            <label htmlFor="chat-question" className="visually-hidden">
              Ask a question about your application
            </label>
            <div className="flex gap-2">
              <input
                id="chat-question"
                type="text"
                maxLength={500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask why it's delayed, what docs are needed…"
                className="min-h-12 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={askMutation.isPending}
                className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-cyan-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-950 disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Ask
              </button>
            </div>
          </form>

          {chatError && (
            <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">
              {chatError}
            </p>
          )}

          <div className="mt-4 space-y-3" aria-live="polite">
            {askMutation.isPending && (
              <div className="animate-pulse rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                Checking your case record and policy documents…
              </div>
            )}

            {(chatQuery.data ?? []).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl border p-3.5 text-sm ${
                  msg.role === 'user'
                    ? 'ml-6 border-slate-200 bg-slate-100'
                    : msg.escalated
                      ? 'border-amber-300 bg-amber-50'
                      : 'border-slate-200 bg-white shadow-xs'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    {msg.role === 'user' ? (
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <HelpCircle className="h-3.5 w-3.5 text-cyan-800" aria-hidden="true" />
                    )}
                    {msg.role === 'user' ? 'You' : 'Onboarding Assistant'}
                  </span>
                  {msg.role === 'assistant' && !msg.escalated && (
                    <span className="text-[11px] font-medium text-slate-400">
                      Confidence {Math.round(msg.confidence * 100)}%
                    </span>
                  )}
                </div>

                <p className="text-slate-900">{msg.content}</p>
                <CitationBadges citations={msg.citations} />

                {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.suggestedFollowUps.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => askMutation.mutate(f)}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}

                {msg.escalated && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-white p-3 text-xs text-slate-800">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <PhoneCall className="h-4 w-4" aria-hidden="true" />
                      Contact Support
                    </div>
                    <p className="mt-1">
                      Email:{' '}
                      <strong>{publicConfigQuery.data?.supportEmail ?? 'support@example.com'}</strong>{' '}
                      · Phone:{' '}
                      <strong>{publicConfigQuery.data?.supportPhone ?? '000-000-0000'}</strong> (
                      {publicConfigQuery.data?.supportHours ?? 'Mon-Fri 9:00-18:00'})
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
