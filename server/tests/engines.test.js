import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateStuck, getHealthTitle } from '../src/engines/stuckEngine.js';
import { computeEta, getEtaDisplayText } from '../src/engines/etaEngine.js';
import { validateWorkflowForPublish } from '../src/engines/workflowValidator.js';

const NOW = new Date('2026-11-30T12:00:00.000Z');
const hoursAgo = (h) => new Date(NOW.getTime() - h * 3600000);

describe('stuckEngine', () => {
  const stage = { key: 'identity_review', slaHours: 48 };

  it('returns not stuck when within SLA and active', () => {
    const res = evaluateStuck({
      stage,
      stageEnteredAt: hoursAgo(12),
      lastActivityAt: hoursAgo(4),
      now: NOW,
    });
    assert.equal(res.isStuck, false);
    assert.equal(res.severity, 'none');
    assert.equal(res.ownerOfDelay, null);
    assert.deepEqual(res.reasonCodes, []);
    assert.equal(getHealthTitle(res), 'On track');
  });

  it('flags SLA_EXCEEDED with low/medium/high severity by ratio', () => {
    const low = evaluateStuck({ stage, stageEnteredAt: hoursAgo(50), lastActivityAt: hoursAgo(1), now: NOW });
    assert.equal(low.severity, 'low');
    assert.equal(low.ownerOfDelay, 'provider');

    const med = evaluateStuck({ stage, stageEnteredAt: hoursAgo(65), lastActivityAt: hoursAgo(1), now: NOW });
    assert.equal(med.severity, 'medium');

    const high = evaluateStuck({ stage, stageEnteredAt: hoursAgo(100), lastActivityAt: hoursAgo(1), now: NOW });
    assert.equal(high.severity, 'high');
  });

  it('assigns customer delay when CUSTOMER_ACTION_OVERDUE and escalates >48h to high', () => {
    const res = evaluateStuck({
      stage,
      stageEnteredAt: hoursAgo(20),
      lastActivityAt: hoursAgo(10),
      openActions: [{ status: 'open', dueAt: hoursAgo(50) }],
      now: NOW,
    });
    assert.equal(res.isStuck, true);
    assert.equal(res.ownerOfDelay, 'customer');
    assert.equal(res.severity, 'high');
    assert.ok(res.reasonCodes.includes('CUSTOMER_ACTION_OVERDUE'));
    assert.equal(getHealthTitle(res), 'Waiting for you');
  });

  it('detects BLOCKER_ACTIVE, BLOCKER_EXCEEDED_TYPICAL, and NO_ACTIVITY', () => {
    const res = evaluateStuck({
      stage: { key: 'setup', slaHours: null },
      stageEnteredAt: hoursAgo(100),
      lastActivityAt: hoursAgo(80),
      blocker: { code: 'LINE_FAULT', since: hoursAgo(30), typicalResolutionHours: 24 },
      idleDays: 3,
      now: NOW,
    });
    assert.equal(res.isStuck, true);
    assert.equal(res.severity, 'high');
    assert.ok(res.reasonCodes.includes('BLOCKER_ACTIVE'));
    assert.ok(res.reasonCodes.includes('BLOCKER_EXCEEDED_TYPICAL'));
    assert.ok(res.reasonCodes.includes('NO_ACTIVITY'));
  });
});

describe('etaEngine', () => {
  const stages = [
    { key: 's1', order: 1, slaHours: 24, isTerminal: false },
    { key: 's2', order: 2, slaHours: 48, isTerminal: false },
    { key: 's3', order: 3, slaHours: 24, isTerminal: false },
    { key: 's4', order: 4, slaHours: null, isTerminal: true },
  ];

  it('uses SLA when on track', () => {
    const eta = computeEta({
      stages,
      currentStage: stages[1],
      stageEnteredAt: NOW,
      health: { isStuck: false },
    });
    assert.equal(eta.basis, 'sla');
    assert.equal(eta.confidence, 'high');
    assert.equal(eta.stageCompletion.toISOString(), '2026-12-02T12:00:00.000Z');
    assert.equal(eta.activation.toISOString(), '2026-12-03T12:00:00.000Z');
  });

  it('prioritizes manager_override over blocker and unknown when stuck without override', () => {
    const override = computeEta({
      stages,
      currentStage: stages[1],
      stageEnteredAt: hoursAgo(70),
      blocker: { since: hoursAgo(10), typicalResolutionHours: 24, estimatedResolutionAt: '2026-12-05T00:00:00.000Z' },
      health: { isStuck: true },
    });
    assert.equal(override.basis, 'manager_override');
    assert.equal(override.confidence, 'low');

    const unknown = computeEta({
      stages,
      currentStage: stages[1],
      stageEnteredAt: hoursAgo(70),
      health: { isStuck: true, ownerOfDelay: 'customer' },
    });
    assert.equal(unknown.basis, 'unknown');
    assert.equal(unknown.stageCompletion, null);
    assert.match(getEtaDisplayText(unknown, { ownerOfDelay: 'customer' }), /confirm a date/i);
  });
});

describe('workflowValidator', () => {
  it('validates complete workflow and rejects missing slaHours or non-last terminal', () => {
    const okWf = {
      stages: [
        { key: 'received', order: 1, name: 'Received', customerDescription: 'Got it', slaHours: 24, isTerminal: false },
        { key: 'active', order: 2, name: 'Active', customerDescription: 'Live', slaHours: null, isTerminal: true },
      ],
    };
    assert.equal(validateWorkflowForPublish(okWf).valid, true);

    const badWf = {
      stages: [
        { key: 'received', order: 1, name: 'Received', customerDescription: '', slaHours: null, isTerminal: true },
        { key: 'received', order: 3, name: 'Next', customerDescription: 'Next', slaHours: 12, isTerminal: false },
      ],
    };
    const res = validateWorkflowForPublish(badWf);
    assert.equal(res.valid, false);
    assert.ok(res.problems.length >= 3);
  });
});
