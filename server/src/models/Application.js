import mongoose from 'mongoose';
import {
  APP_STATUSES,
  CitationSchema,
  DELAY_OWNERS,
  ETA_BASES,
  ETA_CONFIDENCES,
  SEVERITIES,
  STUCK_REASON_CODES,
  applyJsonTransform,
} from './shared.js';

const applicationSchema = new mongoose.Schema(
  {
    applicationNumber: { type: String, required: true, unique: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', required: true },
    applicantDetails: {
      fullName: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
      addressLine1: { type: String, required: true },
      addressLine2: { type: String, default: '' },
      city: { type: String, required: true },
      postalCode: { type: String, required: true },
      planName: { type: String, required: true },
    },
    status: { type: String, enum: APP_STATUSES, default: 'active' },
    currentStageKey: { type: String, required: true },
    stageEnteredAt: { type: Date, required: true },
    blocker: {
      type: new mongoose.Schema(
        {
          code: { type: String, required: true },
          label: { type: String, required: true },
          customerMessage: { type: String, required: true },
          note: { type: String, default: null },
          since: { type: Date, required: true },
          estimatedResolutionAt: { type: Date, default: null },
          typicalResolutionHours: { type: Number, default: null },
          setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    health: {
      isStuck: { type: Boolean, default: false },
      severity: { type: String, enum: SEVERITIES, default: 'none' },
      ownerOfDelay: { type: String, enum: [...DELAY_OWNERS, null], default: null },
      reasonCodes: { type: [String], enum: STUCK_REASON_CODES, default: [] },
      elapsedHours: { type: Number, default: 0 },
      slaHours: { type: Number, default: null },
      evaluatedAt: { type: Date, default: null },
    },
    eta: {
      stageCompletion: { type: Date, default: null },
      activation: { type: Date, default: null },
      confidence: { type: String, enum: ETA_CONFIDENCES, default: 'low' },
      basis: { type: String, enum: ETA_BASES, default: 'unknown' },
    },
    explanation: {
      summary: { type: String, default: '' },
      whyStuckExplanation: { type: String, default: null },
      customerNextStep: { type: String, default: null },
      isActionRequiredFromCustomer: { type: Boolean, default: false },
      citations: { type: [CitationSchema], default: [] },
      confidence: { type: Number, default: 0 },
      source: { type: String, enum: ['rag', 'fallback'], default: 'fallback' },
      generatedAt: { type: Date, default: null },
    },
    lastActivityAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

applicationSchema.index({ customerId: 1, createdAt: -1 });
applicationSchema.index({ status: 1, 'health.isStuck': 1, 'health.severity': 1 });
applicationSchema.index({ currentStageKey: 1 });
applyJsonTransform(applicationSchema);

export const Application = mongoose.model('Application', applicationSchema);
