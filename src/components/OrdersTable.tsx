import { ChevronRight, Search, X } from 'lucide-react';
import { OrderStage, SERVICES, STAGE_LABELS } from '../shared/config.ts';
import {
  formatReadableDate,
  formatRelativeWorkingDays,
  formatShortDate,
} from '../shared/dates.ts';
import type { EnrichedOrder, SlaStatus } from '../shared/domain.ts';
import type { OrdersSummary } from '../client/api.ts';

interface OrdersTableProps {
  today: string;
  summary: OrdersSummary;
  orders: EnrichedOrder[];
  loading: boolean;
  error: string | null;
  stageFilter: string;
  riskFilter: string;
  serviceFilter: string;
  searchQuery: string;
  onStageFilterChange: (value: string) => void;
  onRiskFilterChange: (value: string) => void;
  onServiceFilterChange: (value: string) => void;
  onSearchQueryChange: (value: string) => void;
  onResetFilters: () => void;
  onSelectOrder: (reference: string) => void;
}

const RISK_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'LATE_OR_AT_RISK', label: 'Late or at risk' },
  { value: 'LATE', label: 'Late' },
  { value: 'AT_RISK', label: 'At risk' },
  { value: 'ON_TRACK', label: 'On track' },
  { value: 'DELIVERED', label: 'Delivered' },
];

const STAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All stages' },
  { value: OrderStage.RECEIVED, label: STAGE_LABELS[OrderStage.RECEIVED] },
  { value: OrderStage.DOCS_CHECKED, label: STAGE_LABELS[OrderStage.DOCS_CHECKED] },
  { value: OrderStage.SUBMITTED, label: STAGE_LABELS[OrderStage.SUBMITTED] },
  { value: OrderStage.ISSUED, label: STAGE_LABELS[OrderStage.ISSUED] },
  { value: OrderStage.ON_HOLD, label: STAGE_LABELS[OrderStage.ON_HOLD] },
  { value: OrderStage.DELIVERED, label: STAGE_LABELS[OrderStage.DELIVERED] },
];

function statusText(status: SlaStatus): { label: string; className: string } {
  switch (status) {
    case 'LATE':
      return { label: 'Late', className: 'text-[#B42318] font-semibold' };
    case 'AT_RISK':
      return { label: 'At risk', className: 'text-[#B54708] font-semibold' };
    case 'ON_TRACK':
      return { label: 'On track', className: 'text-[#067647] font-medium' };
    case 'DELIVERED':
      return { label: 'Delivered', className: 'text-[#667085] font-normal' };
  }
}

