import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ragClient, buildExplainFallback, buildChatFallback } from '../src/services/ragClient.js';
import { env } from '../src/config/env.js';
import { requireRole, requireServiceKey } from '../src/middleware/auth.js';
import { validate } from '../src/middleware/validate.js';
import { z } from 'zod';

describe('ragClient & fallbacks', () => {
  it('builds deterministic explain fallback when RAG fails', () => {
    const fb = buildExplainFallback({
      stage: { name: 'Identity review', customerDescription: 'We verify your ID.', customerNextAction: 'Upload ID' },
      blocker: { customerMessage: 'Your ID is blurry.' },
      health: { isStuck: true, ownerOfDelay: 'provider' },
      openActions: [{ status: 'open' }],
    });
    assert.equal(fb.source, 'fallback');
    assert.match(fb.summary, /Identity review/);
    assert.equal(fb.whyStuckExplanation, 'Your ID is blurry.');
    assert.equal(fb.isActionRequiredFromCustomer, true);
  });

  it('builds safe escalated chat fallback', () => {
    const fb = buildChatFallback();
    assert.equal(fb.escalated ?? fb.escalate, true);
    assert.equal(fb.escalationReason, 'assistant_unavailable');
  });

  it('filters out unknown applicationIds in generateSummary (mock mode)', async () => {
    const prevMode = env.ragMode;
    env.ragMode = 'mock';
    try {
      const res = await ragClient.generateSummary({
        scope: 'portfolio',
        policyScope: [],
        cases: [
          {
            applicationId: 'app-1',
            applicationNumber: 'APP-2026-000001',
            customerFirstName: 'Asha',
            stage: { key: 'identity_review', name: 'Identity review', slaHours: 48, ownerType: 'provider' },
            health: { isStuck: true, severity: 'high', ownerOfDelay: 'provider', reasonCodes: ['SLA_EXCEEDED'], elapsedHours: 100 },
            blocker: null,
            openActions: [],
            recentEvents: [],
          },
        ],
      });
      assert.ok(res.issues.every((i) => i.applicationId === 'app-1'));
      assert.ok(res.customerDrafts.every((d) => d.applicationId === 'app-1'));
    } finally {
      env.ragMode = prevMode;
    }
  });
});

describe('middleware RBAC, service key, and Zod strict validation', () => {
  it('requireRole rejects unauthorized roles with 403', () => {
    const mw = requireRole('admin');
    let err;
    mw({ user: { role: 'customer' } }, {}, (e) => {
      err = e;
    });
    assert.equal(err.status, 403);
    assert.equal(err.code, 'FORBIDDEN');
  });

  it('requireServiceKey rejects missing or wrong X-Service-Key with 401', () => {
    let err;
    requireServiceKey({ get: () => 'wrong' }, {}, (e) => {
      err = e;
    });
    assert.equal(err.status, 401);
  });

  it('validate rejects unknown fields on strict Zod schema', () => {
    const mw = validate(z.object({ name: z.string() }).strict());
    let err;
    mw({ body: { name: 'Asha', extra: 'nope' } }, {}, (e) => {
      err = e;
    });
    assert.equal(err.status, 400);
    assert.equal(err.code, 'VALIDATION_ERROR');
  });
});
