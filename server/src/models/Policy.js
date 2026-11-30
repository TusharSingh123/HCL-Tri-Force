import mongoose from 'mongoose';
import { POLICY_CATEGORIES, POLICY_STATUSES, applyJsonTransform } from './shared.js';

const policySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    category: { type: String, enum: POLICY_CATEGORIES, required: true },
    version: { type: Number, default: 1, min: 1 },
    file: {
      originalName: { type: String, required: true },
      mimeType: { type: String, required: true },
      size: { type: Number, required: true },
      storagePath: { type: String, required: true },
    },
    status: { type: String, enum: POLICY_STATUSES, default: 'uploaded' },
    ragJobId: { type: String, default: null },
    chunkCount: { type: Number, default: null },
    pageCount: { type: Number, default: null },
    error: {
      type: new mongoose.Schema(
        { code: String, message: String },
        { _id: false }
      ),
      default: null,
    },
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

policySchema.index({ category: 1, status: 1 });
policySchema.index({ title: 1, version: -1 });
applyJsonTransform(policySchema);

export const Policy = mongoose.model('Policy', policySchema);
