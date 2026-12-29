import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_TODAY,
  HOLDABLE_STAGES,
  OrderStage,
  ServiceCode,
} from '../shared/config.ts';
import { isValidIsoDate } from '../shared/dates.ts';
import {
  type HistoryEntry,
  type OrderRecord,
  normalizeEmail,
  normalizeReference,
} from '../shared/domain.ts';

export interface RawSeedOrder {
  reference: string;
  customerName: string;
  email: string;
  service: ServiceCode;
  receivedOn: string;
  stage: OrderStage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
}

interface OrderRow {
  reference: string;
  customer_name: string;
  email: string;
  raw_email: string;
  service: ServiceCode;
  received_on: string;
  stage: OrderStage;
  stage_since: string;
  needed_by: string | null;
  held_from: OrderStage | null;
  hold_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface HistoryRow {
  id: number;
  order_reference: string;
  action: HistoryEntry['action'];
  from_stage: OrderStage | null;
  to_stage: OrderStage;
  reason: string | null;
  note: string | null;
  actor: string;
  changed_at: string;
}

export function resolveAppToday(): string {
  const envDate = process.env.PAPERTRAIL_TODAY?.trim();
  if (envDate && isValidIsoDate(envDate)) {
    return envDate;
  }
  return DEFAULT_TODAY;
}

export function mapOrderRow(row: OrderRow): OrderRecord {
  return {
    reference: row.reference,
    customerName: row.customer_name,
    email: row.email,
    rawEmail: row.raw_email,
    service: row.service,
    receivedOn: row.received_on,
    stage: row.stage,
    stageSince: row.stage_since,
    neededBy: row.needed_by,
    heldFrom: row.held_from,
    holdReason: row.hold_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapHistoryRow(row: HistoryRow): HistoryEntry {
  return {
    id: row.id,
    orderReference: row.order_reference,
    action: row.action,
    fromStage: row.from_stage,
    toStage: row.to_stage,
    reason: row.reason,
    note: row.note,
    actor: row.actor,
    changedAt: row.changed_at,
  };
}

export function openDatabase(dbPath?: string): Database.Database {
  const resolvedPath =
    dbPath ?? process.env.DATABASE_PATH ?? path.resolve(process.cwd(), 'data', 'papertrail.db');

  if (resolvedPath !== ':memory:') {
    const dir = path.dirname(resolvedPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initializeSchema(db);
  return db;
}

export function initializeSchema(db: Database.Database): void {
  const stageEnum = Object.values(OrderStage)
    .map((s) => `'${s}'`)
    .join(', ');
  const holdableEnum = HOLDABLE_STAGES.map((s) => `'${s}'`).join(', ');
  const serviceEnum = Object.values(ServiceCode)
    .map((s) => `'${s}'`)
    .join(', ');

  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      reference TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      raw_email TEXT NOT NULL,
      service TEXT NOT NULL CHECK (service IN (${serviceEnum})),
      received_on TEXT NOT NULL,
      stage TEXT NOT NULL CHECK (stage IN (${stageEnum})),
      stage_since TEXT NOT NULL,
      needed_by TEXT,
      held_from TEXT CHECK (held_from IS NULL OR held_from IN (${holdableEnum})),
      hold_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (
        (stage = 'ON_HOLD' AND held_from IS NOT NULL)
        OR (stage != 'ON_HOLD' AND held_from IS NULL)
      )
    );

    CREATE INDEX IF NOT EXISTS idx_orders_stage ON orders(stage);
    CREATE INDEX IF NOT EXISTS idx_orders_lookup ON orders(reference, email);

    CREATE TABLE IF NOT EXISTS order_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_reference TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('IMPORTED', 'CREATED', 'ADVANCED', 'HELD', 'RELEASED_HOLD', 'HOLD_REASON_UPDATED')),
      from_stage TEXT,
      to_stage TEXT NOT NULL,
      reason TEXT,
      note TEXT,
      actor TEXT NOT NULL,
      changed_at TEXT NOT NULL,
      FOREIGN KEY (order_reference) REFERENCES orders(reference) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_order_history_ref ON order_history(order_reference, id DESC);
  `);
}

export function loadSampleOrdersFromFile(
  filePath = path.resolve(process.cwd(), 'data', 'orders.json'),
): RawSeedOrder[] {
  const contents = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(contents) as RawSeedOrder[];
}

/**
 * Seeds orders idempotently. Existing orders are left untouched so operator changes persist across restarts.
 */
export function seedOrders(
  db: Database.Database,
  rows: RawSeedOrder[],
  options?: { reset?: boolean },
): { inserted: number; skipped: number } {
  const now = new Date().toISOString();

  const insertOrder = db.prepare(`
    INSERT OR IGNORE INTO orders (
      reference, customer_name, email, raw_email, service, received_on,
      stage, stage_since, needed_by, held_from, hold_reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO order_history (
      order_reference, action, from_stage, to_stage, reason, note, actor, changed_at
    ) VALUES (?, 'IMPORTED', NULL, ?, ?, ?, 'System import', ?)
  `);

  const run = db.transaction(() => {
    if (options?.reset) {
      db.prepare('DELETE FROM order_history').run();
      db.prepare('DELETE FROM orders').run();
    }

    let inserted = 0;
    let skipped = 0;

    for (const item of rows) {
      const ref = normalizeReference(item.reference);
      const email = normalizeEmail(item.email);
      const rawEmail = item.email;
      const result = insertOrder.run(
        ref,
        item.customerName.trim(),
        email,
        rawEmail,
        item.service,
        item.receivedOn,
        item.stage,
        item.stageSince,
        item.neededBy,
        item.heldFrom,
        item.holdReason,
        now,
        now,
      );

      if (result.changes > 0) {
        inserted += 1;
        const notes: string[] = ['Imported from spreadsheet (orders.json)'];
        if (rawEmail !== email) {
          notes.push(`email normalized from "${rawEmail}"`);
        }
        if (item.stage === OrderStage.ON_HOLD && !item.holdReason?.trim()) {
          notes.push('legacy row missing hold reason');
        }
        insertHistory.run(
          ref,
          item.stage,
          item.holdReason,
          notes.join(' · '),
          `${item.stageSince}T09:00:00.000Z`,
        );
      } else {
        skipped += 1;
      }
    }

    return { inserted, skipped };
  });

  return run();
}

export function getAllOrders(db: Database.Database): OrderRecord[] {
  const rows = db
    .prepare('SELECT * FROM orders ORDER BY reference ASC')
    .all() as OrderRow[];
  return rows.map(mapOrderRow);
}

export function getOrderByReference(
  db: Database.Database,
  reference: string,
): OrderRecord | null {
  const row = db
    .prepare('SELECT * FROM orders WHERE reference = ?')
    .get(normalizeReference(reference)) as OrderRow | undefined;
  return row ? mapOrderRow(row) : null;
}

export function getOrderByReferenceAndEmail(
  db: Database.Database,
  reference: string,
  email: string,
): OrderRecord | null {
  const row = db
    .prepare('SELECT * FROM orders WHERE reference = ? AND email = ?')
    .get(normalizeReference(reference), normalizeEmail(email)) as OrderRow | undefined;
  return row ? mapOrderRow(row) : null;
}

export function getOrderHistory(
  db: Database.Database,
  reference: string,
): HistoryEntry[] {
  const rows = db
    .prepare(
      'SELECT * FROM order_history WHERE order_reference = ? ORDER BY id DESC',
    )
    .all(normalizeReference(reference)) as HistoryRow[];
  return rows.map(mapHistoryRow);
}

export function getRecentHistory(
  db: Database.Database,
  limit = 100,
): HistoryEntry[] {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const rows = db
    .prepare('SELECT * FROM order_history ORDER BY id DESC LIMIT ?')
    .all(safeLimit) as HistoryRow[];
  return rows.map(mapHistoryRow);
}
