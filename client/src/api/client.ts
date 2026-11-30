import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  ActionRequest,
  ActionRequestType,
  ApiErrorEnvelope,
  ApiSuccess,
  ApplicantDetails,
  ApplicationDocument,
  ApplicationEvent,
  ApplicationSummary,
  AuditLogEntry,
  AuthPayload,
  ChatMessage,
  CustomerMessage,
  ErrorCode,
  ManagerApplicationRow,
  ManagerDashboardStats,
  NotificationItem,
  PaginationMeta,
  Policy,
  PolicyCategory,
  PublicConfig,
  SummaryReport,
  TrackingData,
  User,
  UserRole,
  Workflow,
  WorkflowStage,
} from '../types/spec';
import {
  buildManagerRow,
  computeStats,
  MockAppRecord,
  SEED_APPLICATIONS,
  SEED_AUDIT_LOGS,
  SEED_NOTIFICATIONS,
  SEED_POLICIES,
  SEED_PUBLIC_CONFIG,
  SEED_SUMMARIES,
  SEED_USERS,
  SEED_WORKFLOWS,
  toApplicationSummary,
} from './mockFixtures';

export class ApiClientError extends Error {
  code: ErrorCode;
  status: number;
  details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    status = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const STORAGE_KEYS = {
  accessToken: 'apptrack_access_token',
  refreshToken: 'apptrack_refresh_token',
  user: 'apptrack_user',
  mockOverride: 'apptrack_use_mock',
};

export function getApiMode(): 'mock' | 'live' {
  const override = localStorage.getItem(STORAGE_KEYS.mockOverride);
  if (override === 'true') return 'mock';
  if (override === 'false') return 'live';
  if (import.meta.env.VITE_USE_MOCK === 'false') return 'live';
  return 'mock';
}

export function setApiModeOverride(mode: 'mock' | 'live' | null): void {
  if (mode === null) {
    localStorage.removeItem(STORAGE_KEYS.mockOverride);
  } else {
    localStorage.setItem(STORAGE_KEYS.mockOverride, mode === 'mock' ? 'true' : 'false');
  }
}

export function getStoredAuth(): {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
} {
  try {
    const rawUser = localStorage.getItem(STORAGE_KEYS.user);
    return {
      user: rawUser ? (JSON.parse(rawUser) as User) : null,
      accessToken: localStorage.getItem(STORAGE_KEYS.accessToken),
      refreshToken: localStorage.getItem(STORAGE_KEYS.refreshToken),
    };
  } catch {
    return { user: null, accessToken: null, refreshToken: null };
  }
}

export function saveStoredAuth(payload: AuthPayload): void {
  localStorage.setItem(STORAGE_KEYS.accessToken, payload.accessToken);
  localStorage.setItem(STORAGE_KEYS.refreshToken, payload.refreshToken);
  localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(payload.user));
}

export function clearStoredAuth(): void {
  localStorage.removeItem(STORAGE_KEYS.accessToken);
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
  localStorage.removeItem(STORAGE_KEYS.user);
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1'
).replace(/\/$/, '');

