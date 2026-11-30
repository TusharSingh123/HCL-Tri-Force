import mongoose from 'mongoose';

export const ROLES = ['customer', 'manager', 'admin'];
export const POLICY_CATEGORIES = ['onboarding', 'billing', 'installation', 'faq', 'other'];
export const POLICY_STATUSES = ['uploaded', 'ingesting', 'ingested', 'generating_workflow', 'workflow_ready', 'failed'];
export const WORKFLOW_STATUSES = ['draft', 'published', 'archived'];
export const OWNER_TYPES = ['customer', 'provider', 'system'];
export const APP_STATUSES = ['active', 'on_hold', 'completed', 'cancelled'];
export const SEVERITIES = ['none', 'low', 'medium', 'high'];
export const DELAY_OWNERS = ['customer', 'provider'];
export const STUCK_REASON_CODES = [
  'SLA_EXCEEDED',
  'CUSTOMER_ACTION_OVERDUE',
  'BLOCKER_ACTIVE',
  'BLOCKER_EXCEEDED_TYPICAL',
  'NO_ACTIVITY',
];
export const ETA_BASES = ['sla', 'blocker', 'manager_override', 'unknown'];
export const ETA_CONFIDENCES = ['high', 'medium', 'low'];
export const EVENT_TYPES = [
  'application_submitted',
  'stage_entered',
  'stage_completed',
  'blocker_added',
  'blocker_cleared',
  'action_requested',
  'document_uploaded',
  'document_accepted',
  'document_rejected',
  'action_completed',
  'message_sent',
  'stuck_detected',
  'stuck_resolved',
  'application_completed',
  'application_cancelled',
  'note_added',
];
export const ACTION_TYPES = ['document', 'information', 'appointment', 'other'];
export const ACTION_STATUSES = ['open', 'submitted', 'completed', 'overdue', 'cancelled'];
export const DOCUMENT_STATUSES = ['uploaded', 'accepted', 'rejected'];
export const NOTIFICATION_TYPES = [
  'stage_changed',
  'stuck_detected',
  'action_requested',
  'message_from_team',
  'document_reviewed',
  'application_completed',
];
export const CHAT_INTENTS = [
  'status_question',
  'policy_question',
  'document_question',
  'eta_question',
  'complaint',
  'compensation',
  'cancellation',
  'legal',
  'smalltalk',
  'out_of_scope',
  'unsafe',
];
export const ESCALATION_REASONS = [
  'complaint',
  'compensation',
  'cancellation',
  'legal',
  'unsafe',
  'low_confidence',
  'no_source',
  'assistant_unavailable',
];

export const CitationSchema = new mongoose.Schema(
  {
    policyId: { type: String, required: true },
    policyVersion: { type: Number, required: true },
    chunkId: { type: String, required: true },
    title: { type: String, required: true },
    page: { type: Number, default: null },
    section: { type: String, default: null },
    snippet: { type: String, required: true, maxlength: 200 },
  },
  { _id: false }
);

export const applyJsonTransform = (schema, extraStrip = []) => {
  const transform = (_doc, ret) => {
    if (ret._id !== undefined) {
      ret.id = String(ret._id);
      delete ret._id;
    }
    delete ret.__v;
    for (const key of extraStrip) delete ret[key];
    return ret;
  };
  schema.set('toJSON', { transform });
  schema.set('toObject', { transform });
};
