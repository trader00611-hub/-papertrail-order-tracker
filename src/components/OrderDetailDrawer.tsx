import { useEffect, useState } from 'react';
import { ArrowRight, Check, Pause, Play, X } from 'lucide-react';
import { OrderStage, PIPELINE_STAGES, STAGE_LABELS } from '../shared/config.ts';
import {
  formatReadableDate,
  formatRelativeWorkingDays,
  formatShortDate,
} from '../shared/dates.ts';
import type { EnrichedOrder, HistoryEntry } from '../shared/domain.ts';
import {
  advanceOrder,
  fetchOrderDetail,
  holdOrder,
  releaseOrderHold,
  updateHoldReason,
} from '../client/api.ts';

interface OrderDetailDrawerProps {
  reference: string | null;
  actorName: string;
  onActorNameChange: (value: string) => void;
  onClose: () => void;
  onOrderUpdated: (message: string) => void;
}

const ACTION_LABELS: Record<HistoryEntry['action'], string> = {
  IMPORTED: 'Imported',
  CREATED: 'Created',
  ADVANCED: 'Advanced stage',
  HELD: 'Placed on hold',
  RELEASED_HOLD: 'Released hold',
  HOLD_REASON_UPDATED: 'Updated hold reason',
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function OrderDetailDrawer({
  reference,
  actorName,
  onActorNameChange,
  onClose,
  onOrderUpdated,
}: OrderDetailDrawerProps) {
  const [order, setOrder] = useState<EnrichedOrder | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [holdMode, setHoldMode] = useState<'none' | 'place' | 'editReason'>('none');
  const [holdReason, setHoldReason] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActionError(null);
    setHoldMode('none');
    setHoldReason('');
    setNote('');

    fetchOrderDetail(reference)
      .then((res) => {
        if (!cancelled) {
          setOrder(res.order);
          setHistory(res.history);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reference]);

  useEffect(() => {
    if (!reference) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reference, onClose]);

  if (!reference) return null;

  async function handleAdvance() {
    if (!order || !order.nextStage) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await advanceOrder(order.reference, {
        actor: actorName,
        note: note.trim() || undefined,
      });
      setOrder(res.order);
      setHistory(res.history);
      setNote('');
      onOrderUpdated(`${res.order.reference} moved to ${res.order.stageLabel}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not advance order.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePlaceHold(event: React.FormEvent) {
    event.preventDefault();
    if (!order) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await holdOrder(order.reference, {
        actor: actorName,
        reason: holdReason,
      });
      setOrder(res.order);
      setHistory(res.history);
      setHoldMode('none');
      setHoldReason('');
      onOrderUpdated(`${res.order.reference} placed on hold.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not place order on hold.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateReason(event: React.FormEvent) {
    event.preventDefault();
    if (!order) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await updateHoldReason(order.reference, {
        actor: actorName,
        reason: holdReason,
      });
      setOrder(res.order);
      setHistory(res.history);
      setHoldMode('none');
      setHoldReason('');
      onOrderUpdated(`Hold reason recorded for ${res.order.reference}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update hold reason.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReleaseHold() {
    if (!order) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await releaseOrderHold(order.reference, {
        actor: actorName,
        note: note.trim() || undefined,
      });
      setOrder(res.order);
      setHistory(res.history);
      setNote('');
      onOrderUpdated(`${res.order.reference} returned to ${res.order.stageLabel}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not release hold.');
    } finally {
      setBusy(false);
    }
  }

  const activeStage =
    order && order.stage === OrderStage.ON_HOLD && order.heldFrom ? order.heldFrom : order?.stage;
  const activeStepIndex = activeStage ? PIPELINE_STAGES.indexOf(activeStage) : -1;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#101828]/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${reference}`}
        className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#E4E7EC] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-[#E4E7EC] px-6 py-4">
          <div>
            <div className="font-mono text-xs font-medium text-[#667085] tabular-nums">
              {reference}
            </div>
            <h2 className="mt-0.5 font-display text-xl font-semibold text-[#101828]">
              {order ? order.customerName : 'Loading order…'}
            </h2>
            {order && (
              <p className="mt-0.5 text-sm text-[#475467]">
                {order.email}
                <span aria-hidden="true" className="mx-2 text-[#D0D5DD]">·</span>
                {order.serviceLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg p-2 text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {loading && (
            <div className="space-y-4 animate-pulse">
              <div className="h-16 rounded-lg bg-[#F2F4F7]" />
              <div className="h-24 rounded-lg bg-[#F2F4F7]" />
              <div className="h-32 rounded-lg bg-[#F2F4F7]" />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
              {error}
            </div>
          )}

          {!loading && order && (
            <>
              {/* Linear stage progression */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-[#667085]">
                  <span>Order progress</span>
                  <span className="font-medium text-[#101828]">
                    {order.stageLabel}
                    {order.stage === OrderStage.ON_HOLD && order.heldFromLabel
                      ? ` (from ${order.heldFromLabel})`
                      : ''}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {PIPELINE_STAGES.map((stage, idx) => {
                    const isDelivered = order.stage === OrderStage.DELIVERED;
                    const isCompleted = isDelivered || idx < activeStepIndex;
                    const isCurrent = !isDelivered && idx === activeStepIndex;
                    const isPaused = isCurrent && order.stage === OrderStage.ON_HOLD;

                    return (
                      <div key={stage} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full ${
                            isCompleted
                              ? 'bg-[#0F4C5C]'
                              : isPaused
                                ? 'bg-[#B54708]'
                                : isCurrent
                                  ? 'bg-[#0F4C5C]/50'
                                  : 'bg-[#EAECF0]'
                          }`}
                        />
                        <div
                          className={`text-[11px] leading-tight ${
                            isCurrent || isCompleted ? 'font-medium text-[#101828]' : 'text-[#667085]'
                          }`}
                        >
                          {STAGE_LABELS[stage]}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Dates & SLA details */}
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-[#EAECF0] py-4 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-xs text-[#667085]">Received</div>
                  <div className="mt-1 font-mono text-xs font-medium text-[#101828] tabular-nums">
                    {formatShortDate(order.receivedOn)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#667085]">Target ({order.targetWorkingDays} wd)</div>
                  <div className="mt-1 font-mono text-xs font-medium text-[#101828] tabular-nums">
                    {formatShortDate(order.dueDate)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#667085]">Status</div>
                  <div
                    className={`mt-1 text-xs font-semibold ${
                      order.slaStatus === 'LATE'
                        ? 'text-[#B42318]'
                        : order.slaStatus === 'AT_RISK'
                          ? 'text-[#B54708]'
                          : order.slaStatus === 'ON_TRACK'
                            ? 'text-[#067647]'
                            : 'text-[#667085]'
                    }`}
                  >
                    {order.slaStatus === 'DELIVERED'
                      ? 'Delivered'
                      : `${order.slaStatus === 'LATE' ? 'Late' : order.slaStatus === 'AT_RISK' ? 'At risk' : 'On track'} · ${formatRelativeWorkingDays(order.daysUntilDue)}`}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#667085]">Customer needs by</div>
                  <div className="mt-1 font-mono text-xs font-medium text-[#101828] tabular-nums">
                    {order.neededBy ? formatShortDate(order.neededBy) : '—'}
                  </div>
                </div>
              </div>

              {/* Hold banner */}
              {order.stage === OrderStage.ON_HOLD && (
                <div className="rounded-lg border border-[#E4E7EC] bg-[#F9FAFB] px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-[#101828]">
                        On hold since {formatReadableDate(order.stageSince)} ({order.daysInStage} wd)
                      </div>
                      <p className="mt-1 text-[#475467]">
                        {order.holdReason
                          ? order.holdReason
                          : 'No hold reason was recorded in the imported spreadsheet.'}
                      </p>
                    </div>
                    {holdMode !== 'editReason' && (
                      <button
                        type="button"
                        onClick={() => {
                          setHoldMode('editReason');
                          setHoldReason(order.holdReason ?? '');
                          setActionError(null);
                        }}
                        className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {order.holdReason ? 'Edit reason' : 'Add reason'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Data-quality & timeline notes */}
              {order.flags.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-[#667085]">Data notes</h3>
                  <ul className="space-y-1.5 text-xs text-[#475467]">
                    {order.flags.map((flag) => (
                      <li key={flag.code} className="leading-relaxed">
                        <span className="font-medium text-[#101828]">{flag.label}:</span>{' '}
                        {flag.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Actions */}
              <div className="space-y-4 rounded-lg border border-[#E4E7EC] bg-[#F9FAFB]/70 p-4">
                <div>
                  <label
                    htmlFor="ops-actor-name"
                    className="block text-xs font-medium text-[#344054]"
                  >
                    Your name (recorded in history)
                  </label>
                  <input
                    id="ops-actor-name"
                    type="text"
                    value={actorName}
                    onChange={(e) => onActorNameChange(e.target.value)}
                    placeholder="e.g. Meera Sharma"
                    className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#101828] placeholder:text-[#667085] focus:border-[#0F4C5C] focus:outline-none"
                  />
                </div>

                {actionError && (
                  <div className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                    {actionError}
                  </div>
                )}

                {order.stage === OrderStage.DELIVERED ? (
                  <div className="flex items-center gap-2 text-sm text-[#475467]">
                    <Check className="h-4 w-4 text-[#067647]" />
                    <span>This order is delivered. No further stage changes are allowed.</span>
                  </div>
                ) : holdMode === 'place' || holdMode === 'editReason' ? (
                  <form
                    onSubmit={holdMode === 'place' ? handlePlaceHold : handleUpdateReason}
                    className="space-y-3"
                  >
                    <div>
                      <label
                        htmlFor="hold-reason-input"
                        className="block text-xs font-medium text-[#344054]"
                      >
                        {holdMode === 'place' ? 'Reason for hold (required)' : 'Hold reason'}
                      </label>
                      <textarea
                        id="hold-reason-input"
                        rows={2}
                        value={holdReason}
                        onChange={(e) => setHoldReason(e.target.value)}
                        placeholder="e.g. Waiting for clearer passport scan from customer"
                        className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#101828] placeholder:text-[#667085] focus:border-[#0F4C5C] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#0F4C5C] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B3945] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {busy
                          ? 'Saving…'
                          : holdMode === 'place'
                            ? 'Confirm hold'
                            : 'Save reason'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHoldMode('none');
                          setHoldReason('');
                          setActionError(null);
                        }}
                        className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Optional note for history log"
                      aria-label="Optional note"
                      className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#101828] placeholder:text-[#667085] focus:border-[#0F4C5C] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      {order.canAdvance && order.nextStage && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleAdvance}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C5C] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B3945] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          Move to {STAGE_LABELS[order.nextStage]}
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      )}

                      {order.canReleaseHold && order.heldFromLabel && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleReleaseHold}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C5C] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B3945] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Release hold (return to {order.heldFromLabel})
                        </button>
                      )}

                      {order.canHold && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setHoldMode('place');
                            setHoldReason('');
                            setActionError(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          Put on hold
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Order History timeline */}
              <div>
                <h3 className="text-xs font-medium text-[#667085]">History</h3>
                <ol className="mt-3 divide-y divide-[#EAECF0] border-t border-[#EAECF0]">
                  {history.map((item) => (
                    <li key={item.id} className="py-3 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium text-[#101828]">
                          {ACTION_LABELS[item.action]}
                          {item.fromStage
                            ? ` · ${STAGE_LABELS[item.fromStage]} → ${STAGE_LABELS[item.toStage]}`
                            : ` · ${STAGE_LABELS[item.toStage]}`}
                        </span>
                        <span className="font-mono text-xs text-[#667085] whitespace-nowrap tabular-nums">
                          {formatTimestamp(item.changedAt)}
                        </span>
                      </div>
                      {(item.reason || item.note) && (
                        <p className="mt-1 text-xs text-[#475467]">
                          {[item.reason, item.note].filter(Boolean).join(' — ')}
                        </p>
                      )}
                      <div className="mt-0.5 text-xs text-[#667085]">By {item.actor}</div>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
