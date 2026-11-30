import mongoose from 'mongoose';
import { EVENT_TYPES, applyJsonTransform } from './shared.js';

const applicationEventSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    type: { type: String, enum: EVENT_TYPES, required: true },
    stageKey: { type: String, default: null },
    title: { type: String, required: true },
    description: { type: String, default: null },
    internalNote: { type: String, default: null },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    actorType: { type: String, enum: ['system', 'customer', 'manager', 'admin'], required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    visibleToCustomer: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

applicationEventSchema.index({ applicationId: 1, createdAt: -1 });
applyJsonTransform(applicationEventSchema);

export const ApplicationEvent = mongoose.model('ApplicationEvent', applicationEventSchema);
