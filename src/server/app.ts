import type Database from 'better-sqlite3';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  AT_RISK_WINDOW_WORKING_DAYS,
  OrderStage,
  SERVICES,
  ServiceCode,
  STAGE_LABELS,
  TOP_QUEUE_LIMIT,
} from '../shared/config.ts';
import { isValidIsoDate } from '../shared/dates.ts';
import {
  canAdvanceStage,
  canPlaceOnHold,
  canReleaseFromHold,
  enrichOrders,
  getNextStage,
  normalizeEmail,
  normalizeReference,
  toCustomerOrderView,
} from '../shared/domain.ts';
import { buildMorningQueue } from '../shared/priority.ts';
import {
  getAllOrders,
  getOrderByReference,
  getOrderByReferenceAndEmail,
  getOrderHistory,
  getRecentHistory,
  resolveAppToday,
} from './db.ts';

const actorSchema = z
  .string()
  .trim()
  .min(1, 'Please enter your name so this change can be recorded in the history.')
  .max(80, 'Name must be 80 characters or fewer.');

const holdReasonSchema = z
  .string()
  .trim()
  .min(3, 'A hold reason of at least 3 characters is required.')
  .max(300, 'Hold reason must be 300 characters or fewer.');

const noteSchema = z
  .string()
  .trim()
  .max(300, 'Note must be 300 characters or fewer.')
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null));

const advanceBodySchema = z.object({
  actor: actorSchema,
  note: noteSchema,
});

const holdBodySchema = z.object({
  actor: actorSchema,
  reason: holdReasonSchema,
});

const releaseHoldBodySchema = z.object({
  actor: actorSchema,
  note: noteSchema,
});

const holdReasonUpdateSchema = z.object({
  actor: actorSchema,
  reason: holdReasonSchema,
});

const transitionBodySchema = z.object({
  actor: actorSchema,
  targetStage: z.nativeEnum(OrderStage),
  reason: z.string().trim().max(300).optional(),
  note: noteSchema,
});

