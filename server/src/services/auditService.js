import { AuditLog } from '../models/index.js';

export async function recordAudit({ req, actor, action, targetType, targetId = null, metadata = {} }) {
  const actorId = actor?._id || actor?.id || req?.user?._id || null;
  const actorRole = actor?.role || req?.user?.role || 'system';
  return AuditLog.create({
    actorId,
    actorRole,
    action,
    targetType,
    targetId: targetId ? String(targetId) : null,
    metadata,
    ip: req?.ip || null,
  });
}
