// Exact contract types from PROJECT_SPEC.md (camelCase everywhere)

export type UserRole = 'customer' | 'manager' | 'admin';

export type Severity = 'none' | 'low' | 'medium' | 'high';

export type OwnerOfDelay = 'customer' | 'provider' | null;

export type OwnerType = 'customer' | 'provider' | 'system';

export type StuckReasonCode =
  | 'SLA_EXCEEDED'
  | 'CUSTOMER_ACTION_OVERDUE'
  | 'BLOCKER_ACTIVE'
  | 'BLOCKER_EXCEEDED_TYPICAL'
  | 'NO_ACTIVITY';

export type TrackingStageStatus = 'completed' | 'current' | 'upcoming';

export type ApplicationStatus = 'active' | 'on_hold' | 'completed' | 'cancelled';

export type PolicyCategory = 'onboarding' | 'billing' | 'installation' | 'faq' | 'other';

export type PolicyStatus =
  | 'uploaded'
  | 'ingesting'
  | 'ingested'
  | 'generating_workflow'
  | 'workflow_ready'
  | 'failed';

export type WorkflowStatus = 'draft' | 'published' | 'archived';

export type ActionRequestType = 'document' | 'information' | 'appointment' | 'other';

export type ActionRequestStatus = 'open' | 'submitted' | 'completed' | 'overdue' | 'cancelled';

export type DocumentStatus = 'uploaded' | 'accepted' | 'rejected';

export type NotificationType =
  | 'stage_changed'
  | 'stuck_detected'
  | 'action_requested'
  | 'message_from_team'
  | 'document_reviewed'
  | 'application_completed';

export type EventType =
  | 'application_submitted'
  | 'stage_entered'
  | 'stage_completed'
  | 'blocker_added'
  | 'blocker_cleared'
  | 'action_requested'
  | 'document_uploaded'
  | 'document_accepted'
  | 'document_rejected'
  | 'action_completed'
  | 'message_sent'
  | 'stuck_detected'
  | 'stuck_resolved'
  | 'application_completed'
  | 'application_cancelled'
  | 'note_added';

export type ChatIntent =
  | 'status_question'
  | 'policy_question'
  | 'document_question'
  | 'eta_question'
  | 'complaint'
  | 'compensation'
  | 'cancellation'
  | 'legal'
  | 'smalltalk'
  | 'out_of_scope'
  | 'unsafe';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'NO_PUBLISHED_WORKFLOW'
  | 'INVALID_TRANSITION'
  | 'POLICY_NOT_READY'
  | 'WORKFLOW_INCOMPLETE'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'RATE_LIMITED'
  | 'RAG_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  unreadCount?: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  isActive: boolean;
  createdAt: string;
}

