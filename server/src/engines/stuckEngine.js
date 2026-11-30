const MS_PER_HOUR = 3600000;

const hoursBetween = (later, earlier) => Math.max(0, (new Date(later).getTime() - new Date(earlier).getTime()) / MS_PER_HOUR);
const round2 = (n) => Math.round(n * 100) / 100;

export function evaluateStuck({
  stage,
  stageEnteredAt,
  blocker = null,
  openActions = [],
  lastActivityAt,
  idleDays = 3,
  now = new Date(),
}) {
  const nowDate = new Date(now);
  const elapsedHours = round2(hoursBetween(nowDate, stageEnteredAt));
  const slaHours = stage?.slaHours ?? null;
  const reasonCodes = [];

  if (slaHours != null && elapsedHours > slaHours) {
    reasonCodes.push('SLA_EXCEEDED');
  }

  let maxOverdueHours = 0;
  for (const action of openActions) {
    if ((action.status === 'open' || action.status === 'overdue') && action.dueAt) {
      const overdueHours = (nowDate.getTime() - new Date(action.dueAt).getTime()) / MS_PER_HOUR;
      if (overdueHours > 0) {
        if (!reasonCodes.includes('CUSTOMER_ACTION_OVERDUE')) {
          reasonCodes.push('CUSTOMER_ACTION_OVERDUE');
        }
        if (overdueHours > maxOverdueHours) maxOverdueHours = overdueHours;
      }
    }
  }

  if (blocker) {
    reasonCodes.push('BLOCKER_ACTIVE');
    if (blocker.typicalResolutionHours != null && blocker.since) {
      if (hoursBetween(nowDate, blocker.since) > blocker.typicalResolutionHours) {
        reasonCodes.push('BLOCKER_EXCEEDED_TYPICAL');
      }
    }
  }

  if (lastActivityAt && hoursBetween(nowDate, lastActivityAt) > idleDays * 24) {
    reasonCodes.push('NO_ACTIVITY');
  }

  const isStuck = reasonCodes.length > 0;
  const ratio = slaHours != null && slaHours > 0 ? elapsedHours / slaHours : 0;

  let severity = 'none';
  if (isStuck) {
    if (ratio > 2 || reasonCodes.includes('BLOCKER_EXCEEDED_TYPICAL') || maxOverdueHours > 48) {
      severity = 'high';
    } else if (ratio > 1.25 || reasonCodes.includes('BLOCKER_ACTIVE')) {
      severity = 'medium';
    } else {
      severity = 'low';
    }
  }

  const ownerOfDelay = reasonCodes.includes('CUSTOMER_ACTION_OVERDUE')
    ? 'customer'
    : isStuck
      ? 'provider'
      : null;

  return {
    isStuck,
    severity,
    ownerOfDelay,
    reasonCodes,
    elapsedHours,
    slaHours,
    evaluatedAt: nowDate,
  };
}

export function getHealthTitle(health) {
  if (!health?.isStuck) return 'On track';
  return health.ownerOfDelay === 'customer' ? 'Waiting for you' : 'Taking longer than usual';
}
