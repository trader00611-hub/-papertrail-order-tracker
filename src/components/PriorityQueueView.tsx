import { useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { formatReadableDate, formatShortDate } from '../shared/dates.ts';
import type { PriorityResponse } from '../client/api.ts';

interface PriorityQueueViewProps {
  data: PriorityResponse | null;
  loading: boolean;
  error: string | null;
  onSelectOrder: (reference: string) => void;
}

export function PriorityQueueView({
  data,
  loading,
  error,
  onSelectOrder,
}: PriorityQueueViewProps) {
  const [showMethod, setShowMethod] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#101828]">
            Today's Top 10
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Morning triage queue for{' '}
            <span className="font-medium text-[#101828]">
              {data ? formatReadableDate(data.today) : '—'}
            </span>
            {data && (
              <>
                <span aria-hidden="true" className="mx-2 text-[#98A2B3]">·</span>
                <span className="tabular-nums">
                  {data.selected.length} picked from {data.totalOpen} open orders
                </span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowMethod((prev) => !prev)}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {showMethod ? 'Hide ranking rules' : 'How this queue ranks orders'}
          {showMethod ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {showMethod && (
        <div className="rounded-lg border border-[#E4E7EC] bg-white p-5 text-sm text-[#475467]">
          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <h2 className="font-semibold text-[#101828]">Scoring rules</h2>
              <p className="mt-1.5 leading-relaxed">
                Open orders earn points for being late (+50 plus +6 per working day overdue),
                tight customer needed-by dates (+25 to +45), due today or soon (+20 to +30),
                ready-to-finish quick wins (+12 Issued, +8 Docs checked), stale or undocumented
                holds (+10 to +18), and duplicate checks (+6). Fresh customer holds under 5
                working days receive −20 so you do not spend a slot waiting on a reply.
              </p>
            </div>
            <div>
              <h2 className="font-semibold text-[#101828]">Where it picks badly</h2>
              <p className="mt-1.5 leading-relaxed">
                It cannot tell whether a late submitted order is genuinely actionable or blocked
                by a slow government office. In a busy week, spending slots chasing external
                agencies could starve newer orders that only need quick internal verification.
              </p>
            </div>
            <div>
              <h2 className="font-semibold text-[#101828]">Next questions for ops lead</h2>
              <p className="mt-1.5 leading-relaxed">
                Which stages take real staff effort versus external wait time? Which customer
                needed-by dates are hard travel deadlines? And should SLA timers pause while
                waiting on a customer's replacement document?
              </p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
        <div className="border-b border-[#E4E7EC] px-5 py-3.5 text-xs font-medium text-[#667085]">
          Work these first (ranked 1 to {data?.limit ?? 10})
        </div>

        <div className="divide-y divide-[#EAECF0]">
          {loading &&
            Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between px-5 py-4 animate-pulse">
                <div className="space-y-2">
                  <div className="h-4 w-48 rounded bg-[#EAECF0]" />
                  <div className="h-3.5 w-80 rounded bg-[#EAECF0]" />
                </div>
                <div className="h-4 w-16 rounded bg-[#EAECF0]" />
              </div>
            ))}

          {!loading && data && data.selected.length === 0 && (
            <div className="px-6 py-12 text-center text-sm text-[#667085]">
              All orders are delivered. Nothing needs attention today.
            </div>
          )}

          {!loading &&
            data?.selected.map((pick) => (
              <button
                key={pick.order.reference}
                type="button"
                onClick={() => onSelectOrder(pick.order.reference)}
                className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F9FAFB] cursor-pointer"
              >
                <div className="w-7 shrink-0 font-mono text-sm font-medium text-[#667085] tabular-nums">
                  {String(pick.rank).padStart(2, '0')}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <span className="font-mono text-xs font-semibold text-[#101828] tabular-nums">
                      {pick.order.reference}
                    </span>
                    <span className="font-medium text-[#101828]">{pick.order.customerName}</span>
                    <span aria-hidden="true" className="text-[#D0D5DD]">·</span>
                    <span className="text-[#475467]">{pick.order.serviceLabel}</span>
                    <span aria-hidden="true" className="text-[#D0D5DD]">·</span>
                    <span className="text-[#475467]">{pick.order.stageLabel}</span>
                  </div>
                  <p className="mt-1 text-sm text-[#344054]">{pick.primaryReason}</p>
                </div>

                <div className="hidden shrink-0 text-right sm:block">
                  <div
                    className={`text-xs font-semibold ${
                      pick.order.slaStatus === 'LATE'
                        ? 'text-[#B42318]'
                        : pick.order.slaStatus === 'AT_RISK'
                          ? 'text-[#B54708]'
                          : 'text-[#067647]'
                    }`}
                  >
                    {pick.order.slaStatus === 'LATE'
                      ? 'Late'
                      : pick.order.slaStatus === 'AT_RISK'
                        ? 'At risk'
                        : 'On track'}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#667085] tabular-nums">
                    Due {formatShortDate(pick.order.dueDate)}
                  </div>
                </div>

                <div className="hidden w-14 shrink-0 text-right font-mono text-xs text-[#667085] tabular-nums md:block">
                  {pick.score} pts
                </div>

                <ChevronRight className="h-4 w-4 shrink-0 text-[#98A2B3]" />
              </button>
            ))}
        </div>
      </div>

      {!loading && data && data.deferred.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
          <div className="border-b border-[#E4E7EC] bg-[#F9FAFB] px-5 py-3 text-xs font-medium text-[#667085]">
            Wait until tomorrow ({data.deferred.length})
          </div>
          <div className="divide-y divide-[#EAECF0]">
            {data.deferred.map((pick) => (
              <button
                key={pick.order.reference}
                type="button"
                onClick={() => onSelectOrder(pick.order.reference)}
                className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#F9FAFB] cursor-pointer"
              >
                <div className="w-7 shrink-0 font-mono text-xs text-[#98A2B3] tabular-nums">
                  {String(pick.rank).padStart(2, '0')}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm text-[#475467]">
                    <span className="font-mono text-xs font-medium text-[#344054] tabular-nums">
                      {pick.order.reference}
                    </span>
                    <span>{pick.order.customerName}</span>
                    <span aria-hidden="true" className="text-[#D0D5DD]">·</span>
                    <span>{pick.order.stageLabel}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#667085]">{pick.primaryReason}</p>
                </div>
                <div className="hidden font-mono text-xs text-[#98A2B3] tabular-nums md:block">
                  {pick.score} pts
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#98A2B3]" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
