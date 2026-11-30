export function validateWorkflowForPublish(workflow) {
  const problems = [];
  const stages = Array.isArray(workflow?.stages) ? [...workflow.stages] : [];

  if (stages.length < 2) {
    problems.push('Workflow must have at least 2 stages.');
    return { valid: false, problems };
  }

  const sorted = [...stages].sort((a, b) => a.order - b.order);
  const seenKeys = new Set();

  sorted.forEach((stage, idx) => {
    const expectedOrder = idx + 1;
    if (stage.order !== expectedOrder) {
      problems.push(`Stage "${stage.key || idx}" has order ${stage.order}; expected contiguous order ${expectedOrder}.`);
    }
    if (!stage.key || typeof stage.key !== 'string') {
      problems.push(`Stage at order ${expectedOrder} is missing a key.`);
    } else if (seenKeys.has(stage.key)) {
      problems.push(`Duplicate stage key "${stage.key}".`);
    } else {
      seenKeys.add(stage.key);
    }
    if (!stage.name?.trim()) {
      problems.push(`Stage "${stage.key || expectedOrder}" is missing a name.`);
    }
    if (!stage.customerDescription?.trim()) {
      problems.push(`Stage "${stage.key || expectedOrder}" is missing customerDescription.`);
    }
    if (!stage.isTerminal && !(typeof stage.slaHours === 'number' && stage.slaHours > 0)) {
      problems.push(`Non-terminal stage "${stage.key || expectedOrder}" must have slaHours > 0.`);
    }
  });

  const terminalIndexes = sorted
    .map((s, idx) => (s.isTerminal ? idx : -1))
    .filter((idx) => idx !== -1);

  if (terminalIndexes.length !== 1 || terminalIndexes[0] !== sorted.length - 1) {
    problems.push('Workflow must have exactly one terminal stage, and it must be the last stage.');
  }

  return { valid: problems.length === 0, problems };
}
