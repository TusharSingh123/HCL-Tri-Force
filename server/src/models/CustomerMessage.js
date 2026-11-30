import mongoose from 'mongoose';
import { applyJsonTransform } from './shared.js';

const customerMessageSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true },
    source: { type: String, enum: ['manual', 'ai_draft'], default: 'manual' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

customerMessageSchema.index({ applicationId: 1, createdAt: 1 });
applyJsonTransform(customerMessageSchema);

export const CustomerMessage = mongoose.model('CustomerMessage', customerMessageSchema);