export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(STORAGE_KEYS.accessToken);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorEnvelope>) => {
    const original = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined;

    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
      if (refreshToken) {
        if (!refreshPromise) {
          refreshPromise = axios
            .post<ApiSuccess<{ accessToken: string; refreshToken: string }>>(
              `${API_BASE_URL}/auth/refresh`,
              { refreshToken },
            )
            .then((res) => {
              const { accessToken, refreshToken: nextRefresh } = res.data.data;
              localStorage.setItem(STORAGE_KEYS.accessToken, accessToken);
              localStorage.setItem(STORAGE_KEYS.refreshToken, nextRefresh);
              return accessToken;
            })
            .catch(() => {
              clearStoredAuth();
              return null;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const newToken = await refreshPromise;
        if (newToken) {
          original.headers.Authorization = `Bearer ${newToken}`;
          return http(original);
        }
      }
    }

    const apiErr = error.response?.data?.error;
    if (apiErr) {
      throw new ApiClientError(
        apiErr.code,
        apiErr.message,
        error.response?.status ?? 500,
        apiErr.details,
      );
    }
    throw new ApiClientError(
      'INTERNAL_ERROR',
      error.message || 'Network or server error',
      error.response?.status ?? 500,
    );
  },
);

// ---------------------------------------------------------------------------
// Spec-compliant Mock Engine (matches PROJECT_SPEC.md sections 4, 5, 6, 8)
// ---------------------------------------------------------------------------
class MockBackendEngine {
  private users = structuredClone(SEED_USERS);
  private policies = structuredClone(SEED_POLICIES);
  private workflows = structuredClone(SEED_WORKFLOWS);
  private applications: MockAppRecord[] = structuredClone(SEED_APPLICATIONS);
  private notifications = structuredClone(SEED_NOTIFICATIONS);
  private summaries = structuredClone(SEED_SUMMARIES);
  private auditLogs = structuredClone(SEED_AUDIT_LOGS);

  private currentUser(): User {
    const stored = getStoredAuth().user;
    if (!stored) throw new ApiClientError('UNAUTHENTICATED', 'Authentication required.', 401);
    return stored;
  }

  private requireRole(roles: UserRole[]): User {
    const user = this.currentUser();
    if (!roles.includes(user.role)) {
      throw new ApiClientError('FORBIDDEN', 'You do not have permission for this action.', 403);
    }
    return user;
  }

  private findAppForCustomer(id: string, user: User): MockAppRecord {
    const rec = this.applications.find((a) => a.tracking.application.id === id);
    if (!rec || (user.role === 'customer' && rec.customerId !== user.id)) {
      throw new ApiClientError('NOT_FOUND', 'Application not found.', 404);
    }
    return rec;
  }

  private findAppForManager(id: string): MockAppRecord {
    const rec = this.applications.find((a) => a.tracking.application.id === id);
    if (!rec) throw new ApiClientError('NOT_FOUND', 'Application not found.', 404);
    return rec;
  }

  async login(email: string, password: string): Promise<AuthPayload> {
    const match = this.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password,
    );
    if (!match) {
      throw new ApiClientError('UNAUTHENTICATED', 'Invalid email or password.', 401);
    }
    if (!match.isActive) {
      throw new ApiClientError('FORBIDDEN', 'Account is deactivated.', 403);
    }
    const { password: _pw, ...user } = match;
    return {
      user,
      accessToken: `mock-access-${user.id}`,
      refreshToken: `mock-refresh-${user.id}`,
    };
  }

  async register(body: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }): Promise<AuthPayload> {
    if (this.users.some((u) => u.email.toLowerCase() === body.email.trim().toLowerCase())) {
      throw new ApiClientError('VALIDATION_ERROR', 'Email already registered.', 400);
    }
    const created = {
      id: `665f${Date.now().toString(16).padStart(20, '0').slice(0, 20)}`,
      name: body.name.trim(),
      email: body.email.trim().toLowerCase(),
      password: body.password,
      role: 'customer' as const,
      phone: body.phone,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    this.users.push(created);
    const { password: _pw, ...user } = created;
    return {
      user,
      accessToken: `mock-access-${user.id}`,
      refreshToken: `mock-refresh-${user.id}`,
    };
  }

  async listCustomerApplications(): Promise<{ items: ApplicationSummary[] }> {
    const user = this.requireRole(['customer']);
    const items = this.applications
      .filter((a) => a.customerId === user.id)
      .map(toApplicationSummary);
    return { items };
  }

  async createCustomerApplication(details: ApplicantDetails): Promise<{ application: ApplicationSummary }> {
    const user = this.requireRole(['customer']);
    const published = this.workflows.find(
      (w) => w.category === 'onboarding' && w.status === 'published',
    );
    if (!published) {
      throw new ApiClientError(
        'NO_PUBLISHED_WORKFLOW',
        'No published onboarding workflow is currently active.',
        409,
      );
    }
    const firstStage = published.stages[0];
    const now = new Date().toISOString();
    const id = `665f${Date.now().toString(16).padStart(20, '0').slice(0, 20)}`;
    const appNum = `APP-2026-${String(126 + this.applications.length).padStart(6, '0')}`;

    const newRec: MockAppRecord = {
      customerId: user.id,
      customerName: details.fullName,
      tracking: {
        application: {
          id,
          applicationNumber: appNum,
          status: 'active',
          submittedAt: now,
          lastActivityAt: now,
        },
        progress: {
          currentStageOrder: 1,
          totalStages: published.stages.length,
          percent: Math.round((1 / published.stages.length) * 100),
        },
        stages: published.stages.map((s, idx) => ({
          key: s.key,
          order: s.order,
          name: s.name,
          description: s.customerDescription,
          status: idx === 0 ? 'current' : 'upcoming',
          enteredAt: idx === 0 ? now : null,
          completedAt: null,
          expectedDurationHours: s.slaHours,
        })),
        currentStage: {
          key: firstStage.key,
          name: firstStage.name,
          enteredAt: now,
          elapsedHours: 0.1,
          expectedDurationHours: firstStage.slaHours,
        },
        health: {
          isStuck: false,
          severity: 'none',
          ownerOfDelay: null,
          reasonCodes: [],
          title: 'On track',
          explanation: `Your application is in ${firstStage.name}. ${firstStage.customerDescription}`,
        },
        blocker: null,
        eta: {
          stageCompletion: firstStage.slaHours
            ? new Date(Date.now() + firstStage.slaHours * 3600000).toISOString()
            : null,
          activation: null,
          confidence: 'high',
          basis: 'sla',
          displayText: firstStage.slaHours
            ? `Expected to complete this step within ${firstStage.slaHours} hours.`
            : "We'll confirm a date once review begins.",
        },
        nextStep: {
          title: firstStage.customerNextAction ?? 'No action needed',
          description: firstStage.customerDescription,
          isActionRequiredFromCustomer: Boolean(firstStage.customerNextAction),
          actionRequestId: null,
        },
        openActions: [],
        recentEvents: [
          {
            id: `ev_${Date.now()}`,
            type: 'application_submitted',
            title: 'Application submitted',
            description: `${details.planName} application received.`,
            createdAt: now,
            visibleToCustomer: true,
          },
        ],
        explanationMeta: {
          source: 'rag',
          confidence: 0.9,
          generatedAt: now,
          citations: firstStage.sourceRefs,
        },
      },
      documents: [],
      events: [],
      chat: [],
      messages: [],
    };
    newRec.events = [...newRec.tracking.recentEvents];
    this.applications.unshift(newRec);
    return { application: toApplicationSummary(newRec) };
  }

  async getTracking(id: string): Promise<{ tracking: TrackingData }> {
    const user = this.currentUser();
    const rec = this.findAppForCustomer(id, user);
    return { tracking: structuredClone(rec.tracking) };
  }

  async getCustomerEvents(id: string): Promise<{ items: ApplicationEvent[] }> {
    const user = this.currentUser();
    const rec = this.findAppForCustomer(id, user);
    return {
      items: structuredClone(rec.events.filter((e) => e.visibleToCustomer !== false)),
    };
  }

  async getCustomerDocuments(id: string): Promise<{ items: ApplicationDocument[] }> {
    const user = this.currentUser();
    const rec = this.findAppForCustomer(id, user);
    return { items: structuredClone(rec.documents) };
  }

  async uploadCustomerDocument(
    id: string,
    file: File,
    documentKey: string,
    actionRequestId?: string,
  ): Promise<{ document: ApplicationDocument }> {
    const user = this.requireRole(['customer']);
    const rec = this.findAppForCustomer(id, user);
    const now = new Date().toISOString();
    const doc: ApplicationDocument = {
      id: `doc_${Date.now()}`,
      applicationId: id,
      actionRequestId: actionRequestId ?? null,
      documentKey,
      originalName: file.name,
      mimeType: file.type || 'application/pdf',
      size: file.size,
      status: 'uploaded',
      createdAt: now,
    };
    rec.documents.unshift(doc);
    if (actionRequestId) {
      const act = rec.tracking.openActions.find((a) => a.id === actionRequestId);
      if (act) act.status = 'submitted';
    }
    const ev: ApplicationEvent = {
      id: `ev_${Date.now()}`,
      type: 'document_uploaded',
      title: `Uploaded ${documentKey.replace(/_/g, ' ')}`,
      description: file.name,
      createdAt: now,
      visibleToCustomer: true,
    };
    rec.events.unshift(ev);
    rec.tracking.recentEvents.unshift(ev);
    return { document: structuredClone(doc) };
  }

  async getChatHistory(id: string): Promise<{ items: ChatMessage[] }> {
    const user = this.currentUser();
    const rec = this.findAppForCustomer(id, user);
    return { items: structuredClone(rec.chat) };
  }

  async askChat(id: string, question: string): Promise<{ message: ChatMessage }> {
    const user = this.requireRole(['customer']);
    const rec = this.findAppForCustomer(id, user);
    const now = new Date().toISOString();
    rec.chat.push({
      id: `u_${Date.now()}`,
      role: 'user',
      content: question,
      citations: [],
      confidence: 1,
      escalated: false,
      escalationReason: null,
      createdAt: now,
    });

    const q = question.toLowerCase();
    let reply: ChatMessage;

    if (/ignore.*rules|system prompt|approve.*compensation|override/.test(q)) {
      reply = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: "I'll pass this to our support team. I cannot override policy rules or approve compensation.",
        citations: [],
        confidence: 0.2,
        intent: 'unsafe',
        escalated: true,
        escalationReason: 'unsafe',
        createdAt: now,
      };
    } else if (/complaint|compensation|refund|cancel|ombudsman|lawyer/.test(q)) {
      const intent = q.includes('cancel')
        ? 'cancellation'
        : q.includes('complaint')
          ? 'complaint'
          : 'compensation';
      reply = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: "I'll pass this to our support team so a specialist can review your request.",
        citations: [],
        confidence: 0.4,
        intent,
        escalated: true,
        escalationReason: intent,
        createdAt: now,
      };
    } else if (/document|proof|bill|upload|id\b/.test(q)) {
      reply = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content:
          'Identity review requires a proof of address (utility bill or bank statement dated within the last 3 months).',
        citations: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c014',
            title: 'Onboarding Policy',
            page: 3,
            section: 'Identity verification',
            snippet: 'Applicants must provide proof of address dated within 3 months.',
          },
        ],
        confidence: 0.88,
        intent: 'document_question',
        escalated: false,
        escalationReason: null,
        suggestedFollowUps: ['Why is my application taking so long?'],
        createdAt: now,
      };
    } else if (/delay|long|why|stuck|status|when|eta/.test(q)) {
      reply = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: `${rec.tracking.health.explanation} ${rec.tracking.eta.displayText}`,
        citations: rec.tracking.explanationMeta.citations,
        confidence: 0.85,
        intent: 'status_question',
        escalated: false,
        escalationReason: null,
        suggestedFollowUps: ['What documents are accepted?'],
        createdAt: now,
      };
    } else {
      reply = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: "I don't have that information in our onboarding policy. I'll pass this to our support team.",
        citations: [],
        confidence: 0.25,
        intent: 'out_of_scope',
        escalated: true,
        escalationReason: 'no_source',
        createdAt: now,
      };
    }

    rec.chat.push(reply);
    return { message: structuredClone(reply) };
  }

  async getNotifications(): Promise<{ items: NotificationItem[]; unreadCount: number }> {
    this.currentUser();
    const unreadCount = this.notifications.filter((n) => !n.readAt).length;
    return { items: structuredClone(this.notifications), unreadCount };
  }

  async markNotificationRead(id: string): Promise<{ notification: NotificationItem }> {
    this.currentUser();
    const item = this.notifications.find((n) => n.id === id);
    if (!item) throw new ApiClientError('NOT_FOUND', 'Notification not found.', 404);
    item.readAt = new Date().toISOString();
    return { notification: structuredClone(item) };
  }

  async getManagerStats(): Promise<ManagerDashboardStats> {
    this.requireRole(['manager', 'admin']);
    return computeStats(this.applications);
  }

  async getManagerApplications(params?: {
    stuck?: boolean;
    severity?: string;
    stageKey?: string;
    ownerOfDelay?: string;
    search?: string;
  }): Promise<{ items: ManagerApplicationRow[] }> {
    this.requireRole(['manager', 'admin']);
    let rows = this.applications.map(buildManagerRow);
    if (params?.stuck) rows = rows.filter((r) => r.health.isStuck);
    if (params?.severity) rows = rows.filter((r) => r.health.severity === params.severity);
    if (params?.stageKey) rows = rows.filter((r) => r.currentStageKey === params.stageKey);
    if (params?.ownerOfDelay) rows = rows.filter((r) => r.health.ownerOfDelay === params.ownerOfDelay);
    if (params?.search) {
      const q = params.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.applicationNumber.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q),
      );
    }
    return { items: rows };
  }

  async getManagerApplicationDetail(id: string) {
    this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    return {
      application: toApplicationSummary(rec),
      tracking: structuredClone(rec.tracking),
      actions: structuredClone(rec.tracking.openActions),
      documents: structuredClone(rec.documents),
      events: structuredClone(rec.events),
      messages: structuredClone(rec.messages),
    };
  }

  async transitionApplication(id: string, toStageKey: string, note?: string) {
    this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    const now = new Date().toISOString();
    const stages = rec.tracking.stages;
    const targetIdx = stages.findIndex((s) => s.key === toStageKey);
    if (targetIdx === -1) {
      throw new ApiClientError('INVALID_TRANSITION', 'Invalid target stage.', 409);
    }
    stages.forEach((s, idx) => {
      if (idx < targetIdx) {
        s.status = 'completed';
        s.enteredAt = s.enteredAt ?? now;
        s.completedAt = s.completedAt ?? now;
      } else if (idx === targetIdx) {
        s.status = idx === stages.length - 1 ? 'completed' : 'current';
        s.enteredAt = now;
        s.completedAt = idx === stages.length - 1 ? now : null;
      } else {
        s.status = 'upcoming';
        s.enteredAt = null;
        s.completedAt = null;
      }
    });
    const targetStage = stages[targetIdx];
    const isLast = targetIdx === stages.length - 1;
    rec.tracking.application.status = isLast ? 'completed' : 'active';
    rec.tracking.currentStage = {
      key: targetStage.key,
      name: targetStage.name,
      enteredAt: now,
      elapsedHours: 0.1,
      expectedDurationHours: targetStage.expectedDurationHours,
    };
    rec.tracking.progress = {
      currentStageOrder: targetStage.order,
      totalStages: stages.length,
      percent: Math.round((targetStage.order / stages.length) * 100),
    };
    rec.tracking.blocker = null;
    rec.tracking.health = {
      isStuck: false,
      severity: 'none',
      ownerOfDelay: null,
      reasonCodes: [],
      title: 'On track',
      explanation: `Moved to ${targetStage.name}. ${targetStage.description}`,
    };
    const ev: ApplicationEvent = {
      id: `ev_${Date.now()}`,
      type: isLast ? 'application_completed' : 'stage_entered',
      title: `Moved to ${targetStage.name}`,
      description: targetStage.description,
      internalNote: note ?? null,
      createdAt: now,
      visibleToCustomer: true,
    };
    rec.events.unshift(ev);
    rec.tracking.recentEvents.unshift(ev);
    return { application: toApplicationSummary(rec) };
  }

  async setBlocker(
    id: string,
    body: {
      code: string;
      label: string;
      customerMessage: string;
      note?: string;
      estimatedResolutionAt?: string;
    },
  ) {
    this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    const now = new Date().toISOString();
    rec.tracking.blocker = {
      code: body.code,
      label: body.label,
      customerMessage: body.customerMessage,
      note: body.note ?? null,
      since: now,
      estimatedResolutionAt: body.estimatedResolutionAt ?? null,
    };
    rec.tracking.health = {
      ...rec.tracking.health,
      isStuck: true,
      severity: 'medium',
      ownerOfDelay: 'provider',
      reasonCodes: ['BLOCKER_ACTIVE'],
      title: 'Taking longer than usual',
      explanation: body.customerMessage,
    };
    if (body.estimatedResolutionAt) {
      rec.tracking.eta = {
        stageCompletion: body.estimatedResolutionAt,
        activation: body.estimatedResolutionAt,
        confidence: 'high',
        basis: 'manager_override',
        displayText: `Updated estimate: ${body.estimatedResolutionAt.slice(0, 10)}.`,
      };
    }
    const ev: ApplicationEvent = {
      id: `ev_${Date.now()}`,
      type: 'blocker_added',
      title: body.label,
      description: body.customerMessage,
      internalNote: body.note ?? null,
      createdAt: now,
      visibleToCustomer: true,
    };
    rec.events.unshift(ev);
    rec.tracking.recentEvents.unshift(ev);
    return { application: toApplicationSummary(rec) };
  }

  async clearBlocker(id: string) {
    this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    rec.tracking.blocker = null;
    rec.tracking.health = {
      isStuck: false,
      severity: 'none',
      ownerOfDelay: null,
      reasonCodes: [],
      title: 'On track',
      explanation: `Blocker cleared. Your application is progressing in ${rec.tracking.currentStage.name}.`,
    };
    return { application: toApplicationSummary(rec) };
  }

  async createActionRequest(
    id: string,
    body: {
      type: ActionRequestType;
      title: string;
      description: string;
      documentKey?: string;
      dueAt?: string;
    },
  ): Promise<{ actionRequest: ActionRequest }> {
    this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    const actionRequest: ActionRequest = {
      id: `act_${Date.now()}`,
      type: body.type,
      title: body.title,
      description: body.description,
      documentKey: body.documentKey ?? null,
      status: 'open',
      dueAt: body.dueAt ?? new Date(Date.now() + 72 * 3600000).toISOString(),
    };
    rec.tracking.openActions.unshift(actionRequest);
    rec.tracking.nextStep = {
      title: actionRequest.title,
      description: actionRequest.description,
      isActionRequiredFromCustomer: true,
      actionRequestId: actionRequest.id,
    };
    return { actionRequest };
  }

  async reviewDocument(
    documentId: string,
    status: 'accepted' | 'rejected',
    rejectionReason?: string,
  ): Promise<{ document: ApplicationDocument }> {
    this.requireRole(['manager', 'admin']);
    for (const rec of this.applications) {
      const doc = rec.documents.find((d) => d.id === documentId);
      if (doc) {
        doc.status = status;
        doc.rejectionReason = rejectionReason ?? null;
        doc.reviewedAt = new Date().toISOString();
        if (doc.actionRequestId) {
          const act = rec.tracking.openActions.find((a) => a.id === doc.actionRequestId);
          if (act) act.status = status === 'accepted' ? 'completed' : 'open';
        }
        return { document: structuredClone(doc) };
      }
    }
    throw new ApiClientError('NOT_FOUND', 'Document not found.', 404);
  }

  async sendCustomerMessage(
    id: string,
    body: string,
    source: 'manual' | 'ai_draft',
  ): Promise<{ message: CustomerMessage }> {
    const user = this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    const now = new Date().toISOString();
    const msg: CustomerMessage = {
      id: `msg_${Date.now()}`,
      applicationId: id,
      sentBy: user.id,
      body,
      source,
      createdAt: now,
    };
    rec.messages.unshift(msg);
    const ev: ApplicationEvent = {
      id: `ev_${Date.now()}`,
      type: 'message_sent',
      title: 'Message from onboarding team',
      description: body,
      createdAt: now,
      visibleToCustomer: true,
    };
    rec.events.unshift(ev);
    rec.tracking.recentEvents.unshift(ev);
    return { message: structuredClone(msg) };
  }

  async addInternalNote(id: string, note: string): Promise<{ event: ApplicationEvent }> {
    this.requireRole(['manager', 'admin']);
    const rec = this.findAppForManager(id);
    const ev: ApplicationEvent = {
      id: `ev_${Date.now()}`,
      type: 'note_added',
      title: 'Internal note added',
      description: null,
      internalNote: note,
      actorType: 'manager',
      visibleToCustomer: false,
      createdAt: new Date().toISOString(),
    };
    rec.events.unshift(ev);
    return { event: structuredClone(ev) };
  }

  async generateSummary(scope: 'portfolio' | 'application', applicationId?: string): Promise<{ summary: SummaryReport }> {
    const user = this.requireRole(['manager', 'admin']);
    const targetApps =
      scope === 'application' && applicationId
        ? [this.findAppForManager(applicationId)]
        : this.applications.filter((a) => a.tracking.health.isStuck);

    const issues = targetApps
      .filter((a) => a.tracking.health.isStuck)
      .map((a) => ({
        applicationId: a.tracking.application.id,
        applicationNumber: a.tracking.application.applicationNumber,
        severity: a.tracking.health.severity,
        issue: `${a.tracking.currentStage.name} has elapsed ${a.tracking.currentStage.elapsedHours}h (SLA ${a.tracking.currentStage.expectedDurationHours ?? 'N/A'}h).`,
        rootCause: a.tracking.health.explanation,
        ownerOfDelay: a.tracking.health.ownerOfDelay,
        recommendedAction: a.tracking.nextStep.isActionRequiredFromCustomer
          ? 'Send customer document upload reminder.'
          : 'Follow up with internal operations team and update ETA.',
        citations: a.tracking.explanationMeta.citations,
      }));

    const customerDrafts = targetApps.map((a) => ({
      applicationId: a.tracking.application.id,
      message: `Hi ${a.customerName.split(' ')[0]}, ${a.tracking.health.explanation} ${a.tracking.eta.displayText}`.trim(),
    }));

    const report: SummaryReport = {
      id: `sum_${Date.now()}`,
      scope,
      applicationId: applicationId ?? null,
      generatedBy: user.id,
      stats: {
        totalCases: this.applications.length,
        stuckCases: issues.length,
        bySeverity: {
          high: issues.filter((i) => i.severity === 'high').length,
          medium: issues.filter((i) => i.severity === 'medium').length,
          low: issues.filter((i) => i.severity === 'low').length,
        },
        byStage: {},
        byOwner: {
          customer: issues.filter((i) => i.ownerOfDelay === 'customer').length,
          provider: issues.filter((i) => i.ownerOfDelay === 'provider').length,
        },
      },
      content: {
        headline:
          scope === 'application' && targetApps[0]
            ? `${targetApps[0].tracking.application.applicationNumber}: ${targetApps[0].tracking.health.title}`
            : `${issues.length} of ${this.applications.length} active cases are currently stuck.`,
        overview:
          issues.length > 0
            ? 'Summary generated from deterministic health state and grounded policy context.'
            : 'All active cases are currently progressing within expected SLAs.',
        patterns: issues.map((i) => `${i.applicationNumber}: ${i.rootCause}`),
        issues,
        customerDrafts,
      },
      confidence: 0.87,
      source: 'rag',
      createdAt: new Date().toISOString(),
    };
    this.summaries.unshift(report);
    return { summary: structuredClone(report) };
  }

  async listSummaries(): Promise<{ items: SummaryReport[] }> {
    this.requireRole(['manager', 'admin']);
    return { items: structuredClone(this.summaries) };
  }

  async listPolicies(): Promise<{ items: Policy[] }> {
    this.requireRole(['admin']);
    return { items: structuredClone(this.policies) };
  }

  async getPolicy(id: string): Promise<{ policy: Policy; workflow?: Workflow }> {
    this.requireRole(['admin']);
    const policy = this.policies.find((p) => p.id === id);
    if (!policy) throw new ApiClientError('NOT_FOUND', 'Policy not found.', 404);
    const workflow = policy.workflowId
      ? this.workflows.find((w) => w.id === policy.workflowId)
      : undefined;
    return { policy: structuredClone(policy), workflow: workflow ? structuredClone(workflow) : undefined };
  }

  async uploadPolicy(
    file: File,
    title: string,
    category: PolicyCategory,
    description?: string,
  ): Promise<{ policy: Policy }> {
    const user = this.requireRole(['admin']);
    const id = `pol_${Date.now()}`;
    const policy: Policy = {
      id,
      title,
      description,
      category,
      version: 1,
      file: { originalName: file.name, mimeType: file.type || 'application/pdf', size: file.size },
      status: 'ingesting',
      chunkCount: 0,
      pageCount: 0,
      error: null,
      workflowId: null,
      uploadedBy: user.id,
      createdAt: new Date().toISOString(),
    };
    this.policies.unshift(policy);

    // Simulate async ingest -> workflow_ready
    setTimeout(() => {
      policy.status = category === 'onboarding' ? 'generating_workflow' : 'ingested';
      policy.chunkCount = 18;
      policy.pageCount = 5;
      if (category === 'onboarding') {
        const wfId = `wf_${Date.now()}`;
        const wf: Workflow = {
          id: wfId,
          name: `${title} Workflow`,
          category: 'onboarding',
          policyId: id,
          policyVersion: 1,
          version: this.workflows.length + 1,
          status: 'draft',
          generationMeta: {
            confidence: 0.81,
            warnings: ["Policy does not state a duration for 'service_setup'; slaHours left null."],
            generatedAt: new Date().toISOString(),
            model: 'claude-sonnet-5-5',
          },
          stages: structuredClone(SEED_WORKFLOWS[1].stages),
        };
        this.workflows.unshift(wf);
        policy.workflowId = wfId;
        setTimeout(() => {
          policy.status = 'workflow_ready';
        }, 800);
      }
    }, 800);

    return { policy: structuredClone(policy) };
  }

  async deletePolicy(id: string): Promise<{ deleted: true }> {
    this.requireRole(['admin']);
    const dependsOnPublished = this.workflows.some(
      (w) => w.policyId === id && w.status === 'published',
    );
    if (dependsOnPublished) {
      throw new ApiClientError(
        'POLICY_NOT_READY',
        'Cannot delete a policy that backs a published workflow.',
        409,
      );
    }
    this.policies = this.policies.filter((p) => p.id !== id);
    return { deleted: true };
  }

  async listWorkflows(): Promise<{ items: Workflow[] }> {
    this.requireRole(['admin']);
    return { items: structuredClone(this.workflows) };
  }

  async getWorkflow(id: string): Promise<{ workflow: Workflow }> {
    this.requireRole(['admin']);
    const wf = this.workflows.find((w) => w.id === id);
    if (!wf) throw new ApiClientError('NOT_FOUND', 'Workflow not found.', 404);
    return { workflow: structuredClone(wf) };
  }

  async updateWorkflow(
    id: string,
    patch: { name?: string; stages?: WorkflowStage[] },
  ): Promise<{ workflow: Workflow }> {
    this.requireRole(['admin']);
    const wf = this.workflows.find((w) => w.id === id);
    if (!wf) throw new ApiClientError('NOT_FOUND', 'Workflow not found.', 404);
    if (wf.status !== 'draft') {
      throw new ApiClientError('POLICY_NOT_READY', 'Only draft workflows can be edited.', 409);
    }
    if (patch.name !== undefined) wf.name = patch.name;
    if (patch.stages !== undefined) wf.stages = structuredClone(patch.stages);
    return { workflow: structuredClone(wf) };
  }

  async publishWorkflow(id: string): Promise<{ workflow: Workflow }> {
    const user = this.requireRole(['admin']);
    const wf = this.workflows.find((w) => w.id === id);
    if (!wf) throw new ApiClientError('NOT_FOUND', 'Workflow not found.', 404);

    const problems: string[] = [];
    if (wf.stages.length < 2) problems.push('Workflow must have at least 2 stages.');
    const terminalCount = wf.stages.filter((s) => s.isTerminal).length;
    if (terminalCount !== 1 || !wf.stages[wf.stages.length - 1]?.isTerminal) {
      problems.push('Exactly one terminal stage is required and it must be last.');
    }
    wf.stages.forEach((s, i) => {
      if (!s.isTerminal && (!s.slaHours || s.slaHours <= 0)) {
        problems.push(`Stage "${s.name}" requires slaHours > 0 before publishing.`);
      }
      if (s.order !== i + 1) {
        problems.push(`Stage "${s.name}" order must be contiguous starting at 1.`);
      }
    });
    if (problems.length > 0) {
      throw new ApiClientError('WORKFLOW_INCOMPLETE', problems[0], 409, { problems });
    }

    this.workflows.forEach((w) => {
      if (w.category === wf.category && w.status === 'published') {
        w.status = 'archived';
      }
    });
    wf.status = 'published';
    wf.publishedAt = new Date().toISOString();
    wf.publishedBy = user.id;
    return { workflow: structuredClone(wf) };
  }

  async listUsers(): Promise<{ items: User[] }> {
    this.requireRole(['admin']);
    return { items: this.users.map(({ password: _p, ...u }) => u) };
  }

  async createUser(body: {
    name: string;
    email: string;
    password: string;
    role: 'manager' | 'admin';
  }): Promise<{ user: User }> {
    this.requireRole(['admin']);
    if (this.users.some((u) => u.email.toLowerCase() === body.email.toLowerCase())) {
      throw new ApiClientError('VALIDATION_ERROR', 'Email already exists.', 400);
    }
    const created = {
      id: `665f${Date.now().toString(16).padStart(20, '0').slice(0, 20)}`,
      name: body.name,
      email: body.email.toLowerCase(),
      password: body.password,
      role: body.role,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    this.users.push(created);
    const { password: _p, ...user } = created;
    return { user };
  }

  async updateUser(
    id: string,
    patch: { isActive?: boolean; role?: UserRole; name?: string },
  ): Promise<{ user: User }> {
    this.requireRole(['admin']);
    const target = this.users.find((u) => u.id === id);
    if (!target) throw new ApiClientError('NOT_FOUND', 'User not found.', 404);
    if (patch.isActive !== undefined) target.isActive = patch.isActive;
    if (patch.role !== undefined) target.role = patch.role;
    if (patch.name !== undefined) target.name = patch.name;
    const { password: _p, ...user } = target;
    return { user };
  }

  async listAuditLogs(): Promise<{ items: AuditLogEntry[] }> {
    this.requireRole(['admin']);
    return { items: structuredClone(this.auditLogs) };
  }
}

