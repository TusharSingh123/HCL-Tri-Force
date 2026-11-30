import mongoose from 'mongoose';
import { ROLES, applyJsonTransform } from './shared.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ROLES, default: 'customer' },
    isActive: { type: Boolean, default: true },
    phone: { type: String, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

applyJsonTransform(userSchema, ['passwordHash']);

export const User = mongoose.model('User', userSchema);
