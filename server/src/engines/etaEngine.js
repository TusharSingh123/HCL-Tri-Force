const MS_PER_HOUR = 3600000;

const addHours = (date, hours) => new Date(new Date(date).getTime() + hours * MS_PER_HOUR);

export function computeEta({
  stages = [],
  currentStage,
  stageEnteredAt,
  blocker = null,
  health,
  status = 'active',
  completedAt = null,
}) {
  if (status === 'completed' || currentStage?.isTerminal) {
    return {
      stageCompletion: completedAt ? new Date(completedAt) : null,
      activation: completedAt ? new Date(completedAt) : null,
      confidence: 'high',
      basis: 'sla',
    };
  }

  let stageCompletion = null;
  let basis = 'unknown';

  if (blocker?.estimatedResolutionAt) {
    stageCompletion = new Date(blocker.estimatedResolutionAt);
    basis = 'manager_override';
  } else if (health?.isStuck && blocker?.typicalResolutionHours != null && blocker?.since) {
    stageCompletion = addHours(blocker.since, blocker.typicalResolutionHours);
    basis = 'blocker';
  } else if (!health?.isStuck && currentStage?.slaHours != null) {
    stageCompletion = addHours(stageEnteredAt, currentStage.slaHours);
    basis = 'sla';
  }

  let activation = null;
  if (stageCompletion) {
    // Terminal stage represents service already active (no remaining wait), so exclude it from SLA sum.
    const laterStages = stages.filter((s) => s.order > currentStage.order && !s.isTerminal);
    const hasUnknownSla = laterStages.some((s) => s.slaHours == null);
    if (!hasUnknownSla) {
      const remainingHours = laterStages.reduce((sum, s) => sum + s.slaHours, 0);
      activation = addHours(stageCompletion, remainingHours);
    }
  }

  let confidence = 'low';
  if ((basis === 'manager_override' || basis === 'sla') && !health?.isStuck) {
    confidence = 'high';
  } else if (basis === 'blocker') {
    confidence = 'medium';
  }

  return { stageCompletion, activation, confidence, basis };
}

export function getEtaDisplayText(eta, health, status = 'active') {
  if (status === 'completed') return 'Your service is active.';
  if (status === 'cancelled') return 'This application was cancelled.';
  if (!eta?.stageCompletion) {
    return health?.ownerOfDelay === 'customer'
      ? "We'll confirm a date once your requested item is received."
      : "We don't have an estimate yet.";
  }
  const dateStr = new Date(eta.stageCompletion).toISOString().slice(0, 10);
  return `Estimated stage completion by ${dateStr}.`;
}
