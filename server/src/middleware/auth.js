import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { errors } from '../utils/errors.js';

export async function requireAuth(req, _res, next) {
  try {
    const header = req.get('Authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw errors.unauthenticated();
    }

    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.type !== 'access' || !payload.sub) {
      throw errors.unauthenticated('Invalid access token');
    }

    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) {
      throw errors.unauthenticated('Account disabled or missing');
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(errors.unauthenticated('Invalid or expired token'));
    }
    return next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) return next(errors.unauthenticated());
    if (!allowedRoles.includes(req.user.role)) return next(errors.forbidden());
    return next();
  };
}

export function requireServiceKey(req, _res, next) {
  const key = req.get('X-Service-Key');
  if (!key || key !== env.serviceApiKey) {
    return next(errors.unauthenticated('Invalid service key'));
  }
  return next();
}
