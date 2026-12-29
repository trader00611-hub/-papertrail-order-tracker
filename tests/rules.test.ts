import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import {
  loadSampleOrdersFromFile,
  openDatabase,
  seedOrders,
} from '../src/server/db.ts';
import { OrderStage, ServiceCode } from '../src/shared/config.ts';
import { addWorkingDays, workingDaysBetween } from '../src/shared/dates.ts';
import {
  computeDueDate,
  enrichOrders,
  evaluateSlaStatus,
} from '../src/shared/domain.ts';
import { buildMorningQueue } from '../src/shared/priority.ts';
import { getAllOrders } from '../src/server/db.ts';

const TEST_TODAY = '2027-01-11';

describe('working-day due date math', () => {
  it('skips weekends when counting Day 1 after a Saturday receipt (PT-1006)', () => {
    expect(addWorkingDays('2027-01-02', 1)).toBe('2027-01-04');
    expect(computeDueDate('2027-01-02', ServiceCode.POLICE_CERT)).toBe('2027-01-15');
  });

  it('computes exact due dates and signed working-day deltas', () => {
    expect(computeDueDate('2026-12-24', ServiceCode.POLICE_CERT)).toBe('2027-01-07');
    expect(computeDueDate('2026-12-31', ServiceCode.APOSTILLE)).toBe('2027-01-11');
    expect(computeDueDate('2027-01-07', ServiceCode.FINGERPRINT)).toBe('2027-01-12');
    expect(workingDaysBetween('2027-01-08', '2027-01-11')).toBe(1);
    expect(workingDaysBetween('2027-01-11', '2027-01-07')).toBe(-2);
  });

  it('never flags delivered orders as late even after their due date (PT-1005)', () => {
    const result = evaluateSlaStatus(OrderStage.DELIVERED, '2026-12-30', TEST_TODAY);
    expect(result.slaStatus).toBe('DELIVERED');
  });

  it('marks due today and +2 working days as AT_RISK, +3 working days as ON_TRACK', () => {
    expect(evaluateSlaStatus(OrderStage.RECEIVED, '2027-01-11', TEST_TODAY).slaStatus).toBe(
      'AT_RISK',
    );
    expect(evaluateSlaStatus(OrderStage.RECEIVED, '2027-01-13', TEST_TODAY).slaStatus).toBe(
      'AT_RISK',
    );
    expect(evaluateSlaStatus(OrderStage.RECEIVED, '2027-01-14', TEST_TODAY).slaStatus).toBe(
      'ON_TRACK',
    );
  });
});

describe('messy sample data & Part 2 morning queue', () => {
  it('normalizes email, preserves duplicate pair, and flags legacy missing hold reason', () => {
    const db = openDatabase(':memory:');
    seedOrders(db, loadSampleOrdersFromFile());
    const enriched = enrichOrders(getAllOrders(db), TEST_TODAY);
    const byRef = new Map(enriched.map((o) => [o.reference, o]));

    expect(byRef.get('PT-1003')?.email).toBe('mei.tanaka@example.com');
    expect(byRef.get('PT-1007')?.duplicateOf).toEqual(['PT-1008']);
    expect(byRef.get('PT-1008')?.duplicateOf).toEqual(['PT-1007']);
    expect(
      byRef.get('PT-1009')?.flags.some((f) => f.code === 'MISSING_HOLD_REASON'),
    ).toBe(true);
    expect(byRef.get('PT-1006')?.flags.some((f) => f.code === 'WEEKEND_RECEIPT')).toBe(true);
    expect(byRef.get('PT-1011')?.flags.some((f) => f.code === 'NEEDED_BEFORE_SLA')).toBe(true);

    // SLA checks on sample set
    expect(byRef.get('PT-1001')?.slaStatus).toBe('LATE');
    expect(byRef.get('PT-1002')?.slaStatus).toBe('AT_RISK');
    expect(byRef.get('PT-1005')?.slaStatus).toBe('DELIVERED');
    expect(byRef.get('PT-1010')?.slaStatus).toBe('LATE');
    expect(byRef.get('PT-1012')?.slaStatus).toBe('LATE');

    db.close();
  });

  it('picks 10 open orders, excludes delivered, and defers fresh customer hold', () => {
    const db = openDatabase(':memory:');
    seedOrders(db, loadSampleOrdersFromFile());
    const enriched = enrichOrders(getAllOrders(db), TEST_TODAY);
    const queue = buildMorningQueue(enriched, 10);

    expect(queue.totalOpen).toBe(11);
    expect(queue.selected).toHaveLength(10);
    expect(queue.deferred).toHaveLength(1);
    expect(queue.selected.some((p) => p.order.reference === 'PT-1005')).toBe(false);
    expect(queue.deferred[0].order.reference).toBe('PT-1004');
    db.close();
  });
});