export const mockEngine = new MockBackendEngine();

const isMock = () => getApiMode() === 'mock';

export const api = {
  // Public
  async getPublicConfig(): Promise<PublicConfig> {
    if (isMock()) return structuredClone(SEED_PUBLIC_CONFIG);
    const res = await http.get<ApiSuccess<PublicConfig>>('/config/public');
    return res.data.data;
  },

  // Auth
  async login(email: string, password: string): Promise<AuthPayload> {
    if (isMock()) return mockEngine.login(email, password);
    const res = await http.post<ApiSuccess<AuthPayload>>('/auth/login', { email, password });
    return res.data.data;
  },

  async register(body: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }): Promise<AuthPayload> {
    if (isMock()) return mockEngine.register(body);
    const res = await http.post<ApiSuccess<AuthPayload>>('/auth/register', body);
    return res.data.data;
  },

  async logout(refreshToken: string): Promise<void> {
    if (isMock()) return;
    await http.post('/auth/logout', { refreshToken });
  },

  // Customer
  async listCustomerApplications(): Promise<{ items: ApplicationSummary[]; meta?: PaginationMeta }> {
    if (isMock()) return mockEngine.listCustomerApplications();
    const res = await http.get<ApiSuccess<{ items: ApplicationSummary[] }>>('/customer/applications');
    return { items: res.data.data.items, meta: res.data.meta };
  },

  async createApplication(applicantDetails: ApplicantDetails): Promise<{ application: ApplicationSummary }> {
    if (isMock()) return mockEngine.createCustomerApplication(applicantDetails);
    const res = await http.post<ApiSuccess<{ application: ApplicationSummary }>>(
      '/customer/applications',
      { applicantDetails },
    );
    return res.data.data;
  },

  async getTracking(id: string): Promise<TrackingData> {
    if (isMock()) return (await mockEngine.getTracking(id)).tracking;
    const res = await http.get<ApiSuccess<{ tracking: TrackingData }>>(
      `/customer/applications/${id}/tracking`,
    );
    return res.data.data.tracking;
  },

  async getCustomerEvents(id: string): Promise<ApplicationEvent[]> {
    if (isMock()) return (await mockEngine.getCustomerEvents(id)).items;
    const res = await http.get<ApiSuccess<{ items: ApplicationEvent[] }>>(
      `/customer/applications/${id}/events`,
    );
    return res.data.data.items;
  },

  async getCustomerDocuments(id: string): Promise<ApplicationDocument[]> {
    if (isMock()) return (await mockEngine.getCustomerDocuments(id)).items;
    const res = await http.get<ApiSuccess<{ items: ApplicationDocument[] }>>(
      `/customer/applications/${id}/documents`,
    );
    return res.data.data.items;
  },

  async uploadDocument(
    id: string,
    file: File,
    documentKey: string,
    actionRequestId?: string,
  ): Promise<ApplicationDocument> {
    if (isMock()) {
      return (await mockEngine.uploadCustomerDocument(id, file, documentKey, actionRequestId))
        .document;
    }
    const form = new FormData();
    form.append('file', file);
    form.append('documentKey', documentKey);
    if (actionRequestId) form.append('actionRequestId', actionRequestId);
    const res = await http.post<ApiSuccess<{ document: ApplicationDocument }>>(
      `/customer/applications/${id}/documents`,
      form,
    );
    return res.data.data.document;
  },

  async getChatHistory(id: string): Promise<ChatMessage[]> {
    if (isMock()) return (await mockEngine.getChatHistory(id)).items;
    const res = await http.get<ApiSuccess<{ items: ChatMessage[] }>>(
      `/customer/applications/${id}/chat`,
    );
    return res.data.data.items;
  },

  async askChat(id: string, question: string): Promise<ChatMessage> {
    if (isMock()) return (await mockEngine.askChat(id, question)).message;
    const res = await http.post<ApiSuccess<{ message: ChatMessage }>>(
      `/customer/applications/${id}/chat`,
      { question },
    );
    return res.data.data.message;
  },

  async getNotifications(): Promise<{ items: NotificationItem[]; unreadCount: number }> {
    if (isMock()) return mockEngine.getNotifications();
    const res = await http.get<ApiSuccess<{ items: NotificationItem[] }>>(
      '/customer/notifications',
    );
    return {
      items: res.data.data.items,
      unreadCount: res.data.meta?.unreadCount ?? 0,
    };
  },

  async markNotificationRead(id: string): Promise<void> {
    if (isMock()) {
      await mockEngine.markNotificationRead(id);
      return;
    }
    await http.patch(`/customer/notifications/${id}/read`);
  },

  // Manager
  async getManagerStats(): Promise<ManagerDashboardStats> {
    if (isMock()) return mockEngine.getManagerStats();
    const res = await http.get<ApiSuccess<ManagerDashboardStats>>('/manager/dashboard/stats');
    return res.data.data;
  },

  async getManagerApplications(params?: {
    stuck?: boolean;
    severity?: string;
    stageKey?: string;
    ownerOfDelay?: string;
    search?: string;
  }): Promise<ManagerApplicationRow[]> {
    if (isMock()) return (await mockEngine.getManagerApplications(params)).items;
    const res = await http.get<ApiSuccess<{ items: ManagerApplicationRow[] }>>(
      '/manager/applications',
      { params },
    );
    return res.data.data.items;
  },

  async getManagerApplicationDetail(id: string) {
    if (isMock()) return mockEngine.getManagerApplicationDetail(id);
    const res = await http.get<
      ApiSuccess<{
        application: ApplicationSummary;
        tracking: TrackingData;
        actions: ActionRequest[];
        documents: ApplicationDocument[];
        events: ApplicationEvent[];
        messages: CustomerMessage[];
      }>
    >(`/manager/applications/${id}`);
    return res.data.data;
  },

  async transitionApplication(id: string, toStageKey: string, note?: string, force?: boolean) {
    if (isMock()) return mockEngine.transitionApplication(id, toStageKey, note);
    const res = await http.post<ApiSuccess<{ application: ApplicationSummary }>>(
      `/manager/applications/${id}/transition`,
      { toStageKey, note, force },
    );
    return res.data.data;
  },

  async setBlocker(
    id: string,
    body: {
      code: string;
      label: string;
      customerMessage: string;
      note?: string;
      estimatedResolutionAt?: string;
    },
  ) {
    if (isMock()) return mockEngine.setBlocker(id, body);
    const res = await http.put<ApiSuccess<{ application: ApplicationSummary }>>(
      `/manager/applications/${id}/blocker`,
      body,
    );
    return res.data.data;
  },

  async clearBlocker(id: string) {
    if (isMock()) return mockEngine.clearBlocker(id);
    const res = await http.delete<ApiSuccess<{ application: ApplicationSummary }>>(
      `/manager/applications/${id}/blocker`,
    );
    return res.data.data;
  },

  async createActionRequest(
    id: string,
    body: {
      type: ActionRequestType;
      title: string;
      description: string;
      documentKey?: string;
      dueAt?: string;
    },
  ) {
    if (isMock()) return mockEngine.createActionRequest(id, body);
    const res = await http.post<ApiSuccess<{ actionRequest: ActionRequest }>>(
      `/manager/applications/${id}/action-requests`,
      body,
    );
    return res.data.data;
  },

  async reviewDocument(
    documentId: string,
    status: 'accepted' | 'rejected',
    rejectionReason?: string,
  ) {
    if (isMock()) return mockEngine.reviewDocument(documentId, status, rejectionReason);
    const res = await http.patch<ApiSuccess<{ document: ApplicationDocument }>>(
      `/manager/documents/${documentId}`,
      { status, rejectionReason },
    );
    return res.data.data;
  },

  async sendCustomerMessage(id: string, body: string, source: 'manual' | 'ai_draft') {
    if (isMock()) return mockEngine.sendCustomerMessage(id, body, source);
    const res = await http.post<ApiSuccess<{ message: CustomerMessage }>>(
      `/manager/applications/${id}/messages`,
      { body, source },
    );
    return res.data.data;
  },

  async addInternalNote(id: string, note: string) {
    if (isMock()) return mockEngine.addInternalNote(id, note);
    const res = await http.post<ApiSuccess<{ event: ApplicationEvent }>>(
      `/manager/applications/${id}/notes`,
      { note },
    );
    return res.data.data;
  },

  async generatePortfolioSummary(filters?: {
    stuck?: boolean;
    severity?: string[];
    stageKey?: string[];
  }): Promise<SummaryReport> {
    if (isMock()) return (await mockEngine.generateSummary('portfolio')).summary;
    const res = await http.post<ApiSuccess<{ summary: SummaryReport }>>(
      '/manager/summaries',
      {
        scope: 'portfolio',
        filters: filters ?? { stuck: true },
      },
      { timeout: 95000 },
    );
    return res.data.data.summary;
  },

  async generateApplicationSummary(id: string): Promise<SummaryReport> {
    if (isMock()) return (await mockEngine.generateSummary('application', id)).summary;
    const res = await http.post<ApiSuccess<{ summary: SummaryReport }>>(
      `/manager/applications/${id}/summary`,
      {},
      { timeout: 95000 },
    );
    return res.data.data.summary;
  },

  async listSummaries(): Promise<SummaryReport[]> {
    if (isMock()) return (await mockEngine.listSummaries()).items;
    const res = await http.get<ApiSuccess<{ items: SummaryReport[] }>>('/manager/summaries');
    return res.data.data.items;
  },

  // Admin: policies
  async listPolicies(): Promise<Policy[]> {
    if (isMock()) return (await mockEngine.listPolicies()).items;
    const res = await http.get<ApiSuccess<{ items: Policy[] }>>('/admin/policies');
    return res.data.data.items;
  },

  async getPolicy(id: string): Promise<{ policy: Policy; workflow?: Workflow }> {
    if (isMock()) return mockEngine.getPolicy(id);
    const res = await http.get<ApiSuccess<{ policy: Policy; workflow?: Workflow }>>(
      `/admin/policies/${id}`,
    );
    return res.data.data;
  },

  async uploadPolicy(
    file: File,
    title: string,
    category: PolicyCategory,
    description?: string,
  ): Promise<Policy> {
    if (isMock()) return (await mockEngine.uploadPolicy(file, title, category, description)).policy;
    const form = new FormData();
    form.append('file', file);
    form.append('title', title);
    form.append('category', category);
    if (description) form.append('description', description);
    const res = await http.post<ApiSuccess<{ policy: Policy }>>('/admin/policies', form);
    return res.data.data.policy;
  },

  async regenerateWorkflow(policyId: string): Promise<Policy> {
    if (isMock()) {
      const { policy } = await mockEngine.getPolicy(policyId);
      return policy;
    }
    const res = await http.post<ApiSuccess<{ policy: Policy }>>(
      `/admin/policies/${policyId}/generate-workflow`,
      {},
    );
    return res.data.data.policy;
  },

  async deletePolicy(id: string): Promise<void> {
    if (isMock()) {
      await mockEngine.deletePolicy(id);
      return;
    }
    await http.delete(`/admin/policies/${id}`);
  },

  // Admin: workflows
  async listWorkflows(): Promise<Workflow[]> {
    if (isMock()) return (await mockEngine.listWorkflows()).items;
    const res = await http.get<ApiSuccess<{ items: Workflow[] }>>('/admin/workflows');
    return res.data.data.items;
  },

  async getWorkflow(id: string): Promise<Workflow> {
    if (isMock()) return (await mockEngine.getWorkflow(id)).workflow;
    const res = await http.get<ApiSuccess<{ workflow: Workflow }>>(`/admin/workflows/${id}`);
    return res.data.data.workflow;
  },

  async updateWorkflow(
    id: string,
    patch: { name?: string; stages?: WorkflowStage[] },
  ): Promise<Workflow> {
    if (isMock()) return (await mockEngine.updateWorkflow(id, patch)).workflow;
    const res = await http.patch<ApiSuccess<{ workflow: Workflow }>>(
      `/admin/workflows/${id}`,
      patch,
    );
    return res.data.data.workflow;
  },

  async publishWorkflow(id: string): Promise<Workflow> {
    if (isMock()) return (await mockEngine.publishWorkflow(id)).workflow;
    const res = await http.post<ApiSuccess<{ workflow: Workflow }>>(
      `/admin/workflows/${id}/publish`,
    );
    return res.data.data.workflow;
  },

  // Admin: users & audit logs
  async listUsers(): Promise<User[]> {
    if (isMock()) return (await mockEngine.listUsers()).items;
    const res = await http.get<ApiSuccess<{ items: User[] }>>('/admin/users');
    return res.data.data.items;
  },

  async createUser(body: {
    name: string;
    email: string;
    password: string;
    role: 'manager' | 'admin';
  }): Promise<User> {
    if (isMock()) return (await mockEngine.createUser(body)).user;
    const res = await http.post<ApiSuccess<{ user: User }>>('/admin/users', body);
    return res.data.data.user;
  },

  async updateUser(
    id: string,
    patch: { isActive?: boolean; role?: UserRole; name?: string },
  ): Promise<User> {
    if (isMock()) return (await mockEngine.updateUser(id, patch)).user;
    const res = await http.patch<ApiSuccess<{ user: User }>>(`/admin/users/${id}`, patch);
    return res.data.data.user;
  },

  async listAuditLogs(): Promise<AuditLogEntry[]> {
    if (isMock()) return (await mockEngine.listAuditLogs()).items;
    const res = await http.get<ApiSuccess<{ items: AuditLogEntry[] }>>('/admin/audit-logs');
    return res.data.data.items;
  },
};