export function OrdersTable({
  today,
  summary,
  orders,
  loading,
  error,
  stageFilter,
  riskFilter,
  serviceFilter,
  searchQuery,
  onStageFilterChange,
  onRiskFilterChange,
  onServiceFilterChange,
  onSearchQueryChange,
  onResetFilters,
  onSelectOrder,
}: OrdersTableProps) {
  const hasActiveFilters =
    stageFilter !== 'ALL' ||
    riskFilter !== 'ALL' ||
    serviceFilter !== 'ALL' ||
    searchQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#101828]">
            Operations Orders
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Reference date: <span className="font-medium text-[#101828]">{formatReadableDate(today)}</span>
            <span aria-hidden="true" className="mx-2 text-[#98A2B3]">·</span>
            Working days Mon–Fri (Day 1 is the first working day after receipt)
          </p>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-[#0F4C5C] hover:text-[#0B3945] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {/* Compact single-row KPI summary strip */}
      <div className="grid grid-cols-2 divide-y divide-[#E4E7EC] rounded-lg border border-[#E4E7EC] bg-white sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        <button
          type="button"
          onClick={() => {
            onStageFilterChange('ALL');
            onRiskFilterChange('ALL');
          }}
          className="px-5 py-4 text-left transition-colors hover:bg-[#F9FAFB] cursor-pointer"
        >
          <div className="text-xs font-medium text-[#667085]">Open orders</div>
          <div className="mt-1 font-display text-2xl font-semibold text-[#101828] tabular-nums">
            {summary.open}
          </div>
          <div className="mt-0.5 text-xs text-[#667085] tabular-nums">
            {summary.total} total incl. delivered
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onStageFilterChange('ALL');
            onRiskFilterChange(riskFilter === 'LATE' ? 'ALL' : 'LATE');
          }}
          className={`px-5 py-4 text-left transition-colors cursor-pointer ${
            riskFilter === 'LATE' ? 'bg-[#FEF3F2]' : 'hover:bg-[#F9FAFB]'
          }`}
        >
          <div className="text-xs font-medium text-[#B42318]">Late</div>
          <div className="mt-1 font-display text-2xl font-semibold text-[#B42318] tabular-nums">
            {summary.late}
          </div>
          <div className="mt-0.5 text-xs text-[#667085]">Past due, undelivered</div>
        </button>

        <button
          type="button"
          onClick={() => {
            onStageFilterChange('ALL');
            onRiskFilterChange(riskFilter === 'AT_RISK' ? 'ALL' : 'AT_RISK');
          }}
          className={`px-5 py-4 text-left transition-colors cursor-pointer ${
            riskFilter === 'AT_RISK' ? 'bg-[#FFFAEB]' : 'hover:bg-[#F9FAFB]'
          }`}
        >
          <div className="text-xs font-medium text-[#B54708]">At risk</div>
          <div className="mt-1 font-display text-2xl font-semibold text-[#B54708] tabular-nums">
            {summary.atRisk}
          </div>
          <div className="mt-0.5 text-xs text-[#667085]">Due in 0–2 working days</div>
        </button>

        <button
          type="button"
          onClick={() => {
            onRiskFilterChange('ALL');
            onStageFilterChange(stageFilter === OrderStage.ON_HOLD ? 'ALL' : OrderStage.ON_HOLD);
          }}
          className={`px-5 py-4 text-left transition-colors cursor-pointer ${
            stageFilter === OrderStage.ON_HOLD ? 'bg-[#F2F4F7]' : 'hover:bg-[#F9FAFB]'
          }`}
        >
          <div className="text-xs font-medium text-[#475467]">On hold</div>
          <div className="mt-1 font-display text-2xl font-semibold text-[#101828] tabular-nums">
            {summary.onHold}
          </div>
          <div className="mt-0.5 text-xs text-[#667085]">Paused pending action</div>
        </button>

        <button
          type="button"
          onClick={() => {
            onStageFilterChange('ALL');
            onRiskFilterChange(riskFilter === 'DELIVERED' ? 'ALL' : 'DELIVERED');
          }}
          className={`px-5 py-4 text-left transition-colors cursor-pointer col-span-2 sm:col-span-1 ${
            riskFilter === 'DELIVERED' ? 'bg-[#F9FAFB]' : 'hover:bg-[#F9FAFB]'
          }`}
        >
          <div className="text-xs font-medium text-[#667085]">Delivered</div>
          <div className="mt-1 font-display text-2xl font-semibold text-[#475467] tabular-nums">
            {summary.delivered}
          </div>
          <div className="mt-0.5 text-xs text-[#667085] tabular-nums">
            {summary.flagged} flagged data notes
          </div>
        </button>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EAECF0]/80 p-1">
          {RISK_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onRiskFilterChange(opt.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                riskFilter === opt.value
                  ? 'bg-white text-[#101828] shadow-xs'
                  : 'text-[#475467] hover:text-[#101828]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search ref, name, or email"
              aria-label="Search orders"
              className="w-full rounded-lg border border-[#D0D5DD] bg-white py-2 pl-9 pr-3 text-sm text-[#101828] placeholder:text-[#667085] focus:border-[#0F4C5C] focus:outline-none sm:w-56"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => onStageFilterChange(e.target.value)}
            aria-label="Filter by stage"
            className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
          >
            {STAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={serviceFilter}
            onChange={(e) => onServiceFilterChange(e.target.value)}
            aria-label="Filter by service"
            className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
          >
            <option value="ALL">All services</option>
            {Object.values(SERVICES).map((service) => (
              <option key={service.code} value={service.code}>
                {service.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
          {error}
        </div>
      )}

      {/* Orders table */}
      <div className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EC] bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Due date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Notes</th>
                <th className="w-10 px-3 py-3" aria-label="Open" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECF0]">
              {loading &&
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-16 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-32 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-24 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-28 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-24 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-20 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-36 rounded bg-[#EAECF0]" />
                    </td>
                    <td className="px-3 py-3.5" />
                  </tr>
                ))}

              {!loading && orders.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-[#101828]">
                      No orders match the current filters
                    </p>
                    <p className="mt-1 text-sm text-[#667085]">
                      Try clearing your search or switching back to all statuses.
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={onResetFilters}
                        className="mt-4 rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </td>
                </tr>
              )}

              {!loading &&
                orders.map((order) => {
                  const status = statusText(order.slaStatus);
                  const rowTint =
                    order.slaStatus === 'LATE'
                      ? 'bg-[#FEF3F2]/35 hover:bg-[#FEF3F2]/70'
                      : order.slaStatus === 'AT_RISK'
                        ? 'bg-[#FFFAEB]/35 hover:bg-[#FFFAEB]/75'
                        : 'hover:bg-[#F9FAFB]';

                  const flagSummary =
                    order.flags.length > 0
                      ? order.flags
                          .filter((f) => f.code !== 'EMAIL_NORMALIZED')
                          .map((f) => f.label)
                          .slice(0, 2)
                          .join(' · ')
                      : '';

                  return (
                    <tr
                      key={order.reference}
                      onClick={() => onSelectOrder(order.reference)}
                      className={`cursor-pointer transition-colors ${rowTint}`}
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-medium text-[#101828] tabular-nums whitespace-nowrap">
                        {order.reference}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-[#101828] whitespace-nowrap">
                          {order.customerName}
                        </div>
                        <div className="text-xs text-[#667085] truncate max-w-[200px]">
                          {order.email}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[#344054] whitespace-nowrap">
                        <div>{order.serviceLabel}</div>
                        <div className="text-xs text-[#667085] tabular-nums">
                          {order.targetWorkingDays} wd target
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-medium text-[#101828]">{order.stageLabel}</div>
                        <div className="text-xs text-[#667085] tabular-nums">
                          {order.stage === OrderStage.ON_HOLD && order.heldFromLabel
                            ? `From ${order.heldFromLabel}`
                            : order.stage === OrderStage.DELIVERED
                              ? formatShortDate(order.stageSince)
                              : `${order.daysInStage} wd in stage`}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                        <div className="font-mono text-xs font-medium text-[#101828]">
                          {formatShortDate(order.dueDate)}
                        </div>
                        <div className="text-xs text-[#667085]">
                          {order.stage === OrderStage.DELIVERED
                            ? 'Completed'
                            : formatRelativeWorkingDays(order.daysUntilDue)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={`text-xs ${status.className}`}>{status.label}</span>
                        {order.neededBy && order.stage !== OrderStage.DELIVERED && (
                          <div className="mt-0.5 text-xs text-[#667085] tabular-nums">
                            Need {formatShortDate(order.neededBy)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#475467] max-w-[230px]">
                        {order.stage === OrderStage.ON_HOLD ? (
                          <span className={order.holdReason ? 'text-[#344054]' : 'text-[#B42318] font-medium'}>
                            {order.holdReason || 'Hold reason missing'}
                          </span>
                        ) : flagSummary ? (
                          <span>{flagSummary}</span>
                        ) : (
                          <span className="text-[#98A2B3]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-[#98A2B3]">
                        <ChevronRight className="h-4 w-4" />
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#667085]">
        <span>
          Showing <span className="font-medium text-[#344054] tabular-nums">{orders.length}</span> of{' '}
          <span className="font-medium text-[#344054] tabular-nums">{summary.total}</span> orders
        </span>
        <span>
          Click any order row to advance stages, manage holds, or inspect its audit history.
        </span>
      </div>
    </div>
  );
}
