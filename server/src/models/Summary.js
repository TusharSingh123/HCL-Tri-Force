import mongoose from 'mongoose';
import { CitationSchema, DELAY_OWNERS, SEVERITIES, applyJsonTransform } from './shared.js';

const issueSchema = new mongoose.Schema(
  {
    applicationId: { type: String, required: true },
    applicationNumber: { type: String, required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    issue: { type: String, required: true },
    rootCause: { type: String, required: true },
    ownerOfDelay: { type: String, enum: [...DELAY_OWNERS, null], default: null },
    recommendedAction: { type: String, required: true },
    citations: { type: [CitationSchema], default: [] },
  },
  { _id: false }
);

const summarySchema = new mongoose.Schema(
  {
    scope: { type: String, enum: ['application', 'portfolio'], required: true },
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null },
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    stats: {
      totalCases: { type: Number, required: true },
      stuckCases: { type: Number, required: true },
      bySeverity: { type: mongoose.Schema.Types.Mixed, default: {} },
      byStage: { type: mongoose.Schema.Types.Mixed, default: {} },
      byOwner: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    content: {
      headline: { type: String, required: true },
      overview: { type: String, required: true },
      patterns: { type: [String], default: [] },
      issues: { type: [issueSchema], default: [] },
      customerDrafts: {
        type: [new mongoose.Schema({ applicationId: String, message: String }, { _id: false })],
        default: [],
      },
    },
    confidence: { type: Number, required: true },
    source: { type: String, enum: ['rag', 'fallback'], default: 'rag' },
  },
  { timestamps: true }
);

summarySchema.index({ scope: 1, createdAt: -1 });
applyJsonTransform(summarySchema);

export const Summary = mongoose.model('Summary', summarySchema);
