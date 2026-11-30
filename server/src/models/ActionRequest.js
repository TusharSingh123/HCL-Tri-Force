import mongoose from 'mongoose';
import { ACTION_STATUSES, ACTION_TYPES, applyJsonTransform } from './shared.js';

const actionRequestSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    stageKey: { type: String, required: true },
    type: { type: String, enum: ACTION_TYPES, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    documentKey: { type: String, default: null },
    status: { type: String, enum: ACTION_STATUSES, default: 'open' },
    dueAt: { type: Date, required: true },
    createdBy: {
      actorType: { type: String, enum: ['system', 'manager', 'admin'], required: true },
      actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

actionRequestSchema.index({ applicationId: 1, status: 1 });
actionRequestSchema.index({ status: 1, dueAt: 1 });
applyJsonTransform(actionRequestSchema);

export const ActionRequest = mongoose.model('ActionRequest', actionRequestSchema);
