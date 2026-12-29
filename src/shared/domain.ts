import {
  AT_RISK_WINDOW_WORKING_DAYS,
  CUSTOMER_STAGE_SUMMARIES,
  HOLDABLE_STAGES,
  OrderStage,
  PIPELINE_STAGES,
  SERVICES,
  ServiceCode,
  STAGE_LABELS,
  STALE_HOLD_WORKING_DAYS,
} from './config.ts';
import { addWorkingDays, isWorkingDay, workingDaysBetween } from './dates.ts';

export type SlaStatus = 'LATE' | 'AT_RISK' | 'ON_TRACK' | 'DELIVERED';

export interface OrderRecord {
  reference: string;
  customerName: string;
  email: string;
  rawEmail: string;
  service: ServiceCode;
  receivedOn: string;
  stage: OrderStage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DataQualityFlag {
  code:
    | 'POSSIBLE_DUPLICATE'
    | 'MISSING_HOLD_REASON'
    | 'WEEKEND_RECEIPT'
    | 'EMAIL_NORMALIZED'
    | 'NEEDED_BEFORE_SLA';
  label: string;
  detail: string;
}

export interface EnrichedOrder extends OrderRecord {
  serviceLabel: string;
  stageLabel: string;
  heldFromLabel: string | null;
  targetWorkingDays: number;
  dueDate: string;
  daysUntilDue: number;
  daysInStage: number;
  slaStatus: SlaStatus;
  nextStage: OrderStage | null;
  canAdvance: boolean;
  canHold: boolean;
  canReleaseHold: boolean;
  isStaleHold: boolean;
  duplicateOf: string[];
  neededByDeltaFromSla: number | null;
  daysUntilNeededBy: number | null;
  flags: DataQualityFlag[];
}

export interface HistoryEntry {
  id: number;
  orderReference: string;
  action: 'IMPORTED' | 'CREATED' | 'ADVANCED' | 'HELD' | 'RELEASED_HOLD' | 'HOLD_REASON_UPDATED';
  fromStage: OrderStage | null;
  toStage: OrderStage;
  reason: string | null;
  note: string | null;
  actor: string;
  changedAt: string;
}

export interface CustomerOrderView {
  reference: string;
  serviceLabel: string;
  stage: OrderStage;
  stageLabel: string;
  heldFromLabel: string | null;
  summary: string;
  actionRequired: boolean;
  holdMessage: string | null;
  receivedOn: string;
  estimatedDate: string;
  neededBy: string | null;
  isDelivered: boolean;
  deliveredOn: string | null;
  completedSteps: number;
  steps: Array<{
    stage: OrderStage;
    label: string;
    state: 'completed' | 'current' | 'upcoming' | 'paused';
  }>;
  lastUpdatedDate: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeReference(reference: string): string {
  return reference.trim().toUpperCase();
}

export function getNextStage(stage: OrderStage): OrderStage | null {
  const index = PIPELINE_STAGES.indexOf(stage);
  if (index === -1 || index === PIPELINE_STAGES.length - 1) return null;
  return PIPELINE_STAGES[index + 1];
}

export function canAdvanceStage(stage: OrderStage): boolean {
  return getNextStage(stage) !== null;
}

export function canPlaceOnHold(stage: OrderStage): boolean {
  return HOLDABLE_STAGES.includes(stage);
}

export function canReleaseFromHold(stage: OrderStage, heldFrom: OrderStage | null): boolean {
  return stage === OrderStage.ON_HOLD && heldFrom !== null && HOLDABLE_STAGES.includes(heldFrom);
}

export function computeDueDate(receivedOn: string, service: ServiceCode): string {
  return addWorkingDays(receivedOn, SERVICES[service].targetWorkingDays);
}

export function evaluateSlaStatus(
  stage: OrderStage,
  dueDate: string,
  today: string,
): { slaStatus: SlaStatus; daysUntilDue: number } {
  const daysUntilDue = workingDaysBetween(today, dueDate);
  if (stage === OrderStage.DELIVERED) {
    return { slaStatus: 'DELIVERED', daysUntilDue };
  }
  if (daysUntilDue < 0) {
    return { slaStatus: 'LATE', daysUntilDue };
  }
  if (daysUntilDue <= AT_RISK_WINDOW_WORKING_DAYS) {
    return { slaStatus: 'AT_RISK', daysUntilDue };
  }
  return { slaStatus: 'ON_TRACK', daysUntilDue };
}

function duplicateFingerprint(order: OrderRecord): string {
  return `${order.email}|${order.service}|${order.receivedOn}`;
}

export function enrichOrders(orders: OrderRecord[], today: string): EnrichedOrder[] {
  const groups = new Map<string, string[]>();
  for (const order of orders) {
    const key = duplicateFingerprint(order);
    const list = groups.get(key) ?? [];
    list.push(order.reference);
    groups.set(key, list);
  }

  return orders.map((order) => {
    const serviceCfg = SERVICES[order.service];
    const dueDate = computeDueDate(order.receivedOn, order.service);
    const { slaStatus, daysUntilDue } = evaluateSlaStatus(order.stage, dueDate, today);
    const daysInStage = Math.max(0, workingDaysBetween(order.stageSince, today));
    const nextStage = getNextStage(order.stage);
    const duplicateGroup = groups.get(duplicateFingerprint(order)) ?? [];
    const duplicateOf = duplicateGroup.filter((ref) => ref !== order.reference);
    const neededByDeltaFromSla = order.neededBy
      ? workingDaysBetween(order.neededBy, dueDate)
      : null;
    const daysUntilNeededBy = order.neededBy
      ? workingDaysBetween(today, order.neededBy)
      : null;

    const isStaleHold =
      order.stage === OrderStage.ON_HOLD && daysInStage >= STALE_HOLD_WORKING_DAYS;

    const flags: DataQualityFlag[] = [];
    if (duplicateOf.length > 0) {
      flags.push({
        code: 'POSSIBLE_DUPLICATE',
        label: `Possible duplicate of ${duplicateOf.join(', ')}`,
        detail: 'Same email, service, and receipt date. Kept both records for manual verification.',
      });
    }
    if (order.stage === OrderStage.ON_HOLD && !order.holdReason?.trim()) {
      flags.push({
        code: 'MISSING_HOLD_REASON',
        label: 'Hold reason missing',
        detail: 'Imported from legacy spreadsheet without a recorded hold reason.',
      });
    }
    if (!isWorkingDay(order.receivedOn)) {
      flags.push({
        code: 'WEEKEND_RECEIPT',
        label: 'Received on weekend',
        detail: 'Day 1 starts on the following Monday working day.',
      });
    }
    if (order.rawEmail !== order.email) {
      flags.push({
        code: 'EMAIL_NORMALIZED',
        label: 'Email normalized',
        detail: `Original import value "${order.rawEmail}" was trimmed and lowercased.`,
      });
    }
    if (
      order.stage !== OrderStage.DELIVERED &&
      neededByDeltaFromSla !== null &&
      neededByDeltaFromSla > 0
    ) {
      flags.push({
        code: 'NEEDED_BEFORE_SLA',
        label: `Needed ${neededByDeltaFromSla} wd before SLA`,
        detail: `Customer requested ${order.neededBy}, which is earlier than the standard target (${dueDate}).`,
      });
    }

    return {
      ...order,
      serviceLabel: serviceCfg.label,
      stageLabel: STAGE_LABELS[order.stage],
      heldFromLabel: order.heldFrom ? STAGE_LABELS[order.heldFrom] : null,
      targetWorkingDays: serviceCfg.targetWorkingDays,
      dueDate,
      daysUntilDue,
      daysInStage,
      slaStatus,
      nextStage,
      canAdvance: canAdvanceStage(order.stage),
      canHold: canPlaceOnHold(order.stage),
      canReleaseHold: canReleaseFromHold(order.stage, order.heldFrom),
      isStaleHold,
      duplicateOf,
      neededByDeltaFromSla,
      daysUntilNeededBy,
      flags,
    };
  });
}

/**
 * Produces a strictly allowlisted customer-safe projection.
 * Deliberately excludes internal SLA risk tags, overdue counts, staff actor names,
 * duplicate warnings, and raw internal notes.
 */
export function toCustomerOrderView(order: OrderRecord, today: string): CustomerOrderView {
  const serviceCfg = SERVICES[order.service];
  const dueDate = computeDueDate(order.receivedOn, order.service);
  const isDelivered = order.stage === OrderStage.DELIVERED;
  const isHeld = order.stage === OrderStage.ON_HOLD;
  const activeStage = isHeld && order.heldFrom ? order.heldFrom : order.stage;
  const activeIndex = Math.max(0, PIPELINE_STAGES.indexOf(activeStage));

  const steps = PIPELINE_STAGES.map((stage, idx) => {
    let state: 'completed' | 'current' | 'upcoming' | 'paused' = 'upcoming';
    if (isDelivered) {
      state = 'completed';
    } else if (idx < activeIndex) {
      state = 'completed';
    } else if (idx === activeIndex) {
      state = isHeld ? 'paused' : 'current';
    }
    return {
      stage,
      label: STAGE_LABELS[stage],
      state,
    };
  });

  const holdMessage = isHeld
    ? order.holdReason?.trim()
      ? `Reason: ${order.holdReason.trim()}. Please reply to our team referencing ${order.reference} if you need to send updated information.`
      : `Our team is reviewing a detail on your order and will contact you shortly. Quote ${order.reference} if you reach out.`
    : null;

  return {
    reference: order.reference,
    serviceLabel: serviceCfg.label,
    stage: order.stage,
    stageLabel: STAGE_LABELS[order.stage],
    heldFromLabel: order.heldFrom ? STAGE_LABELS[order.heldFrom] : null,
    summary: CUSTOMER_STAGE_SUMMARIES[order.stage],
    actionRequired: isHeld,
    holdMessage,
    receivedOn: order.receivedOn,
    estimatedDate: dueDate,
    neededBy: order.neededBy,
    isDelivered,
    deliveredOn: isDelivered ? order.stageSince : null,
    completedSteps: isDelivered ? PIPELINE_STAGES.length : activeIndex + 1,
    steps,
    lastUpdatedDate: order.stageSince <= today ? order.stageSince : today,
  };
}
