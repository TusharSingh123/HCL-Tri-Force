import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackingView } from '../src/services/caseService.js';
import { createApp } from '../src/app.js';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../contracts/fixtures');

describe('contracts & tracking view', () => {
  it('verifies all mock RAG fixtures and sample PDF exist', async () => {
    const expected = [
      'rag-ingest.json',
      'rag-workflow-generate.json',
      'rag-explain.json',
      'rag-chat.json',
      'rag-summary.json',
      'sample-onboarding-policy.pdf',
    ];
    for (const file of expected) {
      const stat = await fs.stat(path.join(FIXTURES_DIR, file));
      assert.ok(stat.size > 0, `${file} should be non-empty`);
    }
  });

  it('builds canonical tracking view matching Section 6.5.1 shape', async () => {
    const wfFixture = JSON.parse(await fs.readFile(path.join(FIXTURES_DIR, 'rag-workflow-generate.json'), 'utf8'));
    const workflow = wfFixture.result.workflow;
    const now = new Date('2026-11-30T12:00:00.000Z');
    const app = {
      _id: '665f1c2e8a1b2c3d4e5f6a7b',
      applicationNumber: 'APP-2026-000123',
      status: 'active',
      currentStageKey: 'identity_review',
      stageEnteredAt: new Date('2026-11-26T09:00:00.000Z'),
      lastActivityAt: now,
      createdAt: new Date('2026-11-26T08:00:00.000Z'),
      completedAt: null,
      blocker: null,
      health: {
        isStuck: true,
        severity: 'medium',
        ownerOfDelay: 'customer',
        reasonCodes: ['CUSTOMER_ACTION_OVERDUE'],
      },
      eta: { stageCompletion: null, activation: null, confidence: 'low', basis: 'unknown' },
      explanation: {
        summary: 'In identity review.',
        whyStuckExplanation: 'Proof of address overdue.',
        source: 'rag',
        confidence: 0.86,
        generatedAt: now,
        citations: [],
      },
    };

    const action = {
      _id: 'act1',
      title: 'Upload Proof of address',
      description: 'Utility bill',
      status: 'overdue',
      toJSON() {
        return { id: 'act1', title: this.title, description: this.description, status: this.status };
      },
    };
    const events = [
      { _id: 'e1', type: 'stage_entered', stageKey: 'identity_review', title: 'Identity review started', description: null, createdAt: app.stageEnteredAt },
    ];

    const tracking = buildTrackingView(app, workflow, [action], events);
    assert.equal(tracking.application.applicationNumber, 'APP-2026-000123');
    assert.equal(tracking.progress.totalStages, 5);
    assert.equal(tracking.progress.currentStageOrder, 2);
    assert.equal(tracking.health.title, 'Waiting for you');
    assert.equal(tracking.health.explanation, 'Proof of address overdue.');
    assert.equal(tracking.nextStep.isActionRequiredFromCustomer, true);
    assert.ok(tracking.eta.displayText.length > 0);
  });

  it('serves /api/v1/config/public and 404 envelope from Express app', async () => {
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address();
      const pubRes = await fetch(`http://127.0.0.1:${port}/api/v1/config/public`);
      assert.equal(pubRes.status, 200);
      const pubBody = await pubRes.json();
      assert.equal(pubBody.success, true);
      assert.equal(pubBody.data.maxUploadMb, 5);

      const missRes = await fetch(`http://127.0.0.1:${port}/api/v1/nonexistent`);
      assert.equal(missRes.status, 404);
      const missBody = await missRes.json();
      assert.equal(missBody.success, false);
      assert.equal(missBody.error.code, 'NOT_FOUND');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
