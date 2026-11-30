import mongoose from 'mongoose';
import { CHAT_INTENTS, CitationSchema, ESCALATION_REASONS, applyJsonTransform } from './shared.js';

const chatMessageSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    citations: { type: [CitationSchema], default: [] },
    confidence: { type: Number, default: null },
    intent: { type: String, enum: [...CHAT_INTENTS, null], default: null },
    escalated: { type: Boolean, default: false },
    escalationReason: { type: String, enum: [...ESCALATION_REASONS, null], default: null },
    suggestedFollowUps: { type: [String], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chatMessageSchema.index({ applicationId: 1, createdAt: 1 });
applyJsonTransform(chatMessageSchema);

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
