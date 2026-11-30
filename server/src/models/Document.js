import mongoose from 'mongoose';
import { DOCUMENT_STATUSES, applyJsonTransform } from './shared.js';

const documentSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    actionRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ActionRequest', default: null },
    documentKey: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    storagePath: { type: String, required: true },
    status: { type: String, enum: DOCUMENT_STATUSES, default: 'uploaded' },
    rejectionReason: { type: String, default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

documentSchema.index({ applicationId: 1, createdAt: -1 });
applyJsonTransform(documentSchema, ['storagePath']);

export const Document = mongoose.model('Document', documentSchema);
