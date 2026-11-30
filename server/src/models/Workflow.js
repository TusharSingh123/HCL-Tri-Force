import mongoose from 'mongoose';
import { CitationSchema, OWNER_TYPES, WORKFLOW_STATUSES, applyJsonTransform } from './shared.js';

const requiredDocSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    description: { type: String, default: '' },
  },
  { _id: false }
);

const commonBlockerSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    label: { type: String, required: true },
    customerMessage: { type: String, required: true },
    typicalResolutionHours: { type: Number, default: null },
  },
  { _id: false }
);

const stageSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    order: { type: Number, required: true },
    name: { type: String, required: true },
    customerDescription: { type: String, default: '' },
    ownerType: { type: String, enum: OWNER_TYPES, default: 'provider' },
    slaHours: { type: Number, default: null },
    isTerminal: { type: Boolean, default: false },
    requiredDocuments: { type: [requiredDocSchema], default: [] },
    commonBlockers: { type: [commonBlockerSchema], default: [] },
    customerNextAction: { type: String, default: null },
    exitCriteria: { type: String, default: '' },
    sourceRefs: { type: [CitationSchema], default: [] },
  },
  { _id: false }
);

const workflowSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, default: 'onboarding' },
    policyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy', required: true },
    policyVersion: { type: Number, required: true },
    version: { type: Number, default: 1 },
    status: { type: String, enum: WORKFLOW_STATUSES, default: 'draft' },
    stages: { type: [stageSchema], default: [] },
    generationMeta: {
      confidence: { type: Number, default: null },
      warnings: { type: [String], default: [] },
      generatedAt: { type: Date, default: null },
      model: { type: String, default: null },
    },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

workflowSchema.index({ category: 1, status: 1 });
applyJsonTransform(workflowSchema);

export const Workflow = mongoose.model('Workflow', workflowSchema);
