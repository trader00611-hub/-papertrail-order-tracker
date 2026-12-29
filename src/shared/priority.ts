import { OrderStage, TOP_QUEUE_LIMIT } from './config.ts';
import type { EnrichedOrder } from './domain.ts';

export interface PriorityPick {
  rank: number;
  order: EnrichedOrder;
  score: number;
  primaryReason: string;
  factors: Array<{ label: string; points: number }>;
  selectedForToday: boolean;
}

export interface MorningQueueResult {
  limit: number;
  totalOpen: number;
  selected: PriorityPick[];
  deferred: PriorityPick[];
}

function effectiveDeadline(order: EnrichedOrder): string {
  if (order.neededBy && order.neededBy < order.dueDate) {
    return order.neededBy;
  }
  return order.dueDate;
}

function formatPrimaryReason(order: EnrichedOrder): string {
  if (order.slaStatus === 'LATE') {
    const overdue = Math.abs(order.daysUntilDue);
    const wdLabel = overdue === 1 ? '1 working day' : `${overdue} working days`;
    if (order.stage === OrderStage.ISSUED) {
      return `${wdLabel} overdue and already issued — ready to deliver`;
    }
    if (order.stage === OrderStage.ON_HOLD && !order.holdReason?.trim()) {
      return `${wdLabel} overdue on hold with no recorded reason (${order.daysInStage} wd stalled)`;
    }
    if (order.stage === OrderStage.ON_HOLD) {
      return `${wdLabel} overdue and on hold for ${order.daysInStage} working days`;
    }
    return `${wdLabel} overdue in ${order.stageLabel.toLowerCase()} stage`;
  }

  if (
    order.neededBy &&
    order.neededByDeltaFromSla !== null &&
    order.neededByDeltaFromSla > 0 &&
    order.daysUntilNeededBy !== null
  ) {
    const when =
      order.daysUntilNeededBy < 0
        ? `${Math.abs(order.daysUntilNeededBy)} wd past customer need date`
        : order.daysUntilNeededBy === 0
          ? 'needed today'
          : `needed in ${order.daysUntilNeededBy} wd`;
    return `${when} (${order.neededByDeltaFromSla} wd before standard SLA)`;
  }

  if (order.slaStatus === 'AT_RISK') {
    const when =
      order.daysUntilDue === 0
        ? 'Due today'
        : order.daysUntilDue === 1
          ? 'Due tomorrow'
          : `Due in ${order.daysUntilDue} working days`;
    if (order.duplicateOf.length > 0) {
      return `${when} — verify possible duplicate with ${order.duplicateOf.join(', ')} first`;
    }
    return `${when} — still in ${order.stageLabel.toLowerCase()}`;
  }

  if (order.stage === OrderStage.ON_HOLD && order.holdReason) {
    return `Waiting on hold (${order.daysInStage} wd): ${order.holdReason}`;
  }

  return `${order.daysUntilDue} working days until target date`;
}

/**
 * Part 2: Transparent morning triage ranking for the operations lead.
 * Ranks open (non-delivered) orders so the top 10 balance broken promises,
 * tight customer deadlines, quick wins, and stalled holds — while avoiding
 * wasting limited daily slots on freshly placed customer holds.
 */
export function buildMorningQueue(
  orders: EnrichedOrder[],
  limit = TOP_QUEUE_LIMIT,
): MorningQueueResult {
  const openOrders = orders.filter((order) => order.stage !== OrderStage.DELIVERED);

  const scored = openOrders.map((order) => {
    const factors: Array<{ label: string; points: number }> = [];

    if (order.slaStatus === 'LATE') {
      const overdue = Math.abs(order.daysUntilDue);
      factors.push({ label: `Past SLA due date (${overdue} wd)`, points: 50 + overdue * 6 });
    } else if (order.daysUntilDue === 0) {
      factors.push({ label: 'Due today', points: 30 });
    } else if (order.slaStatus === 'AT_RISK') {
      factors.push({ label: `Due in ${order.daysUntilDue} wd`, points: 20 });
    }

    if (order.daysUntilNeededBy !== null) {
      if (order.daysUntilNeededBy < 0) {
        factors.push({ label: 'Past customer needed-by date', points: 45 });
      } else if (order.daysUntilNeededBy <= 2) {
        factors.push({ label: `Customer needs within ${order.daysUntilNeededBy} wd`, points: 35 });
      } else if (order.neededByDeltaFromSla !== null && order.neededByDeltaFromSla > 0) {
        factors.push({
          label: `Needed ${order.neededByDeltaFromSla} wd before SLA`,
          points: 25,
        });
      }
    }

    if (order.stage === OrderStage.ISSUED) {
      factors.push({ label: 'Quick win: 1 step to delivered', points: 12 });
    } else if (order.stage === OrderStage.DOCS_CHECKED) {
      factors.push({ label: 'Ready to submit (docs checked)', points: 8 });
    }

    if (order.stage === OrderStage.ON_HOLD) {
      if (!order.holdReason?.trim()) {
        factors.push({ label: 'Missing hold reason needs triage', points: 10 });
      }
      if (order.isStaleHold) {
        factors.push({ label: `Stale hold (${order.daysInStage} wd)`, points: 18 });
      } else {
        factors.push({ label: `Recent hold (${order.daysInStage} wd) — likely awaiting customer`, points: -20 });
      }
    }

    if (order.duplicateOf.length > 0) {
      factors.push({ label: 'Possible duplicate needs check', points: 6 });
    }

    const score = factors.reduce((sum, f) => sum + f.points, 0);

    return {
      order,
      score,
      factors,
      primaryReason: formatPrimaryReason(order),
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const deadlineA = effectiveDeadline(a.order);
    const deadlineB = effectiveDeadline(b.order);
    if (deadlineA !== deadlineB) return deadlineA.localeCompare(deadlineB);
    if (a.order.stageSince !== b.order.stageSince) {
      return a.order.stageSince.localeCompare(b.order.stageSince);
    }
    return a.order.reference.localeCompare(b.order.reference);
  });

  const ranked: PriorityPick[] = scored.map((entry, idx) => ({
    rank: idx + 1,
    order: entry.order,
    score: entry.score,
    primaryReason: entry.primaryReason,
    factors: entry.factors,
    selectedForToday: idx < limit,
  }));

  return {
    limit,
    totalOpen: openOrders.length,
    selected: ranked.slice(0, limit),
    deferred: ranked.slice(limit),
  };
}
