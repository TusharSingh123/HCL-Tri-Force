import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { errors } from '../utils/errors.js';
import { asyncHandler, ok } from '../utils/response.js';

const router = Router();
// shortcut: in-memory refresh revocation clears on restart; upgrade to DB/Redis token store for multi-instance prod.
const revokedRefreshTokens = new Set();

const registerSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(8).max(128),
    phone: z.string().trim().min(5).max(30).optional(),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(1),
  })
  .strict();

const refreshSchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .strict();

function issueTokens(user) {
  const sub = String(user._id);
  const accessToken = jwt.sign({ sub, role: user.role, type: 'access' }, env.jwtSecret, {
    expiresIn: env.accessTokenTtl,
  });
  const refreshToken = jwt.sign({ sub, type: 'refresh' }, env.jwtRefreshSecret, {
    expiresIn: env.refreshTokenTtl,
  });
  return { accessToken, refreshToken };
}

router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, phone } = req.body;
    const existing = await User.findOne({ email });
    if (existing) {
      throw errors.validation({ email: ['Email is already registered'] }, 'Email already in use');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash, role: 'customer', phone: phone || null });
    const tokens = issueTokens(user);
    return ok(res, { user: user.toJSON(), ...tokens }, undefined, 201);
  })
);

router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user || !user.isActive) {
      throw errors.unauthenticated('Invalid email or password');
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw errors.unauthenticated('Invalid email or password');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const tokens = issueTokens(user);
    return ok(res, { user: user.toJSON(), ...tokens });
  })
);

router.post(
  '/refresh',
  authLimiter,
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (revokedRefreshTokens.has(refreshToken)) {
      throw errors.unauthenticated('Refresh token has been revoked');
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, env.jwtRefreshSecret);
    } catch {
      throw errors.unauthenticated('Invalid or expired refresh token');
    }
    if (payload.type !== 'refresh' || !payload.sub) {
      throw errors.unauthenticated('Invalid refresh token');
    }

    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) {
      throw errors.unauthenticated('Account disabled or missing');
    }

    revokedRefreshTokens.add(refreshToken);
    const tokens = issueTokens(user);
    return ok(res, tokens);
  })
);

router.post(
  '/logout',
  requireAuth,
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    revokedRefreshTokens.add(req.body.refreshToken);
    return ok(res, { loggedOut: true });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => ok(res, { user: req.user.toJSON() }))
);

export default router;