const createOrderBodySchema = z.object({
  customerName: z.string().trim().min(2, 'Customer name is required.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  service: z.nativeEnum(ServiceCode),
  receivedOn: z
    .string()
    .trim()
    .refine(isValidIsoDate, 'Received date must be a valid YYYY-MM-DD date.')
    .optional(),
  neededBy: z
    .string()
    .trim()
    .refine(isValidIsoDate, 'Needed-by date must be a valid YYYY-MM-DD date.')
    .nullable()
    .optional(),
  actor: actorSchema,
});

function nextOrderReference(db: Database.Database): string {
  const rows = db
    .prepare("SELECT reference FROM orders WHERE reference LIKE 'PT-%'")
    .all() as Array<{ reference: string }>;
  let maxNum = 1000;
  for (const row of rows) {
    const match = /^PT-(\d+)$/.exec(row.reference);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PT-${maxNum + 1}`;
}

function sendValidationError(res: Response, error: z.ZodError): void {
  const first = error.issues[0];
  res.status(400).json({
    error: first?.message ?? 'Invalid request body.',
    details: error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    })),
  });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface CreateAppOptions {
  db: Database.Database;
  today?: string;
}

export function createApp({ db, today = resolveAppToday() }: CreateAppOptions): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/meta', (_req: Request, res: Response) => {
    res.json({
      today,
      atRiskWindowWorkingDays: AT_RISK_WINDOW_WORKING_DAYS,
      topQueueLimit: TOP_QUEUE_LIMIT,
      services: Object.values(SERVICES),
      stages: Object.values(OrderStage).map((stage) => ({
        stage,
        label: STAGE_LABELS[stage],
      })),
    });
  });

  app.get('/api/orders', (req: Request, res: Response) => {
    const rawStage = typeof req.query.stage === 'string' ? req.query.stage.trim().toUpperCase() : '';
    const rawRisk = typeof req.query.risk === 'string' ? req.query.risk.trim().toUpperCase() : '';
    const rawService =
      typeof req.query.service === 'string' ? req.query.service.trim().toUpperCase() : '';
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let orders = enrichOrders(getAllOrders(db), today);
    const summary = {
      total: orders.length,
      open: orders.filter((o) => o.stage !== OrderStage.DELIVERED).length,
      late: orders.filter((o) => o.slaStatus === 'LATE').length,
      atRisk: orders.filter((o) => o.slaStatus === 'AT_RISK').length,
      onHold: orders.filter((o) => o.stage === OrderStage.ON_HOLD).length,
      delivered: orders.filter((o) => o.stage === OrderStage.DELIVERED).length,
      flagged: orders.filter((o) => o.flags.length > 0).length,
    };

    if (rawStage && rawStage !== 'ALL') {
      if (!Object.values(OrderStage).includes(rawStage as OrderStage)) {
        res.status(400).json({ error: `Unknown stage filter "${rawStage}".` });
        return;
      }
      orders = orders.filter((o) => o.stage === rawStage);
    }

    if (rawRisk && rawRisk !== 'ALL') {
      if (rawRisk === 'LATE_OR_AT_RISK') {
        orders = orders.filter((o) => o.slaStatus === 'LATE' || o.slaStatus === 'AT_RISK');
      } else if (['LATE', 'AT_RISK', 'ON_TRACK', 'DELIVERED'].includes(rawRisk)) {
        orders = orders.filter((o) => o.slaStatus === rawRisk);
      } else {
        res.status(400).json({ error: `Unknown risk filter "${rawRisk}".` });
        return;
      }
    }

    if (rawService && rawService !== 'ALL') {
      if (!Object.values(ServiceCode).includes(rawService as ServiceCode)) {
        res.status(400).json({ error: `Unknown service filter "${rawService}".` });
        return;
      }
      orders = orders.filter((o) => o.service === rawService);
    }

    if (query) {
      orders = orders.filter(
        (o) =>
          o.reference.toLowerCase().includes(query) ||
          o.customerName.toLowerCase().includes(query) ||
          o.email.toLowerCase().includes(query),
      );
    }

    res.json({ today, summary, orders });
  });

  app.get('/api/orders/priority', (req: Request, res: Response) => {
    const parsedLimit =
      typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : TOP_QUEUE_LIMIT;
    const limit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(50, parsedLimit))
      : TOP_QUEUE_LIMIT;

    const enriched = enrichOrders(getAllOrders(db), today);
    const queue = buildMorningQueue(enriched, limit);
    res.json({ today, ...queue });
  });

  app.get('/api/orders/:reference', (req: Request, res: Response) => {
    const ref = normalizeReference(String(req.params.reference ?? ''));
    const all = enrichOrders(getAllOrders(db), today);
    const order = all.find((item) => item.reference === ref);
    if (!order) {
      res.status(404).json({ error: `Order ${ref} not found.` });
      return;
    }
    const history = getOrderHistory(db, ref);
    res.json({ today, order, history });
  });

  app.post('/api/orders', (req: Request, res: Response) => {
    const parsed = createOrderBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { customerName, email, service, actor } = parsed.data;
    const receivedOn = parsed.data.receivedOn ?? today;
    const neededBy = parsed.data.neededBy ?? null;
    const normalizedEmail = normalizeEmail(email);
    const now = new Date().toISOString();

    const createdRef = db.transaction(() => {
      const reference = nextOrderReference(db);
      db.prepare(`
        INSERT INTO orders (
          reference, customer_name, email, raw_email, service, received_on,
          stage, stage_since, needed_by, held_from, hold_reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
      `).run(
        reference,
        customerName,
        normalizedEmail,
        email,
        service,
        receivedOn,
        OrderStage.RECEIVED,
        receivedOn,
        neededBy,
        now,
        now,
      );

      db.prepare(`
        INSERT INTO order_history (
          order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
        ) VALUES (?, 'CREATED', NULL, ?, NULL, ?, ?, ?)
      `).run(
        reference,
        OrderStage.RECEIVED,
        `Created for ${SERVICES[service].label}`,
        actor,
        now,
      );

      return reference;
    })();

    const enriched = enrichOrders(getAllOrders(db), today);
    const order = enriched.find((item) => item.reference === createdRef)!;
    const history = getOrderHistory(db, createdRef);
    res.status(201).json({ order, history });
  });

  app.post('/api/orders/:reference/advance', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = advanceBodySchema.safeParse(req.body);
      if (!parsed.success) {
        sendValidationError(res, parsed.error);
        return;
      }

      const ref = normalizeReference(String(req.params.reference ?? ''));
      const now = new Date().toISOString();

      db.transaction(() => {
        const order = getOrderByReference(db, ref);
        if (!order) {
          throw new HttpError(404, `Order ${ref} not found.`);
        }
        if (order.stage === OrderStage.ON_HOLD) {
          throw new HttpError(
            409,
            'Cannot advance an order while it is on hold. Release the hold first.',
          );
        }
        if (order.stage === OrderStage.DELIVERED) {
          throw new HttpError(409, 'Order is already delivered and cannot move further.');
        }
        const nextStage = getNextStage(order.stage);
        if (!nextStage || !canAdvanceStage(order.stage)) {
          throw new HttpError(409, `Cannot advance order from stage ${order.stage}.`);
        }

        db.prepare(`
          UPDATE orders
          SET stage = ?, stage_since = ?, updated_at = ?
          WHERE reference = ?
        `).run(nextStage, today, now, ref);

        db.prepare(`
          INSERT INTO order_history (
            order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
          ) VALUES (?, 'ADVANCED', ?, ?, NULL, ?, ?, ?)
        `).run(ref, order.stage, nextStage, parsed.data.note, parsed.data.actor, now);
      })();

      const enriched = enrichOrders(getAllOrders(db), today);
      const order = enriched.find((item) => item.reference === ref)!;
      const history = getOrderHistory(db, ref);
      res.json({ order, history });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:reference/hold', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = holdBodySchema.safeParse(req.body);
      if (!parsed.success) {
        sendValidationError(res, parsed.error);
        return;
      }

      const ref = normalizeReference(String(req.params.reference ?? ''));
      const now = new Date().toISOString();

      db.transaction(() => {
        const order = getOrderByReference(db, ref);
        if (!order) {
          throw new HttpError(404, `Order ${ref} not found.`);
        }
        if (order.stage === OrderStage.DELIVERED) {
          throw new HttpError(409, 'Delivered orders cannot be placed on hold.');
        }
        if (order.stage === OrderStage.ON_HOLD) {
          throw new HttpError(409, 'Order is already on hold.');
        }
        if (!canPlaceOnHold(order.stage)) {
          throw new HttpError(409, `Orders in ${order.stage} cannot be placed on hold.`);
        }

        db.prepare(`
          UPDATE orders
          SET stage = ?, held_from = ?, hold_reason = ?, stage_since = ?, updated_at = ?
          WHERE reference = ?
        `).run(OrderStage.ON_HOLD, order.stage, parsed.data.reason, today, now, ref);

        db.prepare(`
          INSERT INTO order_history (
            order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
          ) VALUES (?, 'HELD', ?, ?, ?, NULL, ?, ?)
        `).run(
          ref,
          order.stage,
          OrderStage.ON_HOLD,
          parsed.data.reason,
          parsed.data.actor,
          now,
        );
      })();

      const enriched = enrichOrders(getAllOrders(db), today);
      const order = enriched.find((item) => item.reference === ref)!;
      const history = getOrderHistory(db, ref);
      res.json({ order, history });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/orders/:reference/release-hold',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = releaseHoldBodySchema.safeParse(req.body);
        if (!parsed.success) {
          sendValidationError(res, parsed.error);
          return;
        }

        const ref = normalizeReference(String(req.params.reference ?? ''));
        const now = new Date().toISOString();

        db.transaction(() => {
          const order = getOrderByReference(db, ref);
          if (!order) {
            throw new HttpError(404, `Order ${ref} not found.`);
          }
          if (!canReleaseFromHold(order.stage, order.heldFrom)) {
            throw new HttpError(409, 'Order is not currently on hold.');
          }

          db.prepare(`
            UPDATE orders
            SET stage = ?, held_from = NULL, hold_reason = NULL, stage_since = ?, updated_at = ?
            WHERE reference = ?
          `).run(order.heldFrom, today, now, ref);

          db.prepare(`
            INSERT INTO order_history (
              order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
            ) VALUES (?, 'RELEASED_HOLD', ?, ?, NULL, ?, ?, ?)
          `).run(
            ref,
            OrderStage.ON_HOLD,
            order.heldFrom,
            parsed.data.note ?? `Returned to ${STAGE_LABELS[order.heldFrom!]}`,
            parsed.data.actor,
            now,
          );
        })();

        const enriched = enrichOrders(getAllOrders(db), today);
        const order = enriched.find((item) => item.reference === ref)!;
        const history = getOrderHistory(db, ref);
        res.json({ order, history });
      } catch (err) {
        next(err);
      }
    },
  );

  app.patch(
    '/api/orders/:reference/hold-reason',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = holdReasonUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
          sendValidationError(res, parsed.error);
          return;
        }

        const ref = normalizeReference(String(req.params.reference ?? ''));
        const now = new Date().toISOString();

        db.transaction(() => {
          const order = getOrderByReference(db, ref);
          if (!order) {
            throw new HttpError(404, `Order ${ref} not found.`);
          }
          if (order.stage !== OrderStage.ON_HOLD) {
            throw new HttpError(409, 'Hold reason can only be updated while an order is on hold.');
          }

          db.prepare(`
            UPDATE orders SET hold_reason = ?, updated_at = ? WHERE reference = ?
          `).run(parsed.data.reason, now, ref);

          db.prepare(`
            INSERT INTO order_history (
              order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
            ) VALUES (?, 'HOLD_REASON_UPDATED', ?, ?, ?, ?, ?, ?)
          `).run(
            ref,
            OrderStage.ON_HOLD,
            OrderStage.ON_HOLD,
            parsed.data.reason,
            order.holdReason ? 'Updated hold reason' : 'Recorded missing legacy hold reason',
            parsed.data.actor,
            now,
          );
        })();

        const enriched = enrichOrders(getAllOrders(db), today);
        const order = enriched.find((item) => item.reference === ref)!;
        const history = getOrderHistory(db, ref);
        res.json({ order, history });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * Guarded direct-transition endpoint: rejects stage skipping, backwards moves,
   * holding Delivered orders, or placing holds without a reason.
   */
  app.post(
    '/api/orders/:reference/transition',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = transitionBodySchema.safeParse(req.body);
        if (!parsed.success) {
          sendValidationError(res, parsed.error);
          return;
        }

        const ref = normalizeReference(String(req.params.reference ?? ''));
        const { targetStage, actor, reason, note } = parsed.data;
        const now = new Date().toISOString();

        db.transaction(() => {
          const order = getOrderByReference(db, ref);
          if (!order) {
            throw new HttpError(404, `Order ${ref} not found.`);
          }

          if (targetStage === OrderStage.ON_HOLD) {
            if (!canPlaceOnHold(order.stage)) {
              throw new HttpError(409, 'Delivered or already held orders cannot be put on hold.');
            }
            if (!reason || reason.trim().length < 3) {
              throw new HttpError(400, 'A hold reason of at least 3 characters is required.');
            }
            db.prepare(`
              UPDATE orders
              SET stage = ?, held_from = ?, hold_reason = ?, stage_since = ?, updated_at = ?
              WHERE reference = ?
            `).run(OrderStage.ON_HOLD, order.stage, reason.trim(), today, now, ref);
            db.prepare(`
              INSERT INTO order_history (
                order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
              ) VALUES (?, 'HELD', ?, ?, ?, ?, ?, ?)
            `).run(ref, order.stage, OrderStage.ON_HOLD, reason.trim(), note, actor, now);
            return;
          }

          if (order.stage === OrderStage.ON_HOLD) {
            if (targetStage !== order.heldFrom) {
              throw new HttpError(
                409,
                `On-hold orders must return to their previous stage (${order.heldFrom}).`,
              );
            }
            db.prepare(`
              UPDATE orders
              SET stage = ?, held_from = NULL, hold_reason = NULL, stage_since = ?, updated_at = ?
              WHERE reference = ?
            `).run(order.heldFrom, today, now, ref);
            db.prepare(`
              INSERT INTO order_history (
                order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
              ) VALUES (?, 'RELEASED_HOLD', ?, ?, NULL, ?, ?, ?)
            `).run(ref, OrderStage.ON_HOLD, order.heldFrom, note, actor, now);
            return;
          }

          const allowedNext = getNextStage(order.stage);
          if (targetStage !== allowedNext) {
            throw new HttpError(
              409,
              allowedNext
                ? `Invalid move from ${order.stage} to ${targetStage}. Orders must advance one step at a time (next allowed: ${allowedNext}).`
                : `Order is already in ${order.stage} and cannot move to ${targetStage}.`,
            );
          }

          db.prepare(`
            UPDATE orders SET stage = ?, stage_since = ?, updated_at = ? WHERE reference = ?
          `).run(targetStage, today, now, ref);
          db.prepare(`
            INSERT INTO order_history (
              order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
            ) VALUES (?, 'ADVANCED', ?, ?, NULL, ?, ?, ?)
          `).run(ref, order.stage, targetStage, note, actor, now);
        })();

        const enriched = enrichOrders(getAllOrders(db), today);
        const order = enriched.find((item) => item.reference === ref)!;
        const history = getOrderHistory(db, ref);
        res.json({ order, history });
      } catch (err) {
        next(err);
      }
    },
  );

  app.get('/api/history', (req: Request, res: Response) => {
    const parsedLimit =
      typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 100;
    const entries = getRecentHistory(db, Number.isFinite(parsedLimit) ? parsedLimit : 100);
    res.json({ today, entries });
  });

  /**
   * Public customer status lookup.
   * Requires both reference and matching email, returns generic 404 on mismatch,
   * and returns only an allowlisted plain-English projection.
   */
  app.get('/api/customer/status', (req: Request, res: Response) => {
    const rawRef = typeof req.query.reference === 'string' ? req.query.reference : '';
    const rawEmail = typeof req.query.email === 'string' ? req.query.email : '';

    const reference = normalizeReference(rawRef);
    const email = normalizeEmail(rawEmail);

    if (!reference || !email) {
      res.status(400).json({ error: 'Please enter both your order reference and email address.' });
      return;
    }

    const order = getOrderByReferenceAndEmail(db, reference, email);

    if (!order) {
      res.status(404).json({
        error: "We couldn't find an order matching that reference and email address.",
      });
      return;
    }

    res.json({
      status: toCustomerOrderView(order, today),
    });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.parse.failed'
    ) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Something went wrong while processing your request.' });
  });

  return app;
}