export interface AuthPayload {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface Citation {
  policyId: string;
  policyVersion: number;
  chunkId: string;
  title: string;
  page: number | null;
  section: string | null;
  snippet: string;
}

export interface RequiredDocument {
  key: string;
  label: string;
  description: string;
}

export interface CommonBlocker {
  code: string;
  label: string;
  customerMessage: string;
  typicalResolutionHours: number | null;
}

export interface WorkflowStage {
  key: string;
  order: number;
  name: string;
  customerDescription: string;
  ownerType: OwnerType;
  slaHours: number | null;
  isTerminal: boolean;
  requiredDocuments: RequiredDocument[];
  commonBlockers: CommonBlocker[];
  customerNextAction: string | null;
  exitCriteria: string;
  sourceRefs: Citation[];
}

export interface Workflow {
  id: string;
  name: string;
  category: string;
  policyId: string;
  policyVersion: number;
  version: number;
  status: WorkflowStatus;
  stages: WorkflowStage[];
  generationMeta?: {
    confidence: number;
    warnings: string[];
    generatedAt: string;
    model: string;
  };
  publishedAt?: string | null;
  publishedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Policy {
  id: string;
  title: string;
  description?: string;
  category: PolicyCategory;
  version: number;
  file: {
    originalName: string;
    mimeType: string;
    size: number;
    storagePath?: string;
  };
  status: PolicyStatus;
  ragJobId?: string | null;
  chunkCount?: number;
  pageCount?: number;
  error?: { code: string; message: string } | null;
  workflowId?: string | null;
  uploadedBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ApplicantDetails {
  fullName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postalCode: string;
  planName: string;
}

export interface ApplicationSummary {
  id: string;
  applicationNumber: string;
  status: ApplicationStatus;
  currentStageKey: string;
  currentStageName: string;
  isStuck: boolean;
  severity: Severity;
  activationEta: string | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface Health {
  isStuck: boolean;
  severity: Severity;
  ownerOfDelay: OwnerOfDelay;
  reasonCodes: StuckReasonCode[];
  elapsedHours: number;
  slaHours: number | null;
  evaluatedAt: string;
}

export interface Eta {
  stageCompletion: string | null;
  activation: string | null;
  confidence: 'high' | 'medium' | 'low';
  basis: 'sla' | 'blocker' | 'manager_override' | 'unknown';
}

export interface TrackingStage {
  key: string;
  order: number;
  name: string;
  description: string;
  status: TrackingStageStatus;
  enteredAt: string | null;
  completedAt: string | null;
  expectedDurationHours: number | null;
}

export interface ActionRequest {
  id: string;
  applicationId?: string;
  stageKey?: string;
  type: ActionRequestType;
  title: string;
  description: string;
  documentKey: string | null;
  status: ActionRequestStatus;
  dueAt: string;
  completedAt?: string | null;
}

export interface ApplicationEvent {
  id: string;
  type: EventType;
  stageKey?: string | null;
  title: string;
  description: string | null;
  internalNote?: string | null;
  actorType?: OwnerType | 'manager' | 'admin';
  visibleToCustomer?: boolean;
  createdAt: string;
}

export interface Blocker {
  code: string;
  label: string;
  customerMessage: string;
  note?: string | null;
  since: string;
  estimatedResolutionAt?: string | null;
  setBy?: string;
}

export interface TrackingData {
  application: {
    id: string;
    applicationNumber: string;
    status: ApplicationStatus;
    submittedAt: string;
    lastActivityAt: string;
  };
  progress: {
    currentStageOrder: number;
    totalStages: number;
    percent: number;
  };
  stages: TrackingStage[];
  currentStage: {
    key: string;
    name: string;
    enteredAt: string;
    elapsedHours: number;
    expectedDurationHours: number | null;
  };
  health: {
    isStuck: boolean;
    severity: Severity;
    ownerOfDelay: OwnerOfDelay;
    reasonCodes: StuckReasonCode[];
    title: string;
    explanation: string;
  };
  blocker: Blocker | null;
  eta: Eta & {
    displayText: string;
  };
  nextStep: {
    title: string;
    description: string;
    isActionRequiredFromCustomer: boolean;
    actionRequestId: string | null;
  };
  openActions: ActionRequest[];
  recentEvents: ApplicationEvent[];
  explanationMeta: {
    source: 'rag' | 'fallback';
    confidence: number;
    generatedAt: string;
    citations: Citation[];
  };
}

export interface ApplicationDocument {
  id: string;
  applicationId: string;
  actionRequestId?: string | null;
  documentKey: string;
  originalName: string;
  mimeType: string;
  size: number;
  status: DocumentStatus;
  rejectionReason?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  confidence: number;
  intent?: ChatIntent;
  escalated: boolean;
  escalationReason: string | null;
  suggestedFollowUps?: string[];
  createdAt?: string;
}

export interface NotificationItem {
  id: string;
  applicationId: string;
  type: NotificationType;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface CustomerMessage {
  id: string;
  applicationId: string;
  sentBy: string;
  body: string;
  source: 'manual' | 'ai_draft';
  createdAt: string;
}

export interface ManagerApplicationRow {
  id: string;
  applicationNumber: string;
  customerName: string;
  currentStageKey: string;
  currentStageName: string;
  status: ApplicationStatus;
  health: Health;
  eta: Eta;
  openActionCount: number;
  lastActivityAt: string;
  createdAt: string;
}

export interface ManagerDashboardStats {
  totalActive: number;
  stuck: number;
  bySeverity: Record<Severity, number>;
  byStage: { stageKey: string; name: string; count: number; stuckCount: number }[];
  byOwner: Record<'customer' | 'provider', number>;
  completedLast7Days: number;
  avgHoursToActivation: number | null;
}

export interface SummaryIssue {
  applicationId: string;
  applicationNumber: string;
  severity: Severity;
  issue: string;
  rootCause: string;
  ownerOfDelay: OwnerOfDelay;
  recommendedAction: string;
  citations: Citation[];
}

export interface SummaryCustomerDraft {
  applicationId: string;
  message: string;
}

export interface SummaryReport {
  id: string;
  scope: 'application' | 'portfolio';
  applicationId: string | null;
  generatedBy: string;
  stats: {
    totalCases: number;
    stuckCases: number;
    bySeverity: Record<string, number>;
    byStage: Record<string, number>;
    byOwner: Record<string, number>;
  };
  content: {
    headline: string;
    overview: string;
    patterns: string[];
    issues: SummaryIssue[];
    customerDrafts: SummaryCustomerDraft[];
  };
  confidence: number;
  source: 'rag' | 'fallback';
  createdAt: string;
}

export interface PublicConfig {
  supportEmail: string;
  supportPhone: string;
  supportHours: string;
  maxUploadMb: number;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}