describe('API state-machine rules, audit history, and customer privacy', () => {
  let db: ReturnType<typeof openDatabase>;
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    seedOrders(db, loadSampleOrdersFromFile());
    const app = createApp({ db, today: TEST_TODAY });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    db.close();
  });

  it('rejects skipping stages, advancing while on hold, and advancing delivered orders', async () => {
    const skipRes = await fetch(`${baseUrl}/api/orders/PT-1003/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage: 'DELIVERED', actor: 'Tester' }),
    });
    expect(skipRes.status).toBe(409);

    const holdAdvRes = await fetch(`${baseUrl}/api/orders/PT-1004/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'Tester' }),
    });
    expect(holdAdvRes.status).toBe(409);

    const delAdvRes = await fetch(`${baseUrl}/api/orders/PT-1005/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'Tester' }),
    });
    expect(delAdvRes.status).toBe(409);
  });

  it('requires a reason to hold, blocks holding delivered orders, and restores heldFrom on release', async () => {
    const noReasonRes = await fetch(`${baseUrl}/api/orders/PT-1001/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'Meera', reason: '   ' }),
    });
    expect(noReasonRes.status).toBe(400);

    const holdDeliveredRes = await fetch(`${baseUrl}/api/orders/PT-1005/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'Meera', reason: 'Address check' }),
    });
    expect(holdDeliveredRes.status).toBe(409);

    const holdRes = await fetch(`${baseUrl}/api/orders/PT-1001/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'Meera', reason: 'Awaiting signed consent form' }),
    });
    expect(holdRes.status).toBe(200);
    const heldBody = (await holdRes.json()) as { order: { stage: string; heldFrom: string } };
    expect(heldBody.order.stage).toBe('ON_HOLD');
    expect(heldBody.order.heldFrom).toBe('SUBMITTED');

    const releaseRes = await fetch(`${baseUrl}/api/orders/PT-1001/release-hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'Meera' }),
    });
    expect(releaseRes.status).toBe(200);
    const releasedBody = (await releaseRes.json()) as {
      order: { stage: string; heldFrom: string | null };
      history: Array<{ action: string; actor: string; reason: string | null }>;
    };
    expect(releasedBody.order.stage).toBe('SUBMITTED');
    expect(releasedBody.order.heldFrom).toBeNull();
    expect(releasedBody.history[0].action).toBe('RELEASED_HOLD');
    expect(releasedBody.history[0].actor).toBe('Meera');
    expect(releasedBody.history[1].action).toBe('HELD');
    expect(releasedBody.history[1].reason).toBe('Awaiting signed consent form');
  });

  it('requires actor name on mutations', async () => {
    const res = await fetch(`${baseUrl}/api/orders/PT-1010/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('normalizes customer lookup email and hides internal operational fields', async () => {
    const okRes = await fetch(
      `${baseUrl}/api/customer/status?reference=pt-1003&email=${encodeURIComponent('  mei.tanaka@example.com ')}`,
    );
    expect(okRes.status).toBe(200);
    const payload = (await okRes.json()) as { status: Record<string, unknown> };
    expect(payload.status.reference).toBe('PT-1003');
    expect(payload.status).not.toHaveProperty('slaStatus');
    expect(payload.status).not.toHaveProperty('daysUntilDue');
    expect(payload.status).not.toHaveProperty('duplicateOf');
    expect(payload.status).not.toHaveProperty('flags');
    expect(payload.status).not.toHaveProperty('rawEmail');
    expect(payload.status).not.toHaveProperty('history');

    const badEmailRes = await fetch(
      `${baseUrl}/api/customer/status?reference=PT-1003&email=wrong@example.com`,
    );
    expect(badEmailRes.status).toBe(404);
  });
});
